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

// Giới hạn tối đa 80 bản tin lưu trong nhật ký MQTT trên RAM
const MAX_LOGS = 80;

// Định dạng giờ:phút:giây (HH:MM:SS) để hiển thị thời gian cập nhật & nhật ký
function formatTime(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

// Sinh mã Client ID ngẫu nhiên cho mỗi phiên mở App để tránh đụng độ trên EMQX Broker
function generateClientId() {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `smartgarden_app_${rand}`;
}

/**
 * MqttClientService - Lớp dịch vụ trung tâm (Singleton + Observer Pattern).
 *
 * Nguyên tắc tách lớp kiến trúc:
 *   - Mọi giao tiếp MQTT (kết nối WSS, subscribe, publish, tự động kết nối lại) đều đi qua lớp này;
 *     các màn hình (screens/) và giao diện (components/) KHÔNG gọi trực tiếp `paho-mqtt`.
 *   - Áp dụng Single Source of Truth: trạng thái Bơm/Đèn/Mái che/Chế độ chỉ đổi thật sự
 *     khi nhận được bản tin phản hồi từ các topic `.../state` (Retain) của ESP32.
 *   - Hỗ trợ chế độ Mô phỏng (Demo Mode) có cơ chế chụp ảnh (liveSnapshot) và khôi phục
 *     dữ liệu thật khi tắt mô phỏng để không bao giờ bị lẫn dữ liệu giả với dữ liệu ESP32.
 */
export class MqttClientService {
  constructor() {
    this.client = null;
    this.reconnectTimer = null;
    this.manualDisconnect = false; // Cờ đánh dấu người dùng chủ động ngắt -> không tự reconnect
    this.listeners = new Set();    // Danh sách callback các màn hình đang lắng nghe state (Observer Pattern)
    this.thresholdPolicy = new ThresholdPolicy();
    this.demoSimulator = new DemoSimulator(this.thresholdPolicy);
    this.hasReceivedLiveTelemetry = false; // Chặn hiện popup khi vừa mở app nhận gói Retain cũ
    this.liveSnapshot = null;      // Lưu bản chụp dữ liệu thật từ ESP32 trong lúc bật chế độ Mô phỏng
    this.state = new GardenState({ clientId: generateClientId() });
  }

  getState() {
    return this.state;
  }

  getThresholdPolicy() {
    return this.thresholdPolicy;
  }

  // Đăng ký lắng nghe thay đổi trạng thái (Observer Pattern) và trả về hàm hủy đăng ký
  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Cập nhật state bất biến và thông báo đồng loạt cho tất cả màn hình đang mở
  _emit(partial) {
    this.state = this.state.cloneWith(partial);
    this.listeners.forEach((listener) => listener(this.state));
  }

  // Ghi một dòng vào nhật ký bản tin MQTT (hướng: SYS | SUB | PUB | ERR | DEMO)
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
   * So sánh trạng thái trước và sau khi nhận dữ liệu mới để tạo sự kiện hiển thị Popup:
   *   1. Cảnh báo cạn nước (<= 15%) khóa máy bơm / mở khóa khi nước > 15%.
   *   2. Mái che nắng chuyển giữa MỞ (0°) và ĐÓNG (90°).
   *   3. Máy bơm chuyển giữa BẬT và TẮT.
   *   4. Đèn quang hợp chuyển giữa BẬT và TẮT.
   *   5. Cảnh báo độ ẩm không khí quá khô (< 40%) hoặc quá ẩm (> 85%).
   */
  _buildTransitionEvent(
    prevDevices,
    nextDevices,
    prevTelemetry,
    nextTelemetry,
    soilThreshold,
    sourceLabel
  ) {
    const water = nextTelemetry.waterLevel;
    const prevWater = prevTelemetry.waterLevel;
    const temp = nextTelemetry.temperature;
    const hum = nextTelemetry.humidity;
    const prevHum = prevTelemetry.humidity;
    const soil = nextTelemetry.soil;
    const light = nextTelemetry.light;

    // 1. Khoa an toan bom (khi muc nuoc vuot xuong <= 15%, ke ca luc bom dang OFF)
    const crossedIntoLowWater =
      water !== null &&
      water <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT &&
      (prevWater === null || prevWater > GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT);

    if (
      (prevDevices.pump === 'ON' &&
        nextDevices.pump === 'OFF' &&
        water !== null &&
        water <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT) ||
      crossedIntoLowWater
    ) {
      return {
        id: `evt_${Date.now()}`,
        type: 'danger',
        icon: 'warning',
        title: 'Cảnh báo cạn nước: Đã KHÓA máy bơm!',
        message: `Mực nước bồn giảm còn ${water}% (≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%). Hệ thống đã tự động ngắt bơm và khóa thao tác bật ở cả chế độ Tự động & Thủ công.`,
        source: sourceLabel,
        time: formatTime(),
      };
    }

    // Mo khoa an toan khi duoc cap nuoc tro lai > 15%
    if (
      prevWater !== null &&
      prevWater <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT &&
      water !== null &&
      water > GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    ) {
      return {
        id: `evt_${Date.now()}`,
        type: 'success',
        icon: 'checkmark-circle-outline',
        title: 'Đã mở khóa an toàn máy bơm',
        message: `Mực nước bồn phục hồi lên ${water}% (> ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%). Máy bơm đã sẵn sàng hoạt động.`,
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
            : 'Trạng thái mái che vừa được cập nhật.',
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
              : `Độ ẩm đất đạt ${soil}% (≥ mức ngừng tưới ${offAt}%), hệ thống tự động tắt máy bơm.`
            : `Đã chuyển máy bơm sang ${isOn ? 'BẬT' : 'TẮT'} ở chế độ Thủ công.`,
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
            : `Đã điều khiển đèn quang hợp sang ${isOn ? 'BẬT' : 'TẮT'} ở chế độ Thủ công.`,
        source: sourceLabel,
        time: formatTime(),
      };
    }

    // 5. Canh bao do am khong khi (< 40% kho hanh hoac > 85% am cao)
    if (hum !== null && prevHum !== null) {
      const wasNormal = prevHum >= 40 && prevHum <= 85;
      if (wasNormal && hum < 40) {
        return {
          id: `evt_${Date.now()}`,
          type: 'warning',
          icon: 'alert-circle-outline',
          title: 'Cảnh báo: Không khí khô hanh!',
          message: `Độ ẩm không khí giảm xuống ${hum.toFixed(0)}% (< 40%). Nên kiểm tra độ ẩm đất hoặc phun sương cho cây.`,
          source: sourceLabel,
          time: formatTime(),
        };
      }
      if (wasNormal && hum > 85) {
        return {
          id: `evt_${Date.now()}`,
          type: 'warning',
          icon: 'rainy-outline',
          title: 'Cảnh báo: Độ ẩm không khí quá cao!',
          message: `Độ ẩm không khí tăng lên ${hum.toFixed(0)}% (> 85%), dễ phát sinh nấm bệnh nếu thiếu thông thoáng.`,
          source: sourceLabel,
          time: formatTime(),
        };
      }
    }

    return null;
  }

  // =====================================================
  // CHẾ ĐỘ MÔ PHỎNG TRỰC TIẾP TRÊN ỨNG DỤNG (DEMO MODE)
  // =====================================================

  // Bật/tắt chế độ mô phỏng: khi bật sẽ chụp lại dữ liệu thật (liveSnapshot),
  // khi tắt sẽ khôi phục đúng dữ liệu thật mới nhất từ ESP32.
  setDemoMode(enabled) {
    const nextEnabled = Boolean(enabled);
    if (!nextEnabled) {
      const restored = this.liveSnapshot
        ? {
            telemetry: this.liveSnapshot.telemetry,
            history: this.liveSnapshot.history,
            devices: this.liveSnapshot.devices,
            soilThreshold: this.liveSnapshot.soilThreshold,
            lastUpdatedAt: this.liveSnapshot.lastUpdatedAt,
          }
        : {};
      this.liveSnapshot = null;
      this._emit({ demoMode: false, activeEvent: null, ...restored });
      this._appendLog('DEMO', 'simulator', 'Đã tắt chế độ mô phỏng — quay lại dữ liệu ESP32.');
      return;
    }

    if (!this.state.demoMode) {
      this.liveSnapshot = {
        telemetry: { ...this.state.telemetry },
        history: {
          temperature: [...this.state.history.temperature],
          humidity: [...this.state.history.humidity],
          soil: [...this.state.history.soil],
          waterLevel: [...this.state.history.waterLevel],
          light: [...this.state.history.light],
        },
        devices: { ...this.state.devices },
        soilThreshold: this.state.soilThreshold,
        lastUpdatedAt: this.state.lastUpdatedAt,
      };
    }

    // Khởi tạo bộ giá trị sát ngưỡng khi chưa có dữ liệu để chỉ cần bấm 1-2 lần là thấy hiệu ứng
    const baseTelemetry = {
      temperature: this.state.telemetry.temperature ?? 30.0,
      humidity: this.state.telemetry.humidity ?? 65.0,
      soil: this.state.telemetry.soil ?? 35,
      waterLevel: this.state.telemetry.waterLevel ?? 25,
      light: this.state.telemetry.light ?? 35,
    };

    const nextDevices = this.demoSimulator.evaluate({
      telemetry: baseTelemetry,
      devices: { ...this.state.devices, mode: 'AUTO' },
      soilThreshold: this.state.soilThreshold,
    });

    const emptyHistory = {
      temperature: [],
      humidity: [],
      soil: [],
      waterLevel: [],
      light: [],
    };
    const nextHistory = GardenState.pushHistory(emptyHistory, baseTelemetry);

    this._emit({
      demoMode: true,
      telemetry: baseTelemetry,
      history: nextHistory,
      devices: nextDevices,
      lastUpdatedAt: formatTime(),
    });
    this._appendLog(
      'DEMO',
      'simulator',
      'Đã bật chế độ mô phỏng (Tự động) — tăng/giảm 5 thông số ngay trên ứng dụng.'
    );
  }

  // Áp dụng giá trị cảm biến mô phỏng người dùng vừa bấm tăng/giảm, tính lại thiết bị và cập nhật biểu đồ
  applyDemoTelemetry(patch) {
    if (!this.state.demoMode) return;

    const prevDevices = this.state.devices;
    const prevTelemetry = this.state.telemetry;
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    const nextTelemetry = {
      temperature:
        patch.temperature !== undefined
          ? Number(clamp(patch.temperature, 10, 50).toFixed(1))
          : prevTelemetry.temperature,
      humidity:
        patch.humidity !== undefined
          ? Number(clamp(patch.humidity, 10, 100).toFixed(1))
          : prevTelemetry.humidity,
      soil:
        patch.soil !== undefined
          ? Math.round(clamp(patch.soil, 0, 100))
          : prevTelemetry.soil,
      waterLevel:
        patch.waterLevel !== undefined
          ? Math.round(clamp(patch.waterLevel, 0, 100))
          : prevTelemetry.waterLevel,
      light:
        patch.light !== undefined
          ? Math.round(clamp(patch.light, 0, 100))
          : prevTelemetry.light,
    };

    const nextDevices = this.demoSimulator.evaluate({
      telemetry: nextTelemetry,
      devices: prevDevices,
      soilThreshold: this.state.soilThreshold,
    });

    const event = this._buildTransitionEvent(
      prevDevices,
      nextDevices,
      prevTelemetry,
      nextTelemetry,
      this.state.soilThreshold,
      'Chế độ mô phỏng'
    );

    const nextHistory = GardenState.pushHistory(this.state.history, nextTelemetry);

    this._emit({
      telemetry: nextTelemetry,
      history: nextHistory,
      devices: nextDevices,
      lastUpdatedAt: formatTime(),
      activeEvent: event ?? this.state.activeEvent,
    });
  }

  // Kích hoạt nhanh một trong 5 kịch bản môi trường cài sẵn (Lý tưởng, Nắng gắt, Đất khô, Cạn nước, Trời tối)
  applyDemoScenario(scenarioId) {
    const found = DEMO_SCENARIOS.find((s) => s.id === scenarioId);
    if (!found) return;
    if (!this.state.demoMode) {
      this.setDemoMode(true);
    } else if (this.state.devices.mode !== 'AUTO') {
      // Bảo đảm kịch bản nhanh luôn chạy ở chế độ Tự động kể cả khi trước đó đang ở Thủ công
      this._emit({
        devices: { ...this.state.devices, mode: 'AUTO' },
      });
    }
    this._appendLog('DEMO', 'scenario', `Kích hoạt kịch bản: ${found.label}`);
    this.applyDemoTelemetry(found.values);
  }

  // =====================================================
  // KẾT NỐI MQTT OVER WSS (THƯ VIỆN PAHO-MQTT)
  // =====================================================

  // Bật/tắt tùy chọn tự động kết nối lại sau mỗi 5 giây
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

  // Hẹn giờ tự động kết nối lại sau reconnectDelayMs (5 giây) nếu không phải người dùng chủ động ngắt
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

  // Khởi tạo phiên kết nối bảo mật WSS tới EMQX Cloud Serverless và gắn 2 callback chính:
  //   - onConnectionLost: phát hiện rớt mạng -> khóa nút điều khiển & kích hoạt tự kết nối lại.
  //   - onMessageArrived: nhận gói tin từ 10 topic để cập nhật giao diện theo thời gian thực.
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

  // Ngắt kết nối chủ động (không tự động reconnect trừ khi người dùng bấm Kết nối lại)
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

  // Đăng ký nhận (Subscribe) 10 topic theo hợp đồng ACL:
  //   - 5 topic cảm biến dùng QoS 0 (gửi liên tục mỗi 3s, ưu tiên nhẹ băng thông).
  //   - 5 topic trạng thái thiết bị + LWT dùng QoS 1 (bảo đảm đồng bộ chính xác).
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

  // Xử lý mọi bản tin MQTT đến từ EMQX Broker (phân loại theo topic và cập nhật GardenState)
  _handleIncomingMessage(message) {
    const topic = message.destinationName;
    const rawPayload = String(message.payloadString ?? '').trim();
    const upperPayload = rawPayload.toUpperCase();
    const retainLabel = message.retained ? 'RETAIN' : '';

    this._appendLog('SUB', topic, rawPayload, retainLabel);

    // Khi đang bật chế độ Mô phỏng, vẫn cập nhật ngầm dữ liệu ESP32 vào liveSnapshot
    // để lúc tắt mô phỏng có ngay số liệu thật mới nhất mà không làm nhảy giao diện mô phỏng.
    if (this.state.demoMode) {
      if (this.liveSnapshot) {
        const snapPatch = {};
        if (topic === TELEMETRY_TOPICS.TEMPERATURE) {
          const val = parseFloat(rawPayload);
          if (!Number.isNaN(val)) {
            this.liveSnapshot.telemetry.temperature = val;
            snapPatch.temperature = val;
            this.hasReceivedLiveTelemetry = true;
          }
        } else if (topic === TELEMETRY_TOPICS.HUMIDITY) {
          const val = parseFloat(rawPayload);
          if (!Number.isNaN(val)) {
            this.liveSnapshot.telemetry.humidity = val;
            snapPatch.humidity = val;
            this.hasReceivedLiveTelemetry = true;
          }
        } else if (topic === TELEMETRY_TOPICS.SOIL) {
          const val = parseInt(rawPayload, 10);
          if (!Number.isNaN(val)) {
            this.liveSnapshot.telemetry.soil = val;
            snapPatch.soil = val;
            this.hasReceivedLiveTelemetry = true;
          }
        } else if (topic === TELEMETRY_TOPICS.WATER_LEVEL) {
          const val = parseInt(rawPayload, 10);
          if (!Number.isNaN(val)) {
            this.liveSnapshot.telemetry.waterLevel = val;
            snapPatch.waterLevel = val;
            this.hasReceivedLiveTelemetry = true;
          }
        } else if (topic === TELEMETRY_TOPICS.LIGHT) {
          const val = parseInt(rawPayload, 10);
          if (!Number.isNaN(val)) {
            this.liveSnapshot.telemetry.light = val;
            snapPatch.light = val;
            this.hasReceivedLiveTelemetry = true;
          }
        } else if (topic === STATE_TOPICS.PUMP_STATE && (upperPayload === 'ON' || upperPayload === 'OFF')) {
          this.liveSnapshot.devices.pump = upperPayload;
        } else if (topic === STATE_TOPICS.GROWLIGHT_STATE && (upperPayload === 'ON' || upperPayload === 'OFF')) {
          this.liveSnapshot.devices.growLight = upperPayload;
        } else if (topic === STATE_TOPICS.ROOF_STATE && (upperPayload === 'OPEN' || upperPayload === 'CLOSED')) {
          this.liveSnapshot.devices.roof = upperPayload;
        } else if (topic === STATE_TOPICS.MODE_STATE && (upperPayload === 'AUTO' || upperPayload === 'MANUAL')) {
          this.liveSnapshot.devices.mode = upperPayload;
        } else if (topic === STATE_TOPICS.DEVICE_STATUS && (upperPayload === 'ONLINE' || upperPayload === 'OFFLINE')) {
          this._emit({ deviceStatus: upperPayload });
        }
        if (Object.keys(snapPatch).length > 0) {
          this.liveSnapshot.history = GardenState.pushHistory(this.liveSnapshot.history, snapPatch);
          this.liveSnapshot.lastUpdatedAt = formatTime();
        }
      }
      return;
    }

    const nowText = formatTime();
    const prevDevices = this.state.devices;
    const prevTelemetry = this.state.telemetry;
    const nextTelemetry = { ...this.state.telemetry };
    const nextDevices = { ...this.state.devices };
    let nextDeviceStatus = this.state.deviceStatus;
    const historyPatch = {};

    switch (topic) {
      case TELEMETRY_TOPICS.TEMPERATURE: {
        const val = parseFloat(rawPayload);
        if (!Number.isNaN(val)) {
          nextTelemetry.temperature = val;
          historyPatch.temperature = val;
          this.hasReceivedLiveTelemetry = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.HUMIDITY: {
        const val = parseFloat(rawPayload);
        if (!Number.isNaN(val)) {
          nextTelemetry.humidity = val;
          historyPatch.humidity = val;
          this.hasReceivedLiveTelemetry = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.SOIL: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) {
          nextTelemetry.soil = val;
          historyPatch.soil = val;
          this.hasReceivedLiveTelemetry = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.WATER_LEVEL: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) {
          nextTelemetry.waterLevel = val;
          historyPatch.waterLevel = val;
          this.hasReceivedLiveTelemetry = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.LIGHT: {
        const val = parseInt(rawPayload, 10);
        if (!Number.isNaN(val)) {
          nextTelemetry.light = val;
          historyPatch.light = val;
          this.hasReceivedLiveTelemetry = true;
        }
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

    // Chỉ bật Popup khi đây là gói tin mới thực sự (không bật popup cho gói Retain đồng bộ lúc vừa mở app)
    let event = null;
    if (!message.retained && this.hasReceivedLiveTelemetry) {
      event = this._buildTransitionEvent(
        prevDevices,
        nextDevices,
        prevTelemetry,
        nextTelemetry,
        this.state.soilThreshold,
        'Smart Garden ESP32'
      );
    }

    const nextHistory =
      Object.keys(historyPatch).length > 0
        ? GardenState.pushHistory(this.state.history, historyPatch)
        : this.state.history;

    this._emit({
      telemetry: nextTelemetry,
      history: nextHistory,
      devices: nextDevices,
      deviceStatus: nextDeviceStatus,
      lastUpdatedAt: nowText,
      activeEvent: event ?? this.state.activeEvent,
    });
  }

  // Gửi một lệnh điều khiển/cài đặt xuống ESP32 qua MQTT Broker với QoS 1 (At Least Once)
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

  // Gửi lệnh chuyển chế độ AUTO / MANUAL tới topic `smartgarden/mode/set` (QoS 1)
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
        this.state.telemetry,
        this.state.soilThreshold,
        'Chế độ mô phỏng'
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

  // Gửi lệnh bật/tắt máy bơm tới `smartgarden/pump/set` (chỉ cho phép khi đang MANUAL và mực nước > 15%)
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
        this.state.telemetry,
        this.state.soilThreshold,
        'Chế độ mô phỏng'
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

  // Gửi lệnh bật/tắt đèn quang hợp tới `smartgarden/growlight/set` (chỉ cho phép khi đang MANUAL)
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
        this.state.telemetry,
        this.state.soilThreshold,
        'Chế độ mô phỏng'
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

  // Kiểm tra hợp lệ ngưỡng độ ẩm đất (0–100) qua ThresholdPolicy rồi publish tới `smartgarden/threshold/soil`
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
        this.state.telemetry,
        check.value,
        'Chế độ mô phỏng'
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

// Xuất duy nhất một thể hiện (Singleton) để mọi màn hình dùng chung một kết nối MQTT
export const mqttClientService = new MqttClientService();
