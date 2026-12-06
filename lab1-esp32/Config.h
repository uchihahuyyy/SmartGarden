#pragma once

#include <Arduino.h>
#include <DHT.h>

// =========================================================================
// Config.h — Tệp cấu hình tập trung duy nhất cho toàn bộ Firmware ESP32
// Vai trò:
//   1) Khai báo chân GPIO của đúng 9 linh kiện trên mạch Wokwi
//   2) Thông số WiFi, EMQX Cloud Serverless (MQTTS cổng 8883) và Root CA
//   3) Danh sách chuẩn hóa 14 Topic MQTT (smartgarden/#)
//   4) Các ngưỡng tự động hóa (Hysteresis), khóa bơm <= 15% và chu kỳ millis()
// =========================================================================

namespace GardenConfig {
  // ---------------- 1. CHÂN GPIO (ĐÚNG 9 LINH KIỆN WOKWI) ----------------
  static constexpr uint8_t DHT_PIN       = 26; // Cảm biến DHT22 (nhiệt độ + độ ẩm KK)
  static constexpr uint8_t DHT_TYPE      = DHT22;
  static constexpr uint8_t TRIG_PIN      = 5;  // Siêu âm HC-SR04: chân phát xung TRIG
  static constexpr uint8_t ECHO_PIN      = 18; // Siêu âm HC-SR04: chân nhận xung phản hồi ECHO
  static constexpr uint8_t SOIL_POT_PIN  = 34; // Chiết áp giả lập độ ẩm đất (ADC1 — không xung đột WiFi)
  static constexpr uint8_t LIGHT_LDR_PIN = 35; // Cảm biến ánh sáng LDR chân AO (ADC1 — không xung đột WiFi)
  static constexpr uint8_t RELAY_PIN     = 12; // Module Relay đóng/ngắt máy bơm tưới cây
  static constexpr uint8_t SERVO_PIN     = 13; // Động cơ Servo đóng/mở mái che nắng (0° / 90°)
  static constexpr uint8_t LED_PIN       = 2;  // LED vàng giả lập đèn quang hợp (Grow Light)

  static constexpr uint8_t I2C_SDA_PIN   = 21; // Giao tiếp I2C OLED SSD1306: chân dữ liệu SDA
  static constexpr uint8_t I2C_SCL_PIN   = 22; // Giao tiếp I2C OLED SSD1306: chân xung nhịp SCL
  static constexpr uint8_t OLED_ADDR     = 0x3C; // Địa chỉ I2C chuẩn của màn hình OLED 128x64
  static constexpr uint8_t SCREEN_WIDTH  = 128;
  static constexpr uint8_t SCREEN_HEIGHT = 64;

  // ---------------- 2. WIFI & EMQX CLOUD SERVERLESS ----------------------
  static const char* const WIFI_SSID     = "Wokwi-GUEST"; // WiFi ảo mặc định của trình mô phỏng Wokwi
  static const char* const WIFI_PASSWORD = "";

  static const char* const MQTT_HOST     = "w1e6b610.ala.asia-southeast1.emqxsl.com";
  static constexpr uint16_t MQTT_PORT    = 8883; // Cổng MQTTS mã hóa TLS bắt buộc (không dùng 1883)
  static const char* const MQTT_USER     = "esp32"; // Tài khoản riêng của thiết bị (Whitelist ACL)
  static const char* const MQTT_PASSWORD = "esp32";

  // ---------------- 3. HỢP ĐỒNG 14 TOPIC MQTT (smartgarden/#) ------------
  // Nhóm 1 — 5 Topic cảm biến (ESP32 gửi định kỳ mỗi 2 giây ở QoS 0, không Retain)
  static const char* const TOPIC_TEMP        = "smartgarden/temperature";
  static const char* const TOPIC_HUM         = "smartgarden/humidity";
  static const char* const TOPIC_SOIL        = "smartgarden/soil";
  static const char* const TOPIC_WATER_LEVEL = "smartgarden/water_level";
  static const char* const TOPIC_LIGHT       = "smartgarden/light";

  // Nhóm 2 — 5 Topic trạng thái & hiện diện (ESP32 gửi cờ Retain = true để App đồng bộ tức thì)
  static const char* const TOPIC_PUMP_STATE  = "smartgarden/pump/state";
  static const char* const TOPIC_LIGHT_STATE = "smartgarden/growlight/state";
  static const char* const TOPIC_ROOF_STATE  = "smartgarden/roof/state";
  static const char* const TOPIC_MODE_STATE  = "smartgarden/mode/state";
  static const char* const TOPIC_STATUS      = "smartgarden/status"; // Dùng cho LWT (ONLINE / OFFLINE)

  // Nhóm 3 — 4 Topic lệnh điều khiển từ App (ESP32 đăng ký Subscribe ở QoS 1)
  static const char* const TOPIC_PUMP_SET       = "smartgarden/pump/set";
  static const char* const TOPIC_LIGHT_SET      = "smartgarden/growlight/set";
  static const char* const TOPIC_MODE_SET       = "smartgarden/mode/set";
  static const char* const TOPIC_THRESHOLD_SOIL = "smartgarden/threshold/soil";

