import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createTestContext } from './helpers/testServer.js';
import { TelemetryCollector } from '../src/mqtt/TelemetryCollector.js';
import { BackendMqttWorker } from '../src/mqtt/BackendMqttWorker.js';

async function getAuthToken(ctx) {
  const reg = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Admin',
    },
  });
  return reg.body.accessToken;
}

test('TelemetryCollector coalesces burst messages and flushes on interval or critical water drop', async () => {
  const ctx = await createTestContext();
  try {
    let clockMs = Date.parse('2026-12-09T10:00:00.000Z');
    const collector = new TelemetryCollector({
      db: ctx.db,
      sampleIntervalSec: 30,
      nowFn: () => clockMs,
    });

    // Initial burst of 5 separate MQTT packets within 500ms -> only first full snapshot persisted after batching window or flush
    await collector.ingest('smartgarden/temperature', '28.4');
    await collector.ingest('smartgarden/humidity', '65.0');
    await collector.ingest('smartgarden/soil', '42');
    await collector.ingest('smartgarden/water_level', '80');
    const savedFirst = await collector.ingest('smartgarden/light', '68');
    assert.equal(savedFirst, true);

    // Minor noise 2 seconds later must NOT insert another row
    clockMs += 2000;
    await collector.ingest('smartgarden/temperature', '28.5');
    const savedNoise = await collector.ingest('smartgarden/soil', '43');
    assert.equal(savedNoise, false);

    let rows = await ctx.db.all('SELECT * FROM telemetry_logs');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].temperature, 28.4);
    assert.equal(rows[0].light, 68);

    // Sudden water drop into <= 15% safety zone 4 seconds later MUST flush immediately
    clockMs += 4000;
    const savedCritical = await collector.ingest('smartgarden/water_level', '12');
    assert.equal(savedCritical, true);

    // Periodic flush after 30 seconds elapsed even with unchanged values
    clockMs += 31000;
    const savedPeriodic = await collector.ingest('smartgarden/temperature', '28.6');
    assert.equal(savedPeriodic, true);

    rows = await ctx.db.all('SELECT * FROM telemetry_logs ORDER BY id ASC');
    assert.equal(rows.length, 3);
    assert.equal(rows[1].water_level, 12);
    assert.equal(rows[2].temperature, 28.6);
  } finally {
    await ctx.close();
  }
});

test('GET /api/v1/telemetry/history buckets readings and computes min/max/avg while rejecting invalid range', async () => {
  const ctx = await createTestContext();
  try {
    const token = await getAuthToken(ctx);
    const now = Date.now();

    // Insert 3 samples inside the last hour: 2 in same 2-minute bucket, 1 in an earlier bucket
    const tEarly = new Date(now - 20 * 60 * 1000).toISOString();
    const bucketBase = Math.floor((now - 4 * 60 * 1000) / (2 * 60 * 1000)) * (2 * 60 * 1000);
    const tBucket1 = new Date(bucketBase + 10 * 1000).toISOString();
    const tBucket2 = new Date(bucketBase + 40 * 1000).toISOString();
    // Plus 1 sample from 3 days ago (outside 1h range)
    const tOld = new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString();

    for (const [temp, hum, soil, water, light, ts] of [
      [26.0, 60.0, 30, 80, 50, tEarly],
      [30.0, 70.0, 40, 70, 60, tBucket1],
      [32.0, 74.0, 50, 60, 80, tBucket2],
      [19.0, 50.0, 10, 90, 20, tOld],
    ]) {
      await ctx.db.run(
        `INSERT INTO telemetry_logs (temperature, humidity, soil, water_level, light, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [temp, hum, soil, water, light, ts]
      );
    }

    const badRange = await ctx.request('/api/v1/telemetry/history?range=99d', {
      token,
    });
    assert.equal(badRange.status, 400);

    const res1h = await ctx.request('/api/v1/telemetry/history?range=1h', {
      token,
    });
    assert.equal(res1h.status, 200);
    assert.equal(res1h.body.range, '1h');
    assert.equal(res1h.body.points.length, 2);
    // Second bucket averaged 30.0 & 32.0 -> 31.0, soil 40 & 50 -> 45
    assert.equal(res1h.body.points[1].temperature, 31);
    assert.equal(res1h.body.points[1].soil, 45);
    assert.equal(res1h.body.stats.temperature.min, 26);
    assert.equal(res1h.body.stats.temperature.max, 32);

    const summary = await ctx.request('/api/v1/telemetry/summary?range=7d', {
      token,
    });
    assert.equal(summary.status, 200);
    assert.equal(summary.body.sampleCount, 4);
    assert.equal(summary.body.metrics.soil.min, 10);
    assert.equal(summary.body.metrics.soil.max, 50);
  } finally {
    await ctx.close();
  }
});

test('BackendMqttWorker subscribes to 10 topics, updates live snapshot, and blocks unauthorized publish topics', async () => {
  const subscribed = [];
  const published = [];

  class FakeMqttClient extends EventEmitter {
    constructor() {
      super();
      this.connected = true;
    }
    subscribe(topics, opts, cb) {
      subscribed.push({ topics, opts });
      cb?.(null);
    }
    publish(topic, payload, opts, cb) {
      published.push({ topic, payload, opts });
      cb?.(null);
    }
    end(_force, _opts, cb) {
      this.connected = false;
      cb?.();
    }
  }

  const fakeClient = new FakeMqttClient();
  const receivedEvents = [];

  const worker = new BackendMqttWorker({
    config: {
      mqttEnabled: true,
      mqttHost: 'example.emqxsl.com',
      mqttPort: 8883,
      mqttUsername: 'backend_service',
      mqttPassword: 'secret',
    },
    connectFn: () => fakeClient,
    onMessageHook: async (topic, payload, meta) => {
      receivedEvents.push({ topic, payload, retained: meta.retained });
    },
  });

  worker.start();
  fakeClient.emit('connect');

  assert.equal(subscribed.length, 2); // 5 telemetry QoS 0 + 5 state/status QoS 1

  fakeClient.emit('message', 'smartgarden/temperature', Buffer.from('31.4'), { retain: false });
  fakeClient.emit('message', 'smartgarden/pump/state', Buffer.from('ON'), { retain: true });
  fakeClient.emit('message', 'smartgarden/status', Buffer.from('ONLINE'), { retain: true });

  await new Promise((r) => setTimeout(r, 20));

  const snap = worker.getSnapshot();
  assert.equal(snap.telemetry.temperature, 31.4);
  assert.equal(snap.devices.pump, 'ON');
  assert.equal(snap.deviceStatus, 'ONLINE');
  assert.equal(receivedEvents.length, 3);

  // Publishing to allowed command topic uses QoS 1, retain false
  const pubOk = await worker.publishCommand('smartgarden/pump/set', 'OFF');
  assert.equal(pubOk.ok, true);
  assert.equal(published.length, 1);
  assert.deepEqual(published[0], {
    topic: 'smartgarden/pump/set',
    payload: 'OFF',
    opts: { qos: 1, retain: false },
  });

  // Publishing to non-command topic (e.g. telemetry) MUST be rejected
  await assert.rejects(
    () => worker.publishCommand('smartgarden/temperature', '99.9'),
    /Topic không nằm trong danh sách lệnh điều khiển/
  );

  await worker.stop();
});
