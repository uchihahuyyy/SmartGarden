// Real protocol-level MQTT v3.1.1 test suite for Smart Garden v2.0 (EMQX Cloud Serverless)
// Tests MQTTS (TLS :8883) and WSS (:8084/mqtt) across all 5 scenarios in TEST_SCENARIOS.md
import tls from 'node:tls';
import fs from 'node:fs';
import path from 'node:path';

const HOST = 'w1e6b610.ala.asia-southeast1.emqxsl.com';
const MQTTS_PORT = 8883;
const WSS_URL = `wss://${HOST}:8084/mqtt`;

const logs = [];
function log(line = '') {
  const ts = new Date().toISOString();
  const formatted = line ? `[${ts}] ${line}` : '';
  console.log(formatted);
  logs.push(formatted);
}

// --- Minimal MQTT 3.1.1 packet codec ---
function encodeRemainingLength(len) {
  const bytes = [];
  do {
    let b = len % 128;
    len = Math.floor(len / 128);
    if (len > 0) b |= 0x80;
    bytes.push(b);
  } while (len > 0);
  return Buffer.from(bytes);
}

function encodeString(str) {
  const b = Buffer.from(str, 'utf8');
  const out = Buffer.alloc(2 + b.length);
  out.writeUInt16BE(b.length, 0);
  b.copy(out, 2);
  return out;
}

function buildConnect({ clientId, username, password, keepAlive = 30, will = null }) {
  let flags = 0x02; // CleanSession
  const payloadParts = [encodeString(clientId)];
  if (will) {
    flags |= 0x04; // Will Flag
    flags |= (will.qos & 0x03) << 3;
    if (will.retain) flags |= 0x20;
    payloadParts.push(encodeString(will.topic), encodeString(will.payload));
  }
  if (username !== undefined && username !== null) {
    flags |= 0x80;
    payloadParts.push(encodeString(username));
  }
  if (password !== undefined && password !== null) {
    flags |= 0x40;
    payloadParts.push(encodeString(password));
  }
  const varHeader = Buffer.concat([
    encodeString('MQTT'),
    Buffer.from([0x04, flags]),
    Buffer.from([(keepAlive >> 8) & 0xff, keepAlive & 0xff]),
  ]);
  const body = Buffer.concat([varHeader, ...payloadParts]);
  return Buffer.concat([Buffer.from([0x10]), encodeRemainingLength(body.length), body]);
}

function buildSubscribe(packetId, topicsWithQos) {
  const parts = [Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff])];
  for (const { topic, qos } of topicsWithQos) {
    parts.push(encodeString(topic), Buffer.from([qos & 0x03]));
  }
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([0x82]), encodeRemainingLength(body.length), body]);
}

function buildPublish({ topic, payload, qos = 0, retain = false, packetId = 1 }) {
  const headerByte = 0x30 | ((qos & 0x03) << 1) | (retain ? 0x01 : 0x00);
  const parts = [encodeString(topic)];
  if (qos > 0) parts.push(Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]));
  parts.push(Buffer.from(payload, 'utf8'));
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([headerByte]), encodeRemainingLength(body.length), body]);
}

function buildPuback(packetId) {
  return Buffer.from([0x40, 0x02, (packetId >> 8) & 0xff, packetId & 0xff]);
}

function buildDisconnect() {
  return Buffer.from([0xe0, 0x00]);
}

function parsePackets(buf) {
  const packets = [];
  let offset = 0;
  while (offset < buf.length) {
    if (buf.length - offset < 2) break;
    const header = buf[offset];
    let mult = 1;
    let remLen = 0;
    let idx = offset + 1;
    let done = false;
    while (idx < buf.length) {
      const b = buf[idx++];
      remLen += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) {
        done = true;
        break;
      }
      mult *= 128;
    }
    if (!done || buf.length - idx < remLen) break;
    const body = buf.subarray(idx, idx + remLen);
    const type = (header >> 4) & 0x0f;
    const flags = header & 0x0f;
    packets.push({ type, flags, body });
    offset = idx + remLen;
  }
  return { packets, remaining: buf.subarray(offset) };
}

