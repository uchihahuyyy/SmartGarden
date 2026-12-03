import { Client, Message } from 'paho-mqtt';
import {
  MQTT_BROKER_CONFIG,
  PUBLISH_TOPICS,
  STATE_TOPICS,
  TELEMETRY_TOPICS,
} from '../constants/mqttConfig';
import { GardenState } from '../models/GardenState';
import { ThresholdPolicy } from '../models/ThresholdPolicy';

const MAX_LOGS = 80;

function formatTime(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function generateClientId() {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `smartgarden_v2_${rand}`;
}

/**
 * MqttClientService - Lop Singleton OOP quan ly ket noi WSS qua paho-mqtt,
 * dong bo 10 topic tu ESP32, gui lenh QoS 1 va luu Live Log toi da 80 ban tin.
 */
export class MqttClientService {
  constructor() {
    this.client = null;
    this.reconnectTimer = null;
    this.manualDisconnect = false;
    this.listeners = new Set();
    this.thresholdPolicy = new ThresholdPolicy();
    this.state = new GardenState({ clientId: generateClientId() });
  }

  getState() {
    return this.state;
  }

  getThresholdPolicy() {
    return this.thresholdPolicy;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  _emit(partial) {
    this.state = this.state.cloneWith(partial);
    this.listeners.forEach((listener) => listener(this.state));
  }

  _appendLog(direction, topic, payload, meta = '') {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      time: formatTime(),
      direction, // 'SYS' | 'SUB' | 'PUB' | 'ERR'
      topic,
      payload: String(payload),
      meta,
    };
    const nextLogs = [entry, ...this.state.logs].slice(0, MAX_LOGS);
    this._emit({ logs: nextLogs });
  }

  clearLogs() {
    this._emit({ logs: [] });
  }

  setAutoReconnect(enabled) {
    const nextEnabled = Boolean(enabled);
    this._emit({ autoReconnect: nextEnabled });
    this._appendLog(
      'SYS',
      'auto-reconnect',
      nextEnabled ? 'ENABLED' : 'DISABLED'
    );
    if (!nextEnabled) {
      this._clearReconnectTimer();
    }
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _scheduleReconnect() {
    this._clearReconnectTimer();
    if (this.manualDisconnect || !this.state.autoReconnect) {
      return;
    }

    const nextAttempt = this.state.reconnectAttempts + 1;
    this._emit({
      connectionStatus: 'reconnecting',
      isConnected: false,
      reconnectAttempts: nextAttempt,
    });
    this._appendLog(
      'SYS',
      'reconnect',
      `Thử kết nối lại lần #${nextAttempt} sau ${
        MQTT_BROKER_CONFIG.reconnectDelayMs / 1000
      }s...`
    );

    this.reconnectTimer = setTimeout(() => {
      this.connect(true);
    }, MQTT_BROKER_CONFIG.reconnectDelayMs);
  }

  connect(isRetry = false) {
    this._clearReconnectTimer();
    this.manualDisconnect = false;

    if (this.client && this.client.isConnected()) {
      return;
    }

    this._emit({
      connectionStatus: isRetry ? 'reconnecting' : 'connecting',
      isConnected: false,
      lastError: null,
    });

    if (!isRetry) {
      this._appendLog(
        'SYS',
        `${MQTT_BROKER_CONFIG.host}:${MQTT_BROKER_CONFIG.port}${MQTT_BROKER_CONFIG.path}`,
        `Đang kết nối WSS (user: ${MQTT_BROKER_CONFIG.username})...`
      );
    }

    try {
      const client = new Client(
        MQTT_BROKER_CONFIG.host,
        Number(MQTT_BROKER_CONFIG.port),
        MQTT_BROKER_CONFIG.path,
        this.state.clientId
      );

      client.onConnectionLost = (responseObject) => {
        const reason =
          responseObject?.errorMessage || 'Mất kết nối tới MQTT Broker';
        this._emit({
          isConnected: false,
          connectionStatus: 'disconnected',
          lastError: this.manualDisconnect ? null : reason,
        });
        this._appendLog(
          this.manualDisconnect ? 'SYS' : 'ERR',
          'connection',
          this.manualDisconnect ? 'Đã ngắt kết nối chủ động' : reason
        );

        if (!this.manualDisconnect) {
          this._scheduleReconnect();
        }
      };

      client.onMessageArrived = (message) => {
        this._handleIncomingMessage(message);
      };

      this.client = client;

      client.connect({
        useSSL: MQTT_BROKER_CONFIG.useSSL,
        userName: MQTT_BROKER_CONFIG.username,
        password: MQTT_BROKER_CONFIG.password,
        mqttVersion: 4,
        cleanSession: true,
        keepAliveInterval: MQTT_BROKER_CONFIG.keepAliveInterval,
        timeout: MQTT_BROKER_CONFIG.connectTimeoutSec,
        onSuccess: () => {
          this._emit({
            connectionStatus: 'connected',
            isConnected: true,
            reconnectAttempts: 0,
            lastError: null,
          });
          this._appendLog('SYS', 'broker', 'Kết nối EMQX WSS thành công!');
          this._subscribeAllTopics();
        },
        onFailure: (err) => {
          const errMsg = err?.errorMessage || 'Không thể kết nối MQTT Broker';
          this._emit({
            connectionStatus: 'disconnected',
            isConnected: false,
            lastError: errMsg,
          });
          this._appendLog('ERR', 'connect-failed', errMsg);
          this._scheduleReconnect();
        },
      });
    } catch (error) {
      const errMsg = error?.message || 'Lỗi khởi tạo Paho MQTT Client';
      this._emit({
        connectionStatus: 'disconnected',
        isConnected: false,
        lastError: errMsg,
      });
      this._appendLog('ERR', 'exception', errMsg);
      this._scheduleReconnect();
    }
  }

  disconnect() {
    this.manualDisconnect = true;
    this._clearReconnectTimer();

    try {
      if (this.client && this.client.isConnected()) {
        this.client.disconnect();
      }
    } catch (e) {
      // Socket da dong
    }

    this._emit({
      connectionStatus: 'disconnected',
      isConnected: false,
      reconnectAttempts: 0,
    });
    this._appendLog('SYS', 'broker', 'Đã ngắt kết nối theo yêu cầu người dùng.');
  }

  reconnectNow() {
    this.manualDisconnect = false;
    this._clearReconnectTimer();
    try {
      if (this.client && this.client.isConnected()) {
        this.client.disconnect();
      }
    } catch (e) {
      // Bo qua neu chua ket noi
    }
    this._emit({ reconnectAttempts: 0 });
    this.connect(false);
  }

  _subscribeAllTopics() {
    if (!this.client || !this.client.isConnected()) return;

    // 5 topic cam bien (QoS 0)
    Object.values(TELEMETRY_TOPICS).forEach((topic) => {
      this.client.subscribe(topic, {
        qos: 0,
        onFailure: (err) => {
          this._appendLog(
            'ERR',
            topic,
            `Subscribe thất bại: ${err?.errorMessage || 'ACL/Network error'}`
          );
        },
      });
    });

    // 4 topic state retain + 1 topic LWT status (QoS 1)
    Object.values(STATE_TOPICS).forEach((topic) => {
      this.client.subscribe(topic, {
        qos: 1,
        onFailure: (err) => {
          this._appendLog(
            'ERR',
            topic,
            `Subscribe thất bại: ${err?.errorMessage || 'ACL/Network error'}`
          );
        },
      });
    });

    this._appendLog(
      'SYS',
      'subscribe',
      'Đã đăng ký 10 topic (5 cảm biến QoS 0 + 4 state & LWT status QoS 1)'
    );
  }

  _handleIncomingMessage(message) {
    const topic = message.destinationName;
    const rawPayload = String(message.payloadString ?? '').trim();
    const upperPayload = rawPayload.toUpperCase();
    const retainLabel = message.retained ? 'RETAIN' : '';

    this._appendLog('SUB', topic, rawPayload, retainLabel);

    const nowText = formatTime();
    const nextTelemetry = { ...this.state.telemetry };
    const nextDevices = { ...this.state.devices };
    let nextDeviceStatus = this.state.deviceStatus;

    switch (topic) {
      case TELEMETRY_TOPICS.TEMPERATURE: {
        const val = parseFloat(rawPayload);
        if (!Number.isNaN(val)) nextTelemetry.temperature = val;
        break;
      }
      case TELEMETRY_TOPICS.HUMIDITY: {
        const val = parseFloat(rawPayload);
        if (!Number.isNaN(val)) nextTelemetry.humidity = val;
        break;
      }
      case TELEMETRY_TOPICS.SOIL: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) nextTelemetry.soil = val;
        break;
      }
      case TELEMETRY_TOPICS.WATER_LEVEL: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) nextTelemetry.waterLevel = val;
        break;
      }
      case TELEMETRY_TOPICS.LIGHT: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) nextTelemetry.light = val;
        break;
      }
      case STATE_TOPICS.PUMP_STATE:
        if (upperPayload === 'ON' || upperPayload === 'OFF') {
          nextDevices.pump = upperPayload;
        }
        break;
      case STATE_TOPICS.GROWLIGHT_STATE:
        if (upperPayload === 'ON' || upperPayload === 'OFF') {
          nextDevices.growLight = upperPayload;
        }
        break;
      case STATE_TOPICS.ROOF_STATE:
        if (upperPayload === 'OPEN' || upperPayload === 'CLOSED') {
          nextDevices.roof = upperPayload;
        }
        break;
      case STATE_TOPICS.MODE_STATE:
        if (upperPayload === 'AUTO' || upperPayload === 'MANUAL') {
          nextDevices.mode = upperPayload;
        }
        break;
      case STATE_TOPICS.DEVICE_STATUS:
        if (upperPayload === 'ONLINE' || upperPayload === 'OFFLINE') {
          nextDeviceStatus = upperPayload;
        }
        break;
      default:
        break;
    }

    this._emit({
      telemetry: nextTelemetry,
      devices: nextDevices,
      deviceStatus: nextDeviceStatus,
      lastUpdatedAt: nowText,
    });
  }

  publishCommand(topic, payload) {
    if (!this.client || !this.client.isConnected()) {
      const msg = 'Không thể gửi lệnh khi ứng dụng chưa kết nối Broker.';
      this._appendLog('ERR', topic, msg);
      return { ok: false, error: msg };
    }

    try {
      const message = new Message(String(payload));
      message.destinationName = topic;
      message.qos = 1;
      message.retained = false;
      this.client.send(message);

      this._appendLog('PUB', topic, String(payload), 'QoS 1');
      return { ok: true };
    } catch (error) {
      const msg = error?.message || 'Gửi bản tin MQTT thất bại.';
      this._appendLog('ERR', topic, msg);
      return { ok: false, error: msg };
    }
  }

  setMode(mode) {
    if (!this.state.canControlDevice) {
      return {
        ok: false,
        error: 'Chưa kết nối MQTT Broker.',
      };
    }
    const normalized = mode === 'MANUAL' ? 'MANUAL' : 'AUTO';
    return this.publishCommand(PUBLISH_TOPICS.MODE_SET, normalized);
  }

  setPump(turnOn) {
    if (!this.state.canTogglePump) {
      return {
        ok: false,
        error:
          this.state.getPumpDisabledReason() ||
          'Không thể điều khiển máy bơm lúc này.',
      };
    }
    return this.publishCommand(PUBLISH_TOPICS.PUMP_SET, turnOn ? 'ON' : 'OFF');
  }

  setGrowLight(turnOn) {
    if (!this.state.canToggleGrowlight) {
      return {
        ok: false,
        error:
          this.state.getGrowlightDisabledReason() ||
          'Không thể điều khiển đèn quang hợp lúc này.',
      };
    }
    return this.publishCommand(
      PUBLISH_TOPICS.GROWLIGHT_SET,
      turnOn ? 'ON' : 'OFF'
    );
  }

  setSoilThreshold(rawInput) {
    if (!this.state.canControlDevice) {
      return {
        ok: false,
        error: 'Chưa kết nối MQTT Broker.',
      };
    }

    const check = this.thresholdPolicy.validate(rawInput);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const res = this.publishCommand(
      PUBLISH_TOPICS.THRESHOLD_SOIL,
      String(check.value)
    );
    if (res.ok) {
      this._emit({ soilThreshold: check.value });
    }
    return res;
  }
}

export const mqttClientService = new MqttClientService();
