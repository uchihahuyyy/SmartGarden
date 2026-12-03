import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { defaultThresholdPolicy } from './ThresholdPolicy';

/**
 * GardenState - Lop OOP dong goi toan bo trang thai cam bien, thiet bi,
 * trang thai ESP32 (LWT) va cac quy tac nghiep vu an toan.
 */
export class GardenState {
  constructor(initial = {}) {
    this.connectionStatus = initial.connectionStatus ?? 'disconnected'; // 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
    this.isConnected = initial.isConnected ?? false;
    this.autoReconnect = initial.autoReconnect ?? true;
    this.reconnectAttempts = initial.reconnectAttempts ?? 0;
    this.lastError = initial.lastError ?? null;
    this.clientId = initial.clientId ?? '';
    this.lastUpdatedAt = initial.lastUpdatedAt ?? null;

    // Trang thai ket noi cua ESP32 tu topic LWT smartgarden/status ('ONLINE' | 'OFFLINE' | 'UNKNOWN')
    this.deviceStatus = initial.deviceStatus ?? 'UNKNOWN';

    this.telemetry = {
      temperature: initial.telemetry?.temperature ?? null,
      humidity: initial.telemetry?.humidity ?? null,
      soil: initial.telemetry?.soil ?? null,
      waterLevel: initial.telemetry?.waterLevel ?? null,
      light: initial.telemetry?.light ?? null,
    };

    this.devices = {
      pump: initial.devices?.pump ?? 'OFF',
      growLight: initial.devices?.growLight ?? 'OFF',
      roof: initial.devices?.roof ?? 'OPEN',
      mode: initial.devices?.mode ?? 'AUTO',
    };

    this.soilThreshold =
      initial.soilThreshold ?? GARDEN_LIMITS.DEFAULT_SOIL_THRESHOLD;
    this.logs = initial.logs ?? [];
  }

  get isDeviceOnline() {
    return this.deviceStatus === 'ONLINE';
  }

  get isWaterCritical() {
    return (
      this.telemetry.waterLevel !== null &&
      this.telemetry.waterLevel <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    );
  }

  get isAutoMode() {
    return this.devices.mode === 'AUTO';
  }

  get canControlDevice() {
    // Chi khoa dieu khien khi chinh App mat ket noi Broker WSS
    return this.isConnected;
  }

  get canTogglePump() {
    return this.canControlDevice && !this.isAutoMode && !this.isWaterCritical;
  }

  get canToggleGrowlight() {
    return this.canControlDevice && !this.isAutoMode;
  }

  getPumpDisabledReason() {
    if (!this.isConnected) {
      return 'Đã khóa: Ứng dụng đang mất kết nối Broker.';
    }
    if (this.isWaterCritical) {
      return `Khóa an toàn: Mực nước (${this.telemetry.waterLevel}%) ≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%.`;
    }
    if (this.isAutoMode) {
      const offThreshold = defaultThresholdPolicy.getOffThreshold(
        this.soilThreshold
      );
      return `Đang chạy AUTO (Hysteresis: bật < ${this.soilThreshold}%, tắt ≥ ${offThreshold}%).`;
    }
    return null;
  }

  getGrowlightDisabledReason() {
    if (!this.isConnected) {
      return 'Đã khóa: Ứng dụng đang mất kết nối Broker.';
    }
    if (this.isAutoMode) {
      return `Đang chạy AUTO (tự bật < ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%, tự tắt ≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%).`;
    }
    return null;
  }

  cloneWith(partial = {}) {
    return new GardenState({
      ...this,
      ...partial,
      telemetry: partial.telemetry ?? this.telemetry,
      devices: partial.devices ?? this.devices,
      logs: partial.logs ?? this.logs,
    });
  }
}
