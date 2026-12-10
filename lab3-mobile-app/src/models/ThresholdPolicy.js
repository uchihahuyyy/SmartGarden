import { GARDEN_LIMITS } from '../constants/mqttConfig.js';

/**
 * ThresholdPolicy - Lớp nghiệp vụ (OOP Model) đóng gói quy tắc:
 *   1. Kiểm tra hợp lệ (Validation) ngưỡng độ ẩm đất nhập từ người dùng trước khi publish MQTT.
 *   2. Tính ngưỡng tắt máy bơm theo khoảng đệm trễ (Hysteresis): min(ngưỡng + 15, 100)
 *      giúp chống hiện tượng relay đóng/ngắt liên tục quanh điểm ngưỡng.
 */
export class ThresholdPolicy {
  constructor({
    min = GARDEN_LIMITS.MIN_SOIL_THRESHOLD,
    max = GARDEN_LIMITS.MAX_SOIL_THRESHOLD,
    hysteresisBand = GARDEN_LIMITS.SOIL_HYSTERESIS_BAND,
    defaultThreshold = GARDEN_LIMITS.DEFAULT_SOIL_THRESHOLD,
  } = {}) {
    this.min = min;
    this.max = max;
    this.hysteresisBand = hysteresisBand;
    this.defaultThreshold = defaultThreshold;
  }

  /**
   * Kiểm tra hợp lệ chuỗi ngưỡng người dùng nhập (chỉ nhận số nguyên từ 0 đến 100).
   * Chặn hoàn toàn: chuỗi rỗng, ký tự chữ, số âm, số thập phân và giá trị ngoài miền 0..100.
   * @param {string|number} rawInput
   * @returns {{ valid: boolean, value?: number, error?: string }}
   */
  validate(rawInput) {
    if (rawInput === null || rawInput === undefined) {
      return {
        valid: false,
        error: 'Vui lòng nhập ngưỡng độ ẩm đất (không được để trống).',
      };
    }

    const trimmed = String(rawInput).trim();
    if (trimmed.length === 0) {
      return {
        valid: false,
        error: 'Vui lòng nhập ngưỡng độ ẩm đất (không được để trống).',
      };
    }

    // Biểu thức chính quy chỉ cho phép toàn bộ ký tự là chữ số 0-9 (loại chữ, dấu '-', dấu '.')
    if (!/^\d+$/.test(trimmed)) {
      return {
        valid: false,
        error: 'Chỉ chấp nhận số nguyên dương từ 0 đến 100 (không chứa chữ, dấu âm hoặc số thập phân).',
      };
    }

    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < this.min || value > this.max) {
      return {
        valid: false,
        error: `Ngưỡng độ ẩm đất phải nằm trong khoảng ${this.min}–${this.max}%.`,
      };
    }

    return { valid: true, value };
  }

  /**
   * Tính ngưỡng tắt máy bơm theo vùng đệm +15%: min(onThreshold + 15, 100).
   * Ví dụ: nhập ngưỡng bật 30% -> máy bơm tự bật khi < 30% và chỉ tắt khi >= 45%.
   * @param {number} onThreshold
   * @returns {number}
   */
  getOffThreshold(onThreshold) {
    const num = Number(onThreshold);
    if (!Number.isFinite(num)) {
      return Math.min(this.defaultThreshold + this.hysteresisBand, this.max);
    }
    const clamped = Math.max(this.min, Math.min(Math.trunc(num), this.max));
    return Math.min(clamped + this.hysteresisBand, this.max);
  }

  /**
   * Tạo câu mô tả ngắn gọn khoảng bật/tắt máy bơm để hiển thị trên màn hình Cài đặt.
   * @param {number} onThreshold
   * @returns {string}
   */
  describeBand(onThreshold) {
    const offThreshold = this.getOffThreshold(onThreshold);
    return `Bật khi < ${onThreshold}% · Tắt khi ≥ ${offThreshold}%`;
  }
}

export const defaultThresholdPolicy = new ThresholdPolicy();
