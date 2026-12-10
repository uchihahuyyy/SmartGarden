import {
  GARDEN_LIMITS,
  STATE_TOPICS,
  TELEMETRY_TOPICS,
} from '../constants/mqttTopics.js';

export class EventDetector {
  constructor({ eventService }) {
    this.eventService = eventService;
    this.prevWaterLevel = null;
    this.prevTemperature = null;
    this.prevDevices = {
      pump: null,
      growLight: null,
      roof: null,
      mode: null,
      status: null,
    };
  }

  async processMessage(topic, rawPayload, { retained = false } = {}) {
    const payload = String(rawPayload ?? '').trim();
    const upper = payload.toUpperCase();

    if (topic === TELEMETRY_TOPICS.TEMPERATURE) {
      const val = Number.parseFloat(payload);
      if (!Number.isNaN(val)) {
        this.prevTemperature = val;
      }
      return null;
    }

    if (topic === TELEMETRY_TOPICS.WATER_LEVEL) {
      const water = Number.parseInt(payload, 10);
      if (Number.isNaN(water)) return null;

      const prev = this.prevWaterLevel;
      this.prevWaterLevel = water;
      const limit = GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT;

      if (water <= limit && (prev === null || prev > limit)) {
        return this.eventService.recordEvent({
          eventType: 'WATER_LOCK',
          severity: 'danger',
          title: 'Cảnh báo cạn nước: Đã KHÓA máy bơm!',
          message: `Mực nước bồn giảm còn ${water}% (≤ ${limit}%). Đã kích hoạt khóa an toàn máy bơm.`,
          source: 'ESP32',
          notify: true,
        });
      }

      if (prev !== null && prev <= limit && water > limit) {
        return this.eventService.recordEvent({
          eventType: 'WATER_RECOVERED',
          severity: 'success',
          title: 'Đã mở khóa an toàn máy bơm',
          message: `Mực nước bồn đã phục hồi lên ${water}% (> ${limit}%).`,
          source: 'ESP32',
          notify: true,
        });
      }

      return null;
    }

    if (topic === STATE_TOPICS.PUMP_STATE && (upper === 'ON' || upper === 'OFF')) {
      const prev = this.prevDevices.pump;
      this.prevDevices.pump = upper;
      if (retained && prev === null) return null;
      if (prev !== null && prev !== upper) {
        return this.eventService.recordEvent({
          eventType: upper === 'ON' ? 'PUMP_ON' : 'PUMP_OFF',
          severity: upper === 'ON' ? 'info' : 'success',
          title: upper === 'ON' ? 'Máy bơm đã BẬT' : 'Máy bơm đã TẮT',
          message: `Trạng thái máy bơm chuyển từ ${prev} sang ${upper}.`,
          source: 'ESP32',
          notify: false,
        });
      }
      return null;
    }

    if (
      topic === STATE_TOPICS.GROWLIGHT_STATE &&
      (upper === 'ON' || upper === 'OFF')
    ) {
      const prev = this.prevDevices.growLight;
      this.prevDevices.growLight = upper;
      if (retained && prev === null) return null;
      if (prev !== null && prev !== upper) {
        return this.eventService.recordEvent({
          eventType: upper === 'ON' ? 'GROWLIGHT_ON' : 'GROWLIGHT_OFF',
          severity: upper === 'ON' ? 'warning' : 'success',
          title:
            upper === 'ON' ? 'Đèn quang hợp đã BẬT' : 'Đèn quang hợp đã TẮT',
          message: `Đèn quang hợp chuyển trạng thái sang ${upper}.`,
          source: 'ESP32',
          notify: false,
        });
      }
      return null;
    }

    if (
      topic === STATE_TOPICS.ROOF_STATE &&
      (upper === 'OPEN' || upper === 'CLOSED')
    ) {
      const prev = this.prevDevices.roof;
      this.prevDevices.roof = upper;
      if (retained && prev === null) return null;
      if (prev !== null && prev !== upper) {
        const closed = upper === 'CLOSED';
        return this.eventService.recordEvent({
          eventType: closed ? 'ROOF_CLOSED' : 'ROOF_OPEN',
          severity: closed ? 'warning' : 'success',
          title: closed
            ? 'Mái che nắng đã ĐÓNG (90°)'
            : 'Mái che nắng đã MỞ (0°)',
          message:
            this.prevTemperature !== null
              ? `Nhiệt độ hiện tại ${this.prevTemperature.toFixed(1)}°C — mái che chuyển sang ${upper}.`
              : `Mái che nắng chuyển sang ${upper}.`,
          source: 'ESP32',
          notify: closed,
        });
      }
      return null;
    }

    if (
      topic === STATE_TOPICS.MODE_STATE &&
      (upper === 'AUTO' || upper === 'MANUAL')
    ) {
      const prev = this.prevDevices.mode;
      this.prevDevices.mode = upper;
      if (retained && prev === null) return null;
      if (prev !== null && prev !== upper) {
        return this.eventService.recordEvent({
          eventType: 'MODE_CHANGED',
          severity: 'info',
          title: `Chuyển sang chế độ ${upper === 'AUTO' ? 'Tự động' : 'Thủ công'}`,
          message: `Chế độ vận hành đã đổi từ ${prev} sang ${upper}.`,
          source: 'ESP32',
          notify: false,
        });
      }
      return null;
    }

    if (
      topic === STATE_TOPICS.DEVICE_STATUS &&
      (upper === 'ONLINE' || upper === 'OFFLINE')
    ) {
      const prev = this.prevDevices.status;
      this.prevDevices.status = upper;
      if (retained && prev === null) return null;
      if (prev !== upper) {
        const offline = upper === 'OFFLINE';
        return this.eventService.recordEvent({
          eventType: offline ? 'ESP32_OFFLINE' : 'ESP32_ONLINE',
          severity: offline ? 'danger' : 'success',
          title: offline
            ? 'Mất kết nối ESP32 (LWT OFFLINE)'
            : 'Thiết bị ESP32 đã trực tuyến trở lại',
          message: offline
            ? 'EMQX Broker phát bản tin LWT OFFLINE — kiểm tra nguồn điện hoặc WiFi của ESP32.'
            : 'ESP32 đã kết nối TLS :8883 thành công lên EMQX Cloud.',
          source: 'ESP32',
          notify: offline,
        });
      }
    }

    return null;
  }
}
