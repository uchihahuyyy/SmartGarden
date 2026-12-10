import { GARDEN_LIMITS } from '../constants/mqttConfig.js';
import { defaultThresholdPolicy } from './ThresholdPolicy.js';

// Số mẫu dữ liệu gần nhất giữ trên RAM cho biểu đồ theo dõi trực tiếp (LiveTrendCard)
const MAX_HISTORY_POINTS = 16;

// Thêm một giá trị cảm biến mới vào cuối chuỗi và chỉ giữ tối đa MAX_HISTORY_POINTS mẫu gần nhất
function appendSeries(list = [], val) {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return list;
  }
  return [...list, val].slice(-MAX_HISTORY_POINTS);
}

/**
 * GardenState - Lớp mô hình (OOP Model) đóng gói toàn bộ trạng thái ứng dụng theo kiểu bất biến (Immutable):
 *   - Trạng thái kết nối Broker WSS & trạng thái ONLINE/OFFLINE của ESP32 (LWT).
 *   - Giá trị hiện tại + lịch sử 16 mẫu gần nhất của 5 cảm biến.
 *   - Trạng thái thực tế của 4 đối tượng điều khiển (Bơm, Đèn quang hợp, Mái che, Chế độ AUTO/MANUAL).
 *   - Các quy tắc an toàn và điều kiện khóa nút điều khiển (getter: isWaterCritical, canTogglePump...).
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

    // Bật/tắt chế độ mô phỏng trực tiếp ngay trên giao diện ứng dụng
    this.demoMode = initial.demoMode ?? false;

    // Sự kiện cảnh báo/đổi trạng thái mới nhất để hiển thị popup thông báo
    this.activeEvent = initial.activeEvent ?? null;

    // Dữ liệu đo mới nhất của 5 cảm biến (null nghĩa là chưa nhận được gói tin đầu tiên)
    this.telemetry = {
      temperature: initial.telemetry?.temperature ?? null,
      humidity: initial.telemetry?.humidity ?? null,
      soil: initial.telemetry?.soil ?? null,
      waterLevel: initial.telemetry?.waterLevel ?? null,
      light: initial.telemetry?.light ?? null,
    };

    // Lưu lịch sử 16 điểm đo gần nhất trên RAM phục vụ biểu đồ trực quan
    this.history = {
      temperature: initial.history?.temperature ?? [],
      humidity: initial.history?.humidity ?? [],
      soil: initial.history?.soil ?? [],
      waterLevel: initial.history?.waterLevel ?? [],
      light: initial.history?.light ?? [],
    };

    // Trạng thái thiết bị đồng bộ từ Broker (Single Source of Truth từ các topic .../state Retain)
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

  // Tạo bản sao lịch sử mới khi có thêm một hoặc nhiều chỉ số cảm biến vừa cập nhật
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

  // Cảnh báo cạn nước: true khi mực nước bồn <= 15% (kích hoạt khóa an toàn máy bơm)
  get isWaterCritical() {
    return (
      this.telemetry.waterLevel !== null &&
      this.telemetry.waterLevel <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    );
  }

  // Kiểm tra hệ thống có đang chạy ở chế độ Tự động (AUTO) hay không
  get isAutoMode() {
    return this.devices.mode === 'AUTO';
  }

  // Cho phép gửi lệnh điều khiển khi đã kết nối Broker WSS (hoặc đang ở chế độ Mô phỏng)
  // Lưu ý: chỉ khóa khi mất kết nối Broker, không khóa cứng theo LWT OFFLINE để thuận tiện kiểm thử trực tiếp
  get canControlDevice() {
    return this.isConnected || this.demoMode;
  }

  // Nút bật/tắt máy bơm chỉ mở khi: có kết nối + đang ở Thủ công + bồn nước KHÔNG cạn (> 15%)
  get canTogglePump() {
    return this.canControlDevice && !this.isAutoMode && !this.isWaterCritical;
  }

  // Nút bật/tắt đèn quang hợp chỉ mở khi: có kết nối + đang ở Thủ công
  get canToggleGrowlight() {
    return this.canControlDevice && !this.isAutoMode;
  }

  /**
   * Đánh giá nhanh tình trạng tổng quan khu vườn theo mức độ ưu tiên
   * (Cạn nước -> Nắng nóng -> Đang tưới -> Đất khô -> Đèn đang bật -> Không khí -> Ổn định)
   * để hiển thị trên dải tóm tắt ở đầu màn hình chính.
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

  // Trả về lý do cụ thể khi nút máy bơm bị khóa để hiển thị cho người dùng hiểu rõ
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

  // Trả về lý do cụ thể khi nút đèn quang hợp bị khóa
  getGrowlightDisabledReason() {
    if (!this.canControlDevice) {
      return 'Đã khóa: Ứng dụng đang mất kết nối MQTT Broker.';
    }
    if (this.isAutoMode) {
      return `Đang ở chế độ Tự động (tự bật < ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%, tự tắt ≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%).`;
    }
    return null;
  }

  // Tạo một instance GardenState mới chứa phần dữ liệu thay đổi để React phát hiện re-render chuẩn xác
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
