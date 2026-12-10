import mqtt from 'mqtt';
import {
  COMMAND_TOPICS,
  STATE_TOPICS,
  TELEMETRY_TOPICS,
} from '../constants/mqttTopics.js';
import { AppError } from '../middlewares/errorHandler.js';

const ALLOWED_COMMAND_SET = new Set(Object.values(COMMAND_TOPICS));

export class BackendMqttWorker {
  constructor({ config, connectFn = mqtt.connect, onMessageHook = null }) {
    this.config = config;
    this.connectFn = connectFn;
    this.onMessageHook = onMessageHook;
    this.client = null;
    this.connected = false;
    this._stateWaiters = new Set();
    this.metrics = {
      rxMessages: 0,
      txCommands: 0,
      connectCount: 0,
    };
    this.snapshot = {
      connected: false,
      deviceStatus: 'UNKNOWN',
      updatedAt: null,
      telemetry: {
        temperature: null,
        humidity: null,
        soil: null,
        waterLevel: null,
        light: null,
      },
      devices: {
        pump: 'OFF',
        growLight: 'OFF',
        roof: 'OPEN',
        mode: 'AUTO',
      },
    };
  }

  isConnected() {
    return Boolean(this.connected && this.client?.connected);
  }

  getMetrics() {
    return { ...this.metrics };
  }

  getSnapshot() {
    return {
      ...this.snapshot,
      connected: this.isConnected(),
      telemetry: { ...this.snapshot.telemetry },
      devices: { ...this.snapshot.devices },
    };
  }

  start() {
    if (!this.config.mqttEnabled || this.client) {
      return;
    }

    const url = `mqtts://${this.config.mqttHost}:${this.config.mqttPort}`;
    const clientId = `smartgarden_backend_${Math.random().toString(36).slice(2, 8)}`;

    this.client = this.connectFn(url, {
      clientId,
      username: this.config.mqttUsername,
      password: this.config.mqttPassword,
      protocolVersion: 4,
      clean: true,
      reconnectPeriod: 5000,
      connectTimeout: 15000,
      rejectUnauthorized: true,
    });

    this.client.on('connect', () => {
      this.connected = true;
      this.snapshot.connected = true;
      this.metrics.connectCount += 1;
      this.client.subscribe(Object.values(TELEMETRY_TOPICS), { qos: 0 });
      this.client.subscribe(Object.values(STATE_TOPICS), { qos: 1 });
    });

    this.client.on('close', () => {
      this.connected = false;
      this.snapshot.connected = false;
    });

    this.client.on('error', () => {
      this.connected = false;
      this.snapshot.connected = false;
    });

    this.client.on('message', (topic, payloadBuf, packet) => {
      this.metrics.rxMessages += 1;
      const payload = Buffer.isBuffer(payloadBuf)
        ? payloadBuf.toString('utf8').trim()
        : String(payloadBuf ?? '').trim();
      const retained = Boolean(packet?.retain);
      this._updateSnapshot(topic, payload);
      this._notifyStateWaiters();
      if (this.onMessageHook) {
        Promise.resolve(
          this.onMessageHook(topic, payload, { retained })
        ).catch(() => {});
      }
    });
  }

  _notifyStateWaiters() {
    if (this._stateWaiters.size === 0) return;
    const snap = this.getSnapshot();
    for (const waiter of Array.from(this._stateWaiters)) {
      if (waiter.predicate(snap)) {
        clearTimeout(waiter.timer);
        this._stateWaiters.delete(waiter);
        waiter.resolve(true);
      }
    }
  }

  _waitForState(predicate, timeoutMs) {
    if (predicate(this.getSnapshot())) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          this._stateWaiters.delete(waiter);
          resolve(false);
        }, timeoutMs),
      };
      waiter.timer.unref?.();
      this._stateWaiters.add(waiter);
    });
  }

  _updateSnapshot(topic, payload) {
    const upper = payload.toUpperCase();
    this.snapshot.updatedAt = new Date().toISOString();

    switch (topic) {
      case TELEMETRY_TOPICS.TEMPERATURE: {
        const v = Number.parseFloat(payload);
        if (!Number.isNaN(v)) this.snapshot.telemetry.temperature = v;
        break;
      }
      case TELEMETRY_TOPICS.HUMIDITY: {
        const v = Number.parseFloat(payload);
        if (!Number.isNaN(v)) this.snapshot.telemetry.humidity = v;
        break;
      }
      case TELEMETRY_TOPICS.SOIL: {
        const v = Number.parseInt(payload, 10);
        if (!Number.isNaN(v)) this.snapshot.telemetry.soil = v;
        break;
      }
      case TELEMETRY_TOPICS.WATER_LEVEL: {
        const v = Number.parseInt(payload, 10);
        if (!Number.isNaN(v)) this.snapshot.telemetry.waterLevel = v;
        break;
      }
      case TELEMETRY_TOPICS.LIGHT: {
        const v = Number.parseInt(payload, 10);
        if (!Number.isNaN(v)) this.snapshot.telemetry.light = v;
        break;
      }
      case STATE_TOPICS.PUMP_STATE:
        if (upper === 'ON' || upper === 'OFF') this.snapshot.devices.pump = upper;
        break;
      case STATE_TOPICS.GROWLIGHT_STATE:
        if (upper === 'ON' || upper === 'OFF') this.snapshot.devices.growLight = upper;
        break;
      case STATE_TOPICS.ROOF_STATE:
        if (upper === 'OPEN' || upper === 'CLOSED') this.snapshot.devices.roof = upper;
        break;
      case STATE_TOPICS.MODE_STATE:
        if (upper === 'AUTO' || upper === 'MANUAL') this.snapshot.devices.mode = upper;
        break;
      case STATE_TOPICS.DEVICE_STATUS:
        if (upper === 'ONLINE' || upper === 'OFFLINE')
          this.snapshot.deviceStatus = upper;
        break;
      default:
        break;
    }
  }

  async publishCommand(topic, payload) {
    if (!ALLOWED_COMMAND_SET.has(topic)) {
      throw new AppError(
        400,
        'Topic không nằm trong danh sách lệnh điều khiển cho phép.',
        'FORBIDDEN_TOPIC'
      );
    }

    if (!this.isConnected()) {
      throw new AppError(
        503,
        'Backend hiện chưa kết nối tới EMQX Broker.',
        'MQTT_DISCONNECTED'
      );
    }

    await new Promise((resolve, reject) => {
      this.client.publish(
        topic,
        String(payload),
        { qos: 1, retain: false },
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    this.metrics.txCommands += 1;
    return { ok: true };
  }

  async publishAndVerifyState(
    topic,
    payload,
    predicate,
    { timeoutMs = 1500, maxAttempts = 2 } = {}
  ) {
    let attempts = 0;
    while (attempts < maxAttempts) {
      attempts += 1;
      await this.publishCommand(topic, payload);
      const confirmed = await this._waitForState(predicate, timeoutMs);
      if (confirmed) {
        return { ok: true, confirmed: true, attempts };
      }
    }
    return { ok: true, confirmed: false, attempts };
  }

  async stop() {
    for (const w of this._stateWaiters) {
      clearTimeout(w.timer);
      w.resolve(false);
    }
    this._stateWaiters.clear();

    if (!this.client) return;
    const c = this.client;
    this.client = null;
    this.connected = false;
    await new Promise((resolve) => {
      try {
        c.end(true, {}, () => resolve());
      } catch {
        resolve();
      }
    });
  }
}
