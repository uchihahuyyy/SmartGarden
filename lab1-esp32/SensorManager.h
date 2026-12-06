#pragma once

#include <Arduino.h>
#include <DHT.h>
#include "Config.h"

// =========================================================================
// SensorManager.h — Lớp OOP đọc và chuẩn hóa dữ liệu từ 4 cảm biến (5 thông số)
// Vai trò:
//   - DHT22 (GPIO 26): đọc nhiệt độ (°C) & độ ẩm không khí (%), lọc lỗi NaN
//   - Chiết áp (GPIO 34, ADC1): quy đổi 0..4095 thành độ ẩm đất 0..100%
//   - Quang trở LDR (GPIO 35, ADC1): đảo chiều 4095..0 thành ánh sáng 0..100%
//   - Siêu âm HC-SR04 (GPIO 5/18): đo khoảng cách có timeout 30ms -> mực nước 0..100%
// =========================================================================

struct SensorData {
  float temperature = NAN; // Nhiệt độ không khí (°C)
  float humidity    = NAN; // Độ ẩm không khí (%)
  int soil          = 0;   // Độ ẩm đất (0–100%)
  int waterLevel    = 100; // Mực nước bồn (0–100%)
  int light         = 0;   // Cường độ ánh sáng (0–100%)
};

class SensorManager {
public:
  SensorManager()
    : _dht(GardenConfig::DHT_PIN, GardenConfig::DHT_TYPE),
      _lastReadMs(0) {}

  void begin() {
    pinMode(GardenConfig::TRIG_PIN, OUTPUT);
    pinMode(GardenConfig::ECHO_PIN, INPUT);
    analogReadResolution(12);
    _dht.begin();
  }

  // Đọc định kỳ không chặn (non-blocking) theo chu kỳ 1 giây bằng millis()
  // Trả về true khi vừa lấy được bộ mẫu mới để Controller chạy logic tự động hóa
  bool update() {
    unsigned long now = millis();
    if (_lastReadMs != 0 && (now - _lastReadMs < GardenConfig::SENSOR_READ_MS)) {
      return false;
    }
    _lastReadMs = now;

    // Lọc lỗi isnan(): nếu DHT22 trả về NaN thì giữ nguyên giá trị hợp lệ gần nhất
    float temp = _dht.readTemperature();
    float hum  = _dht.readHumidity();
    if (!isnan(temp)) _data.temperature = temp;
    if (!isnan(hum))  _data.humidity    = hum;

    _data.soil       = _readSoilPercent();
    _data.waterLevel = _readWaterLevelPercent();
    _data.light      = _readLightPercent();
    return true;
  }

  const SensorData& getData() const {
    return _data;
  }

private:
  DHT _dht;
  SensorData _data;
  unsigned long _lastReadMs;

  // Đọc chiết áp độ ẩm đất qua bộ chuyển đổi ADC 12-bit (0..4095 -> 0..100%)
  int _readSoilPercent() const {
    int raw = analogRead(GardenConfig::SOIL_POT_PIN);
    return constrain(map(raw, 0, 4095, 0, 100), 0, 100);
  }

  // Module LDR trên Wokwi dùng mạch chia áp: trời càng sáng -> điện trở giảm -> điện áp AO giảm
  // Vì vậy phải đảo chiều thang ADC: tối (~4095) -> 0%, sáng mạnh (~0) -> 100%
  int _readLightPercent() const {
    int raw = analogRead(GardenConfig::LIGHT_LDR_PIN);
    return constrain(map(raw, 4095, 0, 0, 100), 0, 100);
  }

  // Đo mực nước bằng cảm biến siêu âm HC-SR04 (có giới hạn timeout 30ms tránh treo vòng lặp)
  int _readWaterLevelPercent() const {
    digitalWrite(GardenConfig::TRIG_PIN, LOW);
    delayMicroseconds(2);
    digitalWrite(GardenConfig::TRIG_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(GardenConfig::TRIG_PIN, LOW);

    unsigned long duration = pulseIn(GardenConfig::ECHO_PIN, HIGH, 30000UL);
    if (duration == 0) {
      return _data.waterLevel; // Giữ giá trị gần nhất nếu quá thời gian chờ xung ECHO
    }

    // Khoảng cách (cm) = thời gian bay (µs) * tốc độ âm thanh (0.0343 cm/µs) / 2 (đi & về)
    float distanceCm = duration * 0.0343f / 2.0f;
    // Quy đổi mực nước: khoảng cách <= 10cm là đầy 100%, >= 100cm là cạn 0%
    int percent = map(static_cast<int>(distanceCm), 100, 10, 0, 100);
    return constrain(percent, 0, 100);
  }
};
