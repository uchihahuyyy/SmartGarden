import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { defaultThresholdPolicy } from './ThresholdPolicy';

const MAX_HISTORY_POINTS = 16;

function appendSeries(list = [], val) {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return list;
  }
  return [...list, val].slice(-MAX_HISTORY_POINTS);
}

/**
 * GardenState - Lop OOP dong goi trang thai cam bien, lich su do gan nhat,
 * thiet bi, che do mo phong, popup su kien va cac quy tac an toan.
 */
export class GardenState {
  constructor(initial = {}) {
    this.connectionStatus = initial.connectionStatus ?? 'disconnected';
    this.isConnected = initial.isConnected ?? false;
    this.autoReconnect = initial.autoReconnect ?? true;
    this.reconnectAttempts = initial.reconnectAttempts ?? 0;
    this.lastError = initial.lastError ?? null;
    this.clientId = initial.clientId ?? '';
    this.lastUpdatedAt = initial.lastUpdatedAt ?? null;
    this.deviceStatus = initial.deviceStatus ?? 'UNKNOWN';

    // Che do mo phong truc tiep tren App
    this.demoMode = initial.demoMode ?? false;

    // Popup thong bao moi nhat khi thiet bi kich hoat / canh bao an toan
    this.activeEvent = initial.activeEvent ?? null;

    this.telemetry = {
      temperature: initial.telemetry?.temperature ?? null,
      humidity: initial.telemetry?.humidity ?? null,
      soil: initial.telemetry?.soil ?? null,
      waterLevel: initial.telemetry?.waterLevel ?? null,
      light: initial.telemetry?.light ?? null,
    };

    // Luu lich su 16 diem do gan nhat tren RAM phuc vu bieu do truc quan
    this.history = {
      temperature: initial.history?.temperature ?? [],
      humidity: initial.history?.humidity ?? [],
      soil: initial.history?.soil ?? [],
      waterLevel: initial.history?.waterLevel ?? [],
      light: initial.history?.light ?? [],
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

  static pushHistory(currentHistory, patch = {}) {
    return {
      temperature:
        patch.temperature !== undefined
          ? appendSeries(currentHistory.temperature, patch.temperature)
          : currentHistory.temperature,
      humidity:
        patch.humidity !== undefined
          ? appendSeries(currentHistory.humidity, patch.humidity)
          : currentHistory.humidity,
      soil:
        patch.soil !== undefined
          ? appendSeries(currentHistory.soil, patch.soil)
          : currentHistory.soil,
      waterLevel:
        patch.waterLevel !== undefined
          ? appendSeries(currentHistory.waterLevel, patch.waterLevel)
          : currentHistory.waterLevel,
      light:
        patch.light !== undefined
          ? appendSeries(currentHistory.light, patch.light)
          : currentHistory.light,
    };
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
    return this.isConnected || this.demoMode;
  }

  get canTogglePump() {
    return this.canControlDevice && !this.isAutoMode && !this.isWaterCritical;
  }

  get canToggleGrowlight() {
    return this.canControlDevice && !this.isAutoMode;
  }

  /**
   * Danh gia ngan gon tinh trang tong quan cua khu vuon de hien tren the Hero.
   */
  getGardenSummary() {
    const { temperature, humidity, soil, waterLevel, light } = this.telemetry;
    const hasAnyData =
      temperature !== null ||
      humidity !== null ||
      soil !== null ||
      waterLevel !== null ||
      light !== null;

    if (!hasAnyData) {
      return {
        tone: 'neutral',
        icon: 'radio-outline',
        text: 'Đang chờ dữ liệu cảm biến từ ESP32...',
      };
    }

    if (this.isWaterCritical) {
      return {
        tone: 'danger',
        icon: 'warning-outline',
        text: `Bồn nước cạn (${waterLevel}%) — Đã khóa an toàn máy bơm`,
      };
    }

    if (
      temperature !== null &&
      temperature >= GARDEN_LIMITS.ROOF_CLOSE_TEMP_C
    ) {
      return {
        tone: 'warning',
        icon: 'sunny-outline',
        text: `Trời nắng nóng ${temperature.toFixed(1)}°C — Mái che đang đóng bảo vệ cây`,
      };
    }

    if (this.devices.pump === 'ON') {
      return {
        tone: 'info',
        icon: 'water-outline',
        text:
          soil !== null
            ? `Độ ẩm đất ${soil}% — Máy bơm đang tưới nước cho vườn`
            : 'Máy bơm đang hoạt động tưới cây',
      };
    }

    if (soil !== null && soil < this.soilThreshold && !this.isAutoMode) {
      return {
        tone: 'warning',
        icon: 'leaf-outline',
        text: `Đất đang khô (${soil}%) — Có thể bật bơm ở chế độ Thủ công`,
      };
    }

    if (this.devices.growLight === 'ON') {
      return {
        tone: 'info',
        icon: 'bulb-outline',
        text:
          light !== null
            ? `Ánh sáng yếu (${light}%) — Đèn quang hợp đang hỗ trợ cây`
            : 'Đèn quang hợp đang bật hỗ trợ cây',
      };
    }

    if (humidity !== null && humidity < 40) {
      return {
        tone: 'warning',
        icon: 'alert-circle-outline',
        text: `Không khí khô (${humidity.toFixed(0)}%) — Nên chú ý độ ẩm đất`,
      };
    }

    if (humidity !== null && humidity > 85) {
      return {
        tone: 'warning',
        icon: 'rainy-outline',
        text: `Độ ẩm không khí cao (${humidity.toFixed(0)}%) — Cần giữ vườn thông thoáng`,
      };
    }

    return {
      tone: 'healthy',
      icon: 'checkmark-circle-outline',
      text: 'Môi trường khu vườn đang ổn định và lý tưởng',
    };
  }

  getPumpDisabledReason() {
    if (!this.canControlDevice) {
      return 'Đã khóa: Ứng dụng đang mất kết nối MQTT Broker.';
    }
    if (this.isWaterCritical) {
      return `Khóa an toàn: Mực nước (${this.telemetry.waterLevel}%) ≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%.`;
    }
    if (this.isAutoMode) {
      const offThreshold = defaultThresholdPolicy.getOffThreshold(
        this.soilThreshold
      );
      return `Đang ở chế độ Tự động (tự bật < ${this.soilThreshold}%, tự tắt ≥ ${offThreshold}%).`;
    }
    return null;
  }

  getGrowlightDisabledReason() {
    if (!this.canControlDevice) {
      return 'Đã khóa: Ứng dụng đang mất kết nối MQTT Broker.';
    }
    if (this.isAutoMode) {
      return `Đang ở chế độ Tự động (tự bật < ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%, tự tắt ≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%).`;
    }
    return null;
  }

  cloneWith(partial = {}) {
    return new GardenState({
      ...this,
      ...partial,
      telemetry: partial.telemetry ?? this.telemetry,
      history: partial.history ?? this.history,
      devices: partial.devices ?? this.devices,
      logs: partial.logs ?? this.logs,
    });
  }
}