class SimpleMqttClient {
  constructor(transport) {
    this.transport = transport; // 'mqtts' | 'wss'
    this.socket = null;
    this.ws = null;
    this.recvBuf = Buffer.alloc(0);
    this.packetId = 1;
    this.messages = [];
    this.waiters = [];
    this.closed = false;
  }

  _nextId() {
    this.packetId = (this.packetId % 65000) + 1;
    return this.packetId;
  }

  _send(buf) {
    if (this.transport === 'mqtts') {
      this.socket.write(buf);
    } else {
      this.ws.send(buf);
    }
  }

  _onData(chunk) {
    this.recvBuf = Buffer.concat([this.recvBuf, Buffer.from(chunk)]);
    const { packets, remaining } = parsePackets(this.recvBuf);
    this.recvBuf = remaining;
    for (const pkt of packets) {
      if (pkt.type === 3) {
        // PUBLISH
        const qos = (pkt.flags >> 1) & 0x03;
        const retain = Boolean(pkt.flags & 0x01);
        const topicLen = pkt.body.readUInt16BE(0);
        const topic = pkt.body.subarray(2, 2 + topicLen).toString('utf8');
        let pos = 2 + topicLen;
        let pid = null;
        if (qos > 0) {
          pid = pkt.body.readUInt16BE(pos);
          pos += 2;
          this._send(buildPuback(pid));
        }
        const payload = pkt.body.subarray(pos).toString('utf8');
        const msg = { topic, payload, qos, retain, packetId: pid, at: Date.now() };
        this.messages.push(msg);
        this._resolveWaiters('publish', msg);
      } else if (pkt.type === 2) {
        // CONNACK
        this._resolveWaiters('connack', { sp: pkt.body[0], rc: pkt.body[1] });
      } else if (pkt.type === 4) {
        // PUBACK
        this._resolveWaiters('puback', { packetId: pkt.body.readUInt16BE(0) });
      } else if (pkt.type === 9) {
        // SUBACK
        const pid = pkt.body.readUInt16BE(0);
        const codes = Array.from(pkt.body.subarray(2));
        this._resolveWaiters('suback', { packetId: pid, codes });
      }
    }
  }

  _resolveWaiters(kind, data) {
    const still = [];
    for (const w of this.waiters) {
      if (w.kind === kind && (!w.predicate || w.predicate(data))) {
        clearTimeout(w.timer);
        w.resolve(data);
      } else {
        still.push(w);
      }
    }
    this.waiters = still;
  }

