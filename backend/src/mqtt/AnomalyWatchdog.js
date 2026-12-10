import {
  COMMAND_TOPICS,
  STATE_TOPICS,
  TELEMETRY_TOPICS,
} from '../constants/mqttTopics.js';

const DRY_RUN_CHECK_MS = 5 * 60 * 1000;
const MIN_EXPECTED_SOIL_GAIN = 2;
const STALE_SENSOR_MS = 5 * 60 * 1000;

export class AnomalyWatchdog {
  constructor({
    mqttWorker,
    settingsService,
    eventService,
    nowFn = () => Date.now(),
  }) {
    this.mqttWorker = mqttWorker;
    this.settingsService = settingsService;
    this.eventService = eventService;
    this.nowFn = nowFn;

    this.pumpTurnedOnAtMs = null;
    this.soilAtPumpStart = null;
    this.dryRunCheckedForCurrentSession = false;
    this.lastTelemetryAtMs = null;
    this.staleAlerted = false;
  }

  observeMessage(topic, rawPayload, { retained = false } = {}) {
    const payload = String(rawPayload ?? '').trim();
    const upper = payload.toUpperCase();
    const now = this.nowFn();

    if (Object.values(TELEMETRY_TOPICS).includes(topic)) {
      this.lastTelemetryAtMs = now;
      this.staleAlerted = false;
      return;
    }

    if (topic === STATE_TOPICS.PUMP_STATE) {
      if (upper === 'ON') {
        if (this.pumpTurnedOnAtMs === null && !retained) {
          this.pumpTurnedOnAtMs = now;
          const snap = this.mqttWorker?.getSnapshot?.();
          this.soilAtPumpStart = snap?.telemetry?.soil ?? null;
          this.dryRunCheckedForCurrentSession = false;
        }
      } else if (upper === 'OFF') {
        this.pumpTurnedOnAtMs = null;
        this.soilAtPumpStart = null;
        this.dryRunCheckedForCurrentSession = false;
      }
    }
  }

  async _forceEmergencyPumpOff() {
    if (!this.mqttWorker?.isConnected?.()) return;
    const snap = this.mqttWorker.getSnapshot();
    if (snap?.devices?.mode === 'AUTO') {
      await this.mqttWorker.publishCommand(COMMAND_TOPICS.MODE_SET, 'MANUAL');
    }
    await this.mqttWorker.publishCommand(COMMAND_TOPICS.PUMP_SET, 'OFF');
    this.pumpTurnedOnAtMs = null;
    this.soilAtPumpStart = null;
  }

  async evaluate() {
    const now = this.nowFn();
    const settings = await this.settingsService.getRawSettings();
    const snap = this.mqttWorker?.getSnapshot?.();

    // 1. Pump runtime & dry-run pipe check
    if (this.pumpTurnedOnAtMs !== null && snap?.devices?.pump === 'ON') {
      const elapsedMs = now - this.pumpTurnedOnAtMs;
      const maxRuntimeMs = (settings.maxPumpRuntimeMin || 15) * 60 * 1000;

      if (elapsedMs >= maxRuntimeMs) {
        await this._forceEmergencyPumpOff();
        await this.eventService.recordEvent({
          eventType: 'HARDWARE_PUMP_ANOMALY',
          severity: 'danger',
          title: 'Ngắt khẩn cấp: Máy bơm chạy quá thời gian an toàn!',
          message: `Máy bơm hoạt động liên tục vượt quá ${settings.maxPumpRuntimeMin} phút. Watchdog đã cưỡng chế chuyển Thủ công và ngắt bơm.`,
          source: 'WATCHDOG',
          notify: true,
        });
        return { anomaly: 'HARDWARE_PUMP_ANOMALY' };
      }

      const currentSoil = snap?.telemetry?.soil ?? null;
      if (
        !this.dryRunCheckedForCurrentSession &&
        elapsedMs >= DRY_RUN_CHECK_MS &&
        this.soilAtPumpStart !== null &&
        currentSoil !== null &&
        currentSoil - this.soilAtPumpStart < MIN_EXPECTED_SOIL_GAIN
      ) {
        this.dryRunCheckedForCurrentSession = true;
        await this._forceEmergencyPumpOff();
        await this.eventService.recordEvent({
          eventType: 'HARDWARE_PIPE_OR_PUMP_FAULT',
          severity: 'danger',
          title: 'Cảnh báo lỗi phần cứng: Bơm chạy nhưng đất không tăng ẩm!',
          message: `Độ ẩm đất giữ ở ${currentSoil}% (bắt đầu từ ${this.soilAtPumpStart}%) sau 5 phút tưới. Nghi ngờ vỡ ống, nghẹt béc hoặc hỏng bơm — đã tự động ngắt bơm.`,
          source: 'WATCHDOG',
          notify: true,
        });
        return { anomaly: 'HARDWARE_PIPE_OR_PUMP_FAULT' };
      }
    }

    // 2. Stale sensor telemetry detection while ESP32 still appears ONLINE
    if (
      snap?.deviceStatus === 'ONLINE' &&
      this.lastTelemetryAtMs !== null &&
      !this.staleAlerted &&
      now - this.lastTelemetryAtMs >= STALE_SENSOR_MS
    ) {
      this.staleAlerted = true;
      await this.eventService.recordEvent({
        eventType: 'SENSOR_STALE_WARNING',
        severity: 'warning',
        title: 'Cảnh báo: Không nhận được mẫu cảm biến mới từ ESP32',
        message: 'Thiết bị đang ONLINE nhưng đã quá 5 phút không gửi gói tin telemetry mới.',
        source: 'WATCHDOG',
        notify: true,
      });
      return { anomaly: 'SENSOR_STALE_WARNING' };
    }

    return { anomaly: null };
  }
}
