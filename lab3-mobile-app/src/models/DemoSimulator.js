import { GARDEN_LIMITS } from '../constants/mqttConfig.js';
import { defaultThresholdPolicy } from './ThresholdPolicy.js';

// 5 kịch bản thời tiết/môi trường cài sẵn để trình diễn nhanh các cơ chế tự động và bảo vệ
export const DEMO_SCENARIOS = [
  {
    id: 'ideal',
    label: 'Lý tưởng',
    icon: 'leaf-outline',
    values: { temperature: 27.0, humidity: 65.0, soil: 55, waterLevel: 80, light: 75 },
  },
  {
    id: 'hot',
    label: 'Nắng gắt 35°C',
    icon: 'flame-outline',
    values: { temperature: 35.0, humidity: 48.0, soil: 42, waterLevel: 70, light: 95 },
  },
  {
    id: 'dry',
    label: 'Đất khô 20%',
    icon: 'water-outline',
    values: { temperature: 29.0, humidity: 55.0, soil: 20, waterLevel: 65, light: 65 },
  },
  {
    id: 'low_water',
    label: 'Cạn nước 10%',
    icon: 'alert-circle-outline',
    values: { temperature: 28.5, humidity: 60.0, soil: 22, waterLevel: 10, light: 60 },
  },
  {
    id: 'dark',
    label: 'Trời tối 15%',
    icon: 'moon-outline',
    values: { temperature: 24.0, humidity: 78.0, soil: 50, waterLevel: 75, light: 15 },
  },
];

/**
 * DemoSimulator - Lớp mô phỏng (OOP Model) chạy cục bộ các quy tắc tự động và khóa an toàn
 * ngay trên ứng dụng khi bật chế độ Mô phỏng (giúp thuyết trình nhanh mà không cần kéo tay Wokwi).
 * Toàn bộ điều kiện ngưỡng khớp 100% với firmware ESP32 (SmartGardenController.h & ActuatorManager.h).
 */
export class DemoSimulator {
  constructor(policy = defaultThresholdPolicy) {
    this.policy = policy;
  }

  /**
   * Tính toán trạng thái mới của Bơm, Đèn quang hợp và Mái che dựa trên thông số cảm biến hiện tại.
   */
  evaluate({ telemetry, devices, soilThreshold }) {
    const nextDevices = { ...devices };
    const water = telemetry.waterLevel ?? 100;
    const temp = telemetry.temperature;
    const soil = telemetry.soil ?? 50;
    const light = telemetry.light ?? 60;

    // 1. Khóa bảo vệ máy bơm (ưu tiên cao nhất ở cả chế độ Tự động & Thủ công)
    if (water <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT) {
      nextDevices.pump = 'OFF';
    }

    // 2. Mái che nắng tự động theo nhiệt độ: đóng >= 32°C, mở <= 30°C (luôn hoạt động)
    if (temp !== null && temp !== undefined) {
      if (temp >= GARDEN_LIMITS.ROOF_CLOSE_TEMP_C) {
        nextDevices.roof = 'CLOSED';
      } else if (temp <= GARDEN_LIMITS.ROOF_OPEN_TEMP_C) {
        nextDevices.roof = 'OPEN';
      }
    }

    // 3. Tự động điều khiển Máy bơm & Đèn quang hợp khi đang ở chế độ AUTO
    if (nextDevices.mode === 'AUTO') {
      const pumpOff = this.policy.getOffThreshold(soilThreshold);
      if (water <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT) {
        nextDevices.pump = 'OFF';
      } else if (soil < soilThreshold) {
        nextDevices.pump = 'ON';
      } else if (soil >= pumpOff) {
        nextDevices.pump = 'OFF';
      }

      if (light < GARDEN_LIMITS.LIGHT_ON_THRESHOLD) {
        nextDevices.growLight = 'ON';
      } else if (light >= GARDEN_LIMITS.LIGHT_OFF_THRESHOLD) {
        nextDevices.growLight = 'OFF';
      }
    }

    return nextDevices;
  }
}

export const defaultDemoSimulator = new DemoSimulator();
