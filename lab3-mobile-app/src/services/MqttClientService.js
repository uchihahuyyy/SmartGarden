import { Client, Message } from 'paho-mqtt';
import {
  GARDEN_LIMITS,
  MQTT_BROKER_CONFIG,
  PUBLISH_TOPICS,
  STATE_TOPICS,
  TELEMETRY_TOPICS,
} from '../constants/mqttConfig';
import { DemoSimulator, DEMO_SCENARIOS } from '../models/DemoSimulator';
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
 * MqttClientService - Singleton OOP quan ly ket noi WSS, dong bo 10 topic,
 * che do Demo Simulator tai cho va phat su kien Popup khi thiet bi kich hoat.
 */
export class MqttClientService {
  constructor() {
    this.client = null;
    this.reconnectTimer = null;
    this.manualDisconnect = false;
    this.listeners = new Set();
    this.thresholdPolicy = new ThresholdPolicy();
    this.demoSimulator = new DemoSimulator(this.thresholdPolicy);
    this.hasReceivedLiveTelemetry = false;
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
      direction, // 'SYS' | 'SUB' | 'PUB' | 'ERR' | 'DEMO'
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

  dismissEvent() {
    if (this.state.activeEvent) {
      this._emit({ activeEvent: null });
    }
  }

  /**
   * Phat hien thay doi trang thai thiet bi hoac khoa an toan de hien Popup thong bao.
   */
  _buildTransitionEvent(prevDevices, nextDevices, telemetry, soilThreshold, sourceLabel) {
    const water = telemetry.waterLevel;
    const temp = telemetry.temperature;
    const soil = telemetry.soil;
    const light = telemetry.light;

    // 1. Khoa an toan bom uu tien cao nhat
    if (
      prevDevices.pump === 'ON' &&
      nextDevices.pump === 'OFF' &&
      water !== null &&
      water <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    ) {
      return {
        id: `evt_${Date.now()}`,
        type: 'danger',
        icon: 'warning',
        title: 'Khóa an toàn: Đã NGẮT máy bơm!',
        message: `Mực nước bồn chỉ còn ${water}% (≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%). Hệ thống bắt buộc ngắt Relay để bảo vệ bơm.`,
        source: sourceLabel,
        time: formatTime(),
      };
    }

    // 2. Mai che nang chuyen trang thai
    if (prevDevices.roof !== nextDevices.roof) {
      const closed = nextDevices.roof === 'CLOSED';
      return {
        id: `evt_${Date.now()}`,
        type: closed ? 'warning' : 'success',
        icon: 'umbrella-outline',
        title: closed ? 'Mái che nắng đã ĐÓNG (90°)' : 'Mái che nắng đã MỞ (0°)',
        message:
          temp !== null
            ? closed
              ? `Nhiệt độ tăng lên ${temp.toFixed(1)}°C (≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C), tự động kéo mái che bảo vệ cây.`
              : `Nhiệt độ hạ xuống ${temp.toFixed(1)}°C (≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C), tự động mở mái che đón nắng.`
            : 'Trạng thái Servo mái che vừa được cập nhật.',
        source: sourceLabel,
        time: formatTime(),
      };
    }

    // 3. May bom chuyen trang thai
    if (prevDevices.pump !== nextDevices.pump) {
      const isOn = nextDevices.pump === 'ON';
      const offAt = this.thresholdPolicy.getOffThreshold(soilThreshold);
      return {
        id: `evt_${Date.now()}`,
        type: isOn ? 'info' : 'success',
        icon: 'water',
        title: isOn ? 'Máy bơm tưới cây đã BẬT' : 'Máy bơm tưới cây đã TẮT',
        message:
          nextDevices.mode === 'AUTO' && soil !== null
            ? isOn
              ? `Độ ẩm đất giảm còn ${soil}% (< ${soilThreshold}%) và bồn còn ${water ?? '--'}% nước.`
              : `Độ ẩm đất đạt ${soil}% (≥ ngưỡng tắt Hysteresis ${offAt}%).`
            : `Đã chuyển máy bơm sang ${nextDevices.pump} ở chế độ MANUAL.`,
        source: sourceLabel,
        time: formatTime(),
      };
    }

    // 4. Den quang hop chuyen trang thai
    if (prevDevices.growLight !== nextDevices.growLight) {
      const isOn = nextDevices.growLight === 'ON';
      return {
        id: `evt_${Date.now()}`,
        type: isOn ? 'warning' : 'success',
        icon: 'bulb',
        title: isOn ? 'Đèn quang hợp đã BẬT' : 'Đèn quang hợp đã TẮT',
        message:
          nextDevices.mode === 'AUTO' && light !== null
            ? isOn
              ? `Ánh sáng giảm xuống ${light}% (< ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%), tự động bổ sung ánh sáng.`
              : `Ánh sáng đạt ${light}% (≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%), tự động tắt đèn tiết kiệm điện.`
            : `Đã điều khiển đèn quang hợp sang ${nextDevices.growLight} ở chế độ MANUAL.`,
        source: sourceLabel,
        time: formatTime(),
      };
    }

    return null;
  }

  // =====================================================
  // CHE DO DEMO SIMULATOR TRUC TIEP TREN APP
  // =====================================================

  setDemoMode(enabled) {
    const nextEnabled = Boolean(enabled);
    if (!nextEnabled) {
      this._emit({ demoMode: false, activeEvent: null });
      this._appendLog('DEMO', 'simulator', 'Đã tắt Demo Mode — quay lại dữ liệu Wokwi.');
      return;
    }

    // Khoi tao bo gia tri mac dinh neu chua co du lieu tu Wokwi
    const ideal = DEMO_SCENARIOS[0].values;
    const baseTelemetry = {
      temperature: this.state.telemetry.temperature ?? ideal.temperature,
      humidity: this.state.telemetry.humidity ?? ideal.humidity,
      soil: this.state.telemetry.soil ?? ideal.soil,
      waterLevel: this.state.telemetry.waterLevel ?? ideal.waterLevel,
      light: this.state.telemetry.light ?? ideal.light,
    };

    const nextDevices = this.demoSimulator.evaluate({
      telemetry: baseTelemetry,
      devices: this.state.devices,
      soilThreshold: this.state.soilThreshold,
    });

    this._emit({
      demoMode: true,
      telemetry: baseTelemetry,
      devices: nextDevices,
      lastUpdatedAt: formatTime(),
    });
    this._appendLog(
      'DEMO',
      'simulator',
      'Đã bật Demo Mode — tăng/giảm thông số ngay trên App để test.'
    );
  }

  applyDemoTelemetry(patch) {
    if (!this.state.demoMode) return;

    const prevDevices = this.state.devices;
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    const nextTelemetry = {
      temperature:
        patch.temperature !== undefined
          ? Number(clamp(patch.temperature, 10, 50).toFixed(1))
          : this.state.telemetry.temperature,
      humidity:
        patch.humidity !== undefined
          ? Number(clamp(patch.humidity, 10, 100).toFixed(1))
          : this.state.telemetry.humidity,
      soil:
        patch.soil !== undefined
          ? Math.round(clamp(patch.soil, 0, 100))
          : this.state.telemetry.soil,
      waterLevel:
        patch.waterLevel !== undefined
          ? Math.round(clamp(patch.waterLevel, 0, 100))
          : this.state.telemetry.waterLevel,
      light:
        patch.light !== undefined
          ? Math.round(clamp(patch.light, 0, 100))
          : this.state.telemetry.light,
    };

    const nextDevices = this.demoSimulator.evaluate({
      telemetry: nextTelemetry,
      devices: prevDevices,
      soilThreshold: this.state.soilThreshold,
    });

    const event = this._buildTransitionEvent(
      prevDevices,
      nextDevices,
      nextTelemetry,
      this.state.soilThreshold,
      'Demo Simulator'
    );

    this._emit({
      telemetry: nextTelemetry,
      devices: nextDevices,
      lastUpdatedAt: formatTime(),
      activeEvent: event ?? this.state.activeEvent,
    });
  }

  applyDemoScenario(scenarioId) {
    const found = DEMO_SCENARIOS.find((s) => s.id === scenarioId);
    if (!found) return;
    if (!this.state.demoMode) {
      this.setDemoMode(true);
    }
    this._appendLog('DEMO', 'scenario', `Kích hoạt kịch bản: ${found.label}`);
    this.applyDemoTelemetry(found.values);
  }

  // =====================================================
  // KET NOI MQTT OVER WSS (PAHO-MQTT)
  // =====================================================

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
          this.hasReceivedLiveTelemetry = false;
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
      'Đã đăng ký 10 topic (5 cảm biến QoS 0 + 5 state/status QoS 1)'
    );
  }

  _handleIncomingMessage(message) {
    const topic = message.destinationName;
    const rawPayload = String(message.payloadString ?? '').trim();
    const upperPayload = rawPayload.toUpperCase();
    const retainLabel = message.retained ? 'RETAIN' : '';

    this._appendLog('SUB', topic, rawPayload, retainLabel);

    // Khi dang bat Demo Simulator, khong de goi tin Wokwi ghi de len gia tri dang demo
    if (this.state.demoMode) {
      return;
    }

    const nowText = formatTime();
    const prevDevices = this.state.devices;
    const nextTelemetry = { ...this.state.telemetry };
    const nextDevices = { ...this.state.devices };
    let nextDeviceStatus = this.state.deviceStatus;

    switch (topic) {
      case TELEMETRY_TOPICS.TEMPERATURE: {
        const val = parseFloat(rawPayload);
        if (!Number.isNaN(val)) {
          nextTelemetry.temperature = val;
          this.hasReceivedLiveTelemetry = true;
        }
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

    // Chi bat Popup sau khi da qua dot dong bo Retain ban dau
    let event = null;
    if (!message.retained && this.hasReceivedLiveTelemetry) {
      event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        nextTelemetry,
        this.state.soilThreshold,
        'ESP32 Wokwi'
      );
    }

    this._emit({
      telemetry: nextTelemetry,
      devices: nextDevices,
      deviceStatus: nextDeviceStatus,
      lastUpdatedAt: nowText,
      activeEvent: event ?? this.state.activeEvent,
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
      return { ok: false, error: 'Chưa kết nối MQTT Broker.' };
    }
    const normalized = mode === 'MANUAL' ? 'MANUAL' : 'AUTO';

    if (this.state.demoMode) {
      const prevDevices = this.state.devices;
      const nextDevices = this.demoSimulator.evaluate({
        telemetry: this.state.telemetry,
        devices: { ...prevDevices, mode: normalized },
        soilThreshold: this.state.soilThreshold,
      });
      const event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        this.state.telemetry,
        this.state.soilThreshold,
        'Demo Simulator'
      );
      this._emit({
        devices: nextDevices,
        activeEvent: event ?? this.state.activeEvent,
      });
      this._appendLog('DEMO', 'mode', normalized);
      return { ok: true };
    }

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
    const target = turnOn ? 'ON' : 'OFF';

    if (this.state.demoMode) {
      const prevDevices = this.state.devices;
      const nextDevices = { ...prevDevices, pump: target };
      const event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        this.state.telemetry,
        this.state.soilThreshold,
        'Demo Simulator'
      );
      this._emit({
        devices: nextDevices,
        activeEvent: event ?? this.state.activeEvent,
      });
      this._appendLog('DEMO', 'pump', target);
      return { ok: true };
    }

    return this.publishCommand(PUBLISH_TOPICS.PUMP_SET, target);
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
    const target = turnOn ? 'ON' : 'OFF';

    if (this.state.demoMode) {
      const prevDevices = this.state.devices;
      const nextDevices = { ...prevDevices, growLight: target };
      const event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        this.state.telemetry,
        this.state.soilThreshold,
        'Demo Simulator'
      );
      this._emit({
        devices: nextDevices,
        activeEvent: event ?? this.state.activeEvent,
      });
      this._appendLog('DEMO', 'growLight', target);
      return { ok: true };
    }

    return this.publishCommand(PUBLISH_TOPICS.GROWLIGHT_SET, target);
  }

  setSoilThreshold(rawInput) {
    if (!this.state.canControlDevice) {
      return { ok: false, error: 'Chưa kết nối MQTT Broker.' };
    }

    const check = this.thresholdPolicy.validate(rawInput);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    if (this.state.demoMode) {
      const prevDevices = this.state.devices;
      const nextDevices = this.demoSimulator.evaluate({
        telemetry: this.state.telemetry,
        devices: prevDevices,
        soilThreshold: check.value,
      });
      const event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        this.state.telemetry,
        check.value,
        'Demo Simulator'
      );
      this._emit({
        soilThreshold: check.value,
        devices: nextDevices,
        activeEvent: event ?? this.state.activeEvent,
      });
      this._appendLog('DEMO', 'threshold', String(check.value));
      return { ok: true };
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