  // ---------------- 4. NGƯỠNG TỰ ĐỘNG & VÙNG TRỄ HYSTERESIS --------------
  static constexpr int DEFAULT_SOIL_THRESHOLD = 30;  // Bật bơm khi độ ẩm đất < 30%
  static constexpr int SOIL_HYSTERESIS_BAND   = 15;  // Vùng trễ +15%: tắt bơm khi đất >= min(ngưỡng + 15, 100)
  static constexpr int MIN_WATER_LEVEL        = 15;  // Khóa an toàn cứng: nước <= 15% lập tức ngắt bơm

  static constexpr float ROOF_CLOSE_TEMP_C    = 32.0f; // Nhiệt độ >= 32°C -> đóng mái che (90°)
  static constexpr float ROOF_OPEN_TEMP_C     = 30.0f; // Nhiệt độ <= 30°C -> mở mái che (0°) (vùng trễ 2°C)

  static constexpr int LIGHT_ON_THRESHOLD     = 30;  // Ánh sáng < 30% -> tự bật đèn quang hợp (AUTO)
  static constexpr int LIGHT_OFF_THRESHOLD    = 45;  // Ánh sáng >= 45% -> tự tắt đèn (vùng trễ 15%)

  // ---------------- 5. CHU KỲ CHẠY KHÔNG CHẶN (NON-BLOCKING) -------------
  static constexpr unsigned long WIFI_RETRY_MS    = 10000; // Thử nối lại WiFi mỗi 10 giây
  static constexpr unsigned long MQTT_RETRY_MS    = 5000;  // Thử nối lại MQTT mỗi 5 giây
  static constexpr unsigned long SENSOR_READ_MS   = 1000;  // Đọc cảm biến & chạy tự động hóa mỗi 1 giây
  static constexpr unsigned long TELEMETRY_PUB_MS = 2000;  // Gửi 5 thông số cảm biến lên Broker mỗi 2 giây
  static constexpr unsigned long OLED_UPDATE_MS   = 500;   // Cập nhật màn hình OLED tại chỗ mỗi 0.5 giây
  static constexpr uint16_t MQTT_KEEPALIVE_SEC    = 120;   // KeepAlive 120s tránh ngắt kết nối giả khi Wokwi chậm
  static constexpr uint16_t MQTT_SOCKET_TO_SEC    = 15;
  static constexpr uint16_t MQTT_BUFFER_SIZE      = 512;   // Tăng bộ đệm gói tin lên 512 byte (mặc định 256)
  static constexpr unsigned long TLS_HANDSHAKE_TO_SEC = 30; // Thời gian chờ bắt tay TLS tối đa 30 giây

  // ---------------- 6. CHỨNG CHỈ GỐC ROOT CA (DIGICERT GLOBAL ROOT G2) ---
  // Dùng bởi WiFiClientSecure để xác thực chứng chỉ SSL của EMQX Cloud Serverless (không bỏ qua kiểm tra)
  static const char ROOT_CA[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
MIIDjjCCAnagAwIBAgIQAzrx5qcRqaC7KGSxHQn65TANBgkqhkiG9w0BAQsFADBh
MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3
d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH
MjAeFw0xMzA4MDExMjAwMDBaFw0zODAxMTUxMjAwMDBaMGExCzAJBgNVBAYTAlVT
MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j
b20xIDAeBgNVBAMTF0RpZ2lDZXJ0IEdsb2JhbCBSb290IEcyMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuzfNNNx7a8myaJCtSnX/RrohCgiN9RlUyfuI
2/Ou8jqJkTx65qsGGmvPrC3oXgkkRLpimn7Wo6h+4FR1IAWsULecYxpsMNzaHxmx
1x7e/dfgy5SDN67sH0NO3Xss0r0upS/kqbitOtSZpLYl6ZtrAGCSYP9PIUkY92eQ
q2EGnI/yuum06ZIya7XzV+hdG82MHauVBJVJ8zUtluNJbd134/tJS7SsVQepj5Wz
tCO7TG1F8PapspUwtP1MVYwnSlcUfIKdzXOS0xZKBgyMUNGPHgm+F6HmIcr9g+UQ
vIOlCsRnKPZzFBQ9RnbDhxSJITRNrw9FDKZJobq7nMWxM4MphQIDAQABo0IwQDAP
BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQUTiJUIBiV
5uNu5g/6+rkS7QYXjzkwDQYJKoZIhvcNAQELBQADggEBAGBnKJRvDkhj6zHd6mcY
1Yl9PMWLSn/pvtsrF9+wX3N3KjITOYFnQoQj8kVnNeyIv/iPsGEMNKSuIEyExtv4
NeF22d+mQrvHRAiGfzZ0JFrabA0UWTW98kndth/Jsw1HKj2ZL7tcu7XUIOGZX1NG
Fdtom/DzMNU+MeKNhJ7jitralj41E6Vf8PlwUHBHQRFXGU7Aj64GxJUTFy8bJZ91
8rGOmaFvE7FBcf6IKshPECBV1/MUReXgRPTqh5Uykw7+U0b6LJ3/iyK5S9kJRaTe
pLiaWN0bfVKfjllDiIGknibVb63dDcY3fe0Dkhvld1927jyNxF1WW6LZZm6zNTfl
MrY=
-----END CERTIFICATE-----
)EOF";
}
