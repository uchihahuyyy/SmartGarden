/**
 * mqttConfig.js - Nơi tập trung toàn bộ cấu hình kết nối MQTT Broker (EMQX Cloud Serverless)
 * và hợp đồng 14 Topic chuẩn `smartgarden/#` dùng chung cho ứng dụng React Native.
 *
 * Lưu ý kiến trúc:
 *   - Ứng dụng kết nối trực tiếp EMQX Cloud qua WebSocket bảo mật WSS (:8084/mqtt),
 *     không cần Backend trung gian.
 *   - Tài khoản `mobile_app` bị giới hạn quyền bởi Whitelist ACL trên Broker:
 *     chỉ được Subscribe 10 topic cảm biến/trạng thái và Publish 4 topic lệnh điều khiển.
 */

export const MQTT_BROKER_CONFIG = {
  host: 'w1e6b610.ala.asia-southeast1.emqxsl.com',
  port: 8084,               // Cổng WSS (MQTT over Secure WebSocket) cho trình duyệt / React Native
  path: '/mqtt',            // Đường dẫn endpoint mặc định của EMQX Cloud
  useSSL: true,             // Bắt buộc mã hóa TLS/SSL
  username: 'mobile_app',   // Tài khoản riêng cho App (tách biệt với tài khoản `esp32`)
  password: 'mobile_app',
  keepAliveInterval: 60,    // Ping định kỳ 60 giây để phát hiện rớt mạng im lặng và tự động kết nối lại
  connectTimeoutSec: 10,    // Thời gian tối đa chờ bắt tay kết nối (10 giây)
  reconnectDelayMs: 5000,   // Tự động thử kết nối lại mỗi 5 giây khi mất mạng
};

// Nhóm 1: 5 Topic dữ liệu cảm biến ESP32 gửi lên (App Subscribe với QoS 0 để tối ưu tốc độ)
export const TELEMETRY_TOPICS = {
  TEMPERATURE: 'smartgarden/temperature',
  HUMIDITY: 'smartgarden/humidity',
  SOIL: 'smartgarden/soil',
  WATER_LEVEL: 'smartgarden/water_level',
  LIGHT: 'smartgarden/light',
};

// Nhóm 2: 4 Topic trạng thái thiết bị (Retain) + 1 Topic LWT ONLINE/OFFLINE (App Subscribe QoS 1)
// Nhờ cờ Retain trên Broker, vừa mở app lên là đồng bộ ngay trạng thái thật của thiết bị.
export const STATE_TOPICS = {
  PUMP_STATE: 'smartgarden/pump/state',
  GROWLIGHT_STATE: 'smartgarden/growlight/state',
  ROOF_STATE: 'smartgarden/roof/state',
  MODE_STATE: 'smartgarden/mode/state',
  DEVICE_STATUS: 'smartgarden/status',
};

// Nhóm 3: 4 Topic lệnh điều khiển & cài đặt ngưỡng từ App gửi xuống ESP32 (Publish QoS 1)
// Dùng QoS 1 (At Least Once) để bảo đảm lệnh quan trọng không bị rơi mất trên đường truyền.
export const PUBLISH_TOPICS = {
  PUMP_SET: 'smartgarden/pump/set',
  GROWLIGHT_SET: 'smartgarden/growlight/set',
  MODE_SET: 'smartgarden/mode/set',
  THRESHOLD_SOIL: 'smartgarden/threshold/soil',
};

// Các ngưỡng an toàn và khoảng đệm chống bật/tắt liên tục (đồng bộ 100% với firmware ESP32 Config.h)
export const GARDEN_LIMITS = {
  DEFAULT_SOIL_THRESHOLD: 30,     // Ngưỡng bật bơm mặc định: độ ẩm đất < 30%
  MIN_SOIL_THRESHOLD: 0,          // Giới hạn nhập tối thiểu (0%)
  MAX_SOIL_THRESHOLD: 100,        // Giới hạn nhập tối đa (100%)
  SOIL_HYSTERESIS_BAND: 15,       // Khoảng đệm +15%: tắt bơm khi độ ẩm >= min(ngưỡng + 15, 100)
  WATER_SAFETY_LOCK_PERCENT: 15,  // Khóa an toàn máy bơm khi mực nước bồn <= 15%
  ROOF_CLOSE_TEMP_C: 32,          // Đóng mái che nắng (90°) khi nhiệt độ >= 32°C
  ROOF_OPEN_TEMP_C: 30,           // Mở mái che nắng (0°) khi nhiệt độ <= 30°C
  LIGHT_ON_THRESHOLD: 30,         // Bật đèn quang hợp tự động khi ánh sáng < 30%
  LIGHT_OFF_THRESHOLD: 45,        // Tắt đèn quang hợp tự động khi ánh sáng >= 45%
};
