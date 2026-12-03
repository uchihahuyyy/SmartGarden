import { GARDEN_LIMITS } from '../constants/mqttConfig';

/**
 * ThresholdPolicy - Dong goi quy tac validation nguong do am dat
 * va tinh nguong tat Hysteresis cho may bom.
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
   * Kiem tra hop le chuoi nguong nhap tu nguoi dung (chi nhan so nguyen 0..100).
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
   * Tinh nguong tat may bom theo Hysteresis: min(threshold + 15, 100).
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
   * Mo ta ngan gon dai Hysteresis bat/tat bom.
   * @param {number} onThreshold
   * @returns {string}
   */
  describeBand(onThreshold) {
    const offThreshold = this.getOffThreshold(onThreshold);
    return `Bật khi < ${onThreshold}% · Tắt khi ≥ ${offThreshold}%`;
  }
}

export const defaultThresholdPolicy = new ThresholdPolicy();