  waitFor(kind, predicate = null, timeoutMs = 6000) {
    if (kind === 'publish' && predicate) {
      const idx = this.messages.findIndex(predicate);
      if (idx !== -1) {
        const [found] = this.messages.splice(idx, 1);
        return Promise.resolve(found);
      }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer);
        reject(new Error(`Timeout waiting for ${kind}`));
      }, timeoutMs);
      this.waiters.push({ kind, predicate, resolve, reject, timer });
    });
  }

  async connect(opts) {
    if (this.transport === 'mqtts') {
      await new Promise((resolve, reject) => {
        const sock = tls.connect({ host: HOST, port: MQTTS_PORT, servername: HOST, rejectUnauthorized: true }, resolve);
        sock.once('error', reject);
        sock.on('data', (d) => this._onData(d));
        sock.on('close', () => { this.closed = true; });
        this.socket = sock;
      });
    } else {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(WSS_URL, 'mqtt');
        ws.binaryType = 'arraybuffer';
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', (e) => reject(new Error(e.message || 'WSS error')), { once: true });
        ws.addEventListener('message', (ev) => this._onData(new Uint8Array(ev.data)));
        ws.addEventListener('close', () => { this.closed = true; });
        this.ws = ws;
      });
    }
    const connackP = this.waitFor('connack', null, 6000);
    this._send(buildConnect(opts));
    return connackP;
  }

  async subscribe(topicsWithQos) {
    const pid = this._nextId();
    const p = this.waitFor('suback', (d) => d.packetId === pid, 5000);
    this._send(buildSubscribe(pid, topicsWithQos));
    return p;
  }

  async publish(topic, payload, { qos = 0, retain = false } = {}) {
    const pid = this._nextId();
    let ackP = null;
    if (qos === 1) {
      ackP = this.waitFor('puback', (d) => d.packetId === pid, 5000);
    }
    this._send(buildPublish({ topic, payload: String(payload), qos, retain, packetId: pid }));
    if (ackP) return ackP;
    return null;
  }

  disconnectGraceful() {
    try {
      this._send(buildDisconnect());
    } catch {}
    this.destroyAbrupt();
  }

  destroyAbrupt() {
    try {
      if (this.socket) this.socket.destroy();
      if (this.ws) this.ws.close();
    } catch {}
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const summary = [];

async function runAll() {
  log('=== SMART GARDEN v2.0 - LIVE EMQX CLOUD BROKER VERIFICATION ===');
  log(`Broker: ${HOST} (MQTTS :${MQTTS_PORT}, WSS :8084/mqtt)`);
  log('');

  // ---------------- TEST 1: AUTH & TLS/WSS ----------------
  log('--- KICH BAN 1: Xac thuc & Ma hoa TLS/WSS (B1, B3) ---');
  let t1Pass = true;
  const t1Notes = [];

  // 1.1 Anonymous
  {
    const c = new SimpleMqttClient('mqtts');
    const ack = await c.connect({ clientId: 'test_anon_' + Date.now() });
    const ok = ack.rc === 4 || ack.rc === 5;
    log(`Test 1.1 Anonymous MQTTS :8883 -> CONNACK rc=${ack.rc} (${ok ? 'PASS - Rejected' : 'FAIL'})`);
    t1Notes.push(`Anon rc=${ack.rc}`);
    if (!ok) t1Pass = false;
    c.destroyAbrupt();
  }

  // 1.2 Wrong password
  {
    const c = new SimpleMqttClient('mqtts');
    const ack = await c.connect({ clientId: 'test_badpw_' + Date.now(), username: 'esp32', password: 'wrong_password_123' });
    const ok = ack.rc === 4 || ack.rc === 5;
    log(`Test 1.2 Wrong password (esp32) -> CONNACK rc=${ack.rc} (${ok ? 'PASS - Rejected' : 'FAIL'})`);
    t1Notes.push(`BadPass rc=${ack.rc}`);
    if (!ok) t1Pass = false;
    c.destroyAbrupt();
  }

  // 1.3 Valid esp32 MQTTS :8883
  const espClient = new SimpleMqttClient('mqtts');
  {
    const ack = await espClient.connect({ clientId: 'test_esp32_' + Date.now(), username: 'esp32', password: 'esp32' });
    const ok = ack.rc === 0;
    log(`Test 1.3 Valid esp32 MQTTS :8883 (TLS cert verified) -> CONNACK rc=${ack.rc} (${ok ? 'PASS' : 'FAIL'})`);
    t1Notes.push(`ESP32 TLS rc=${ack.rc}`);
    if (!ok) t1Pass = false;
  }

  // 1.4 Valid mobile_app WSS :8084/mqtt
  const mobileWss = new SimpleMqttClient('wss');
  {
    const ack = await mobileWss.connect({ clientId: 'test_mobile_wss_' + Date.now(), username: 'mobile_app', password: 'mobile_app' });
    const ok = ack.rc === 0;
    log(`Test 1.4 Valid mobile_app WSS :8084/mqtt -> CONNACK rc=${ack.rc} (${ok ? 'PASS' : 'FAIL'})`);
    t1Notes.push(`Mobile WSS rc=${ack.rc}`);
    if (!ok) t1Pass = false;
  }
  summary.push({ id: 1, name: 'Test 1: Auth & TLS/WSS (8883 & 8084)', pass: t1Pass, note: t1Notes.join('; ') });

  // ---------------- TEST 2: MULTI-CLIENT PUB/SUB ----------------
  log('');
  log('--- KICH BAN 2: Pub/Sub da Client dong thoi (B2) ---');
  let t2Pass = true;
  const mobileExplorer = new SimpleMqttClient('mqtts');
  const expAck = await mobileExplorer.connect({ clientId: 'test_explorer_' + Date.now(), username: 'mobile_app', password: 'mobile_app' });
  log(`Client 3 (mobile_app MQTTS Explorer-sim) -> CONNACK rc=${expAck.rc}`);

  const espSub = await espClient.subscribe([
    { topic: 'smartgarden/pump/set', qos: 1 },
    { topic: 'smartgarden/growlight/set', qos: 1 },
    { topic: 'smartgarden/mode/set', qos: 1 },
    { topic: 'smartgarden/threshold/soil', qos: 1 },
  ]);
  log(`esp32 SUBACK (4 command topics QoS 1): [${espSub.codes.join(', ')}]`);

  const telTopics = [
    { topic: 'smartgarden/temperature', qos: 0 },
    { topic: 'smartgarden/humidity', qos: 0 },
    { topic: 'smartgarden/soil', qos: 0 },
    { topic: 'smartgarden/water_level', qos: 0 },
    { topic: 'smartgarden/light', qos: 0 },
  ];
  const m1Sub = await mobileWss.subscribe(telTopics);
  const m2Sub = await mobileExplorer.subscribe(telTopics);
  log(`mobile_app WSS SUBACK (5 telemetry QoS 0): [${m1Sub.codes.join(', ')}]`);
  log(`mobile_app MQTTS SUBACK (5 telemetry QoS 0): [${m2Sub.codes.join(', ')}]`);

  const wTemp1 = mobileWss.waitFor('publish', (m) => m.topic === 'smartgarden/temperature' && m.payload === '29.5');
  const wTemp2 = mobileExplorer.waitFor('publish', (m) => m.topic === 'smartgarden/temperature' && m.payload === '29.5');
  const wLight1 = mobileWss.waitFor('publish', (m) => m.topic === 'smartgarden/light' && m.payload === '72');
  await espClient.publish('smartgarden/temperature', '29.5', { qos: 0, retain: false });
  await espClient.publish('smartgarden/light', '72', { qos: 0, retain: false });
  const [rTemp1, rTemp2, rLight1] = await Promise.all([wTemp1, wTemp2, wLight1]);
  log(`Multi-client RX telemetry OK: WSS got temp=${rTemp1.payload}, light=${rLight1.payload}; Explorer-sim got temp=${rTemp2.payload}`);

  const wCmd1 = espClient.waitFor('publish', (m) => m.topic === 'smartgarden/pump/set' && m.payload === 'ON');
  const wCmd2 = espClient.waitFor('publish', (m) => m.topic === 'smartgarden/threshold/soil' && m.payload === '35');
  await mobileWss.publish('smartgarden/pump/set', 'ON', { qos: 1 });
  await mobileWss.publish('smartgarden/threshold/soil', '35', { qos: 1 });
  const [rCmd1, rCmd2] = await Promise.all([wCmd1, wCmd2]);
  log(`ESP32 RX commands OK: pump/set=${rCmd1.payload} (QoS ${rCmd1.qos}), threshold/soil=${rCmd2.payload} (QoS ${rCmd2.qos})`);
  summary.push({ id: 2, name: 'Test 2: Pub/Sub da client dong thoi', pass: t2Pass, note: '3 clients dong thoi (esp32 + mobile WSS + mobile MQTTS) nhan/gui du 2 chieu' });

  // ---------------- TEST 3: QoS 0 vs QoS 1 ----------------
  log('');
  log('--- KICH BAN 3: Kiem thu QoS 0 vs QoS 1 (B2) ---');
  const wHum = mobileWss.waitFor('publish', (m) => m.topic === 'smartgarden/humidity' && m.payload === '68.0');
  await espClient.publish('smartgarden/humidity', '68.0', { qos: 0 });
  const rHum = await wHum;

  const wMode = espClient.waitFor('publish', (m) => m.topic === 'smartgarden/mode/set' && m.payload === 'MANUAL');
  const puback = await mobileWss.publish('smartgarden/mode/set', 'MANUAL', { qos: 1 });
  const rMode = await wMode;
  const t3Pass = rHum.qos === 0 && Boolean(puback) && rMode.qos === 1;
  log(`QoS 0 check: humidity RX qos=${rHum.qos}; QoS 1 check: PUBACK packetId=${puback?.packetId}, mode/set RX qos=${rMode.qos} -> ${t3Pass ? 'PASS' : 'FAIL'}`);
  summary.push({ id: 3, name: 'Test 3: Kiem tra QoS 0 va QoS 1', pass: t3Pass, note: `Telemetry QoS=${rHum.qos}; Command PUBACK OK, RX QoS=${rMode.qos}` });

  // ---------------- TEST 4: RETAIN & LWT ----------------
  log('');
  log('--- KICH BAN 4: Kiem thu Retain & LWT (B2) ---');
  mobileWss.disconnectGraceful();
  await sleep(300);

  await espClient.publish('smartgarden/pump/state', 'OFF', { qos: 0, retain: true });
  await espClient.publish('smartgarden/growlight/state', 'OFF', { qos: 0, retain: true });
  await espClient.publish('smartgarden/roof/state', 'OPEN', { qos: 0, retain: true });
  await espClient.publish('smartgarden/mode/state', 'AUTO', { qos: 0, retain: true });
  await espClient.publish('smartgarden/status', 'ONLINE', { qos: 0, retain: true });
  await sleep(300);

  const mobileRetain = new SimpleMqttClient('wss');
  await mobileRetain.connect({ clientId: 'test_retain_' + Date.now(), username: 'mobile_app', password: 'mobile_app' });
  const retainTopics = [
    'smartgarden/pump/state',
    'smartgarden/growlight/state',
    'smartgarden/roof/state',
    'smartgarden/mode/state',
    'smartgarden/status',
  ];
  await mobileRetain.subscribe(retainTopics.map((topic) => ({ topic, qos: 1 })));
  await sleep(800);

  const retainedMap = {};
  for (const m of mobileRetain.messages) {
    if (retainTopics.includes(m.topic) && m.retain) {
      retainedMap[m.topic] = m.payload;
    }
  }
  const allRetainedOk = retainTopics.every((t) => retainedMap[t] !== undefined);
  log(`Retained states received on reconnect (${Object.keys(retainedMap).length}/5): ${JSON.stringify(retainedMap)}`);

  // LWT test: connect an esp32 client with LWT OFFLINE, keepAlive=2, then abruptly destroy socket
  const lwtClient = new SimpleMqttClient('mqtts');
  await lwtClient.connect({
    clientId: 'test_esp32_lwt_' + Date.now(),
    username: 'esp32',
    password: 'esp32',
    keepAlive: 2,
    will: { topic: 'smartgarden/status', payload: 'OFFLINE', qos: 1, retain: true },
  });
  await lwtClient.publish('smartgarden/status', 'ONLINE', { qos: 0, retain: true });
  await sleep(300);

  mobileRetain.messages = [];
  const wLwt = mobileRetain.waitFor('publish', (m) => m.topic === 'smartgarden/status' && m.payload === 'OFFLINE', 10000);
  log('Abruptly destroying ESP32 TLS socket (without DISCONNECT) to trigger Broker LWT...');
  lwtClient.destroyAbrupt();
  const rLwt = await wLwt;
  const lwtOk = rLwt.payload === 'OFFLINE';
  log(`LWT received on mobile_app WSS: topic=${rLwt.topic}, payload=${rLwt.payload}, qos=${rLwt.qos}, retain=${rLwt.retain} -> ${lwtOk ? 'PASS' : 'FAIL'}`);

  const t4Pass = allRetainedOk && lwtOk;
  summary.push({ id: 4, name: 'Test 4: Co che Retain & LWT (status)', pass: t4Pass, note: `5/5 retained states OK; LWT OFFLINE (QoS ${rLwt.qos}) tu dong phat khi ngat dot ngot` });

  // ---------------- TEST 5: ACL ALLOW / DENY ----------------
  log('');
  log('--- KICH BAN 5: Kiem thu Phan quyen ACL Allow/Deny (B3, B4) ---');
  let t5Pass = true;
  const t5Notes = [];

  // 5.2 mobile_app forbidden subscribe (# and smartgarden/pump/set)
  {
    const subDeny = await mobileRetain.subscribe([
      { topic: 'smartgarden/pump/set', qos: 1 },
      { topic: '#', qos: 0 },
    ]);
    const ok = subDeny.codes.every((c) => c === 0x80);
    log(`Test 5.2 mobile_app SUB forbidden [pump/set, #] -> SUBACK=[${subDeny.codes.map((c) => '0x' + c.toString(16)).join(', ')}] (${ok ? 'PASS - Denied 0x80' : 'FAIL'})`);
    t5Notes.push(`mobile SUB deny=[${subDeny.codes.map((c) => '0x' + c.toString(16)).join(',')}]`);
    if (!ok) t5Pass = false;
  }

  // 5.1 mobile_app forbidden publish (smartgarden/temperature = "99.9")
  {
    mobileExplorer.messages = [];
    const mBadPub = new SimpleMqttClient('wss');
    await mBadPub.connect({ clientId: 'test_acl_mobpub_' + Date.now(), username: 'mobile_app', password: 'mobile_app' });
    await mBadPub.publish('smartgarden/temperature', '99.9', { qos: 0 });
    await sleep(1000);
    const leaked = mobileExplorer.messages.some((m) => m.topic === 'smartgarden/temperature' && m.payload === '99.9');
    const ok = !leaked;
    log(`Test 5.1 mobile_app PUB forbidden smartgarden/temperature="99.9" -> leaked=${leaked}, socketClosed=${mBadPub.closed} (${ok ? 'PASS - Blocked by ACL' : 'FAIL'})`);
    t5Notes.push(`mobile PUB temp blocked=${ok}`);
    if (!ok) t5Pass = false;
    mBadPub.destroyAbrupt();
  }

  // 5.4 esp32 forbidden subscribe (smartgarden/temperature)
  {
    const subDeny = await espClient.subscribe([{ topic: 'smartgarden/temperature', qos: 0 }]);
    const ok = subDeny.codes.every((c) => c === 0x80);
    log(`Test 5.4 esp32 SUB forbidden [temperature] -> SUBACK=[${subDeny.codes.map((c) => '0x' + c.toString(16)).join(', ')}] (${ok ? 'PASS - Denied 0x80' : 'FAIL'})`);
    t5Notes.push(`esp32 SUB deny=0x${subDeny.codes[0].toString(16)}`);
    if (!ok) t5Pass = false;
  }

  // 5.3 esp32 forbidden publish (smartgarden/pump/set = "ON")
  {
    espClient.messages = [];
    const eBadPub = new SimpleMqttClient('mqtts');
    await eBadPub.connect({ clientId: 'test_acl_esppub_' + Date.now(), username: 'esp32', password: 'esp32' });
    await eBadPub.publish('smartgarden/pump/set', 'FAKE_ON', { qos: 0 });
    await sleep(1000);
    const leaked = espClient.messages.some((m) => m.topic === 'smartgarden/pump/set' && m.payload === 'FAKE_ON');
    const ok = !leaked;
    log(`Test 5.3 esp32 PUB forbidden smartgarden/pump/set="FAKE_ON" -> leaked=${leaked}, socketClosed=${eBadPub.closed} (${ok ? 'PASS - Blocked by ACL' : 'FAIL'})`);
    t5Notes.push(`esp32 PUB pump/set blocked=${ok}`);
    if (!ok) t5Pass = false;
    eBadPub.destroyAbrupt();
  }
  summary.push({ id: 5, name: 'Test 5: Chan sai quyen ACL (Allow/Deny)', pass: t5Pass, note: t5Notes.join('; ') });

  // Cleanup
  espClient.disconnectGraceful();
  mobileExplorer.disconnectGraceful();
  mobileRetain.disconnectGraceful();

  log('');
  log('=== SUMMARY ===');
  for (const s of summary) {
    log(`#${s.id} [${s.pass ? 'PASS' : 'FAIL'}] ${s.name} -> ${s.note}`);
  }

  const outPath = path.resolve('d:/SmartGarden-main/lab2-broker/test-results.log');
  fs.writeFileSync(outPath, logs.join('\n') + '\n', 'utf8');
  log(`Saved full log to ${outPath}`);

  if (summary.some((s) => !s.pass)) {
    process.exitCode = 1;
  }
}

runAll().catch((err) => {
  log(`FATAL ERROR: ${err.stack || err.message}`);
  process.exit(1);
});
