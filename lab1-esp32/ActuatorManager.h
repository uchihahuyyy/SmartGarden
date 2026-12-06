#pragma once

#include <Arduino.h>
#include <ESP32Servo.h>
#include "Config.h"

// =========================================================================
// ActuatorManager.h — Lớp OOP điều khiển 3 cơ cấu chấp hành & Khóa an toàn bơm
// Vai trò:
//   - Relay (GPIO 12): điều khiển máy bơm nước tưới cây
//   - LED vàng (GPIO 2): điều khiển đèn quang hợp
//   - Servo (GPIO 13): đóng (90°) / mở (0°) mái che nắng
// Điểm bảo vệ cốt lõi (trả lời vấn đáp):
//   Khóa an toàn mực nước <= 15% được đóng gói KÍN bên trong setPump() và
//   enforcePumpSafety() nên ở CẢ chế độ AUTO lẫn MANUAL đều không thể bật bơm khi cạn.
// =========================================================================

class ActuatorManager {
public:
  ActuatorManager()
    : _pumpOn(false),
      _growLightOn(false),
      _roofClosed(false) {}

  void begin() {
    pinMode(GardenConfig::RELAY_PIN, OUTPUT);
    pinMode(GardenConfig::LED_PIN, OUTPUT);

    digitalWrite(GardenConfig::RELAY_PIN, LOW);
    digitalWrite(GardenConfig::LED_PIN, LOW);

    _roofServo.attach(GardenConfig::SERVO_PIN, 500, 2400);
    _roofServo.write(0); // Mac dinh mo mai che (OPEN)
  }

  // Khóa bảo vệ phần cứng máy bơm đóng gói kín bên trong lớp:
  // Nếu mực nước <= 15%, luôn từ chối lệnh bật và cưỡng chế ngắt Relay (LOW).
  // Trả về true nếu trạng thái bơm thực sự thay đổi để Controller gửi MQTT Retain.
  bool setPump(bool turnOn, int waterLevel) {
    if (turnOn && waterLevel <= GardenConfig::MIN_WATER_LEVEL) {
      Serial.println("[Actuator] SAFETY LOCK: Water level <= 15%, pump blocked!");
      turnOn = false;
    }

    bool changed = (_pumpOn != turnOn);
    _pumpOn = turnOn;
    digitalWrite(GardenConfig::RELAY_PIN, _pumpOn ? HIGH : LOW);
    return changed;
  }

  // Kiểm tra cưỡng chế ngắt bơm ngay lập tức nếu mực nước tụt xuống <= 15% khi bơm đang chạy
  bool enforcePumpSafety(int waterLevel) {
    if (waterLevel <= GardenConfig::MIN_WATER_LEVEL && _pumpOn) {
      Serial.println("[Actuator] SAFETY LOCK TRIGGERED: Stopping pump immediately.");
      return setPump(false, waterLevel);
    }
    return false;
  }

  // Bật / tắt đèn quang hợp (LED GPIO 2); trả về true nếu trạng thái thay đổi
  bool setGrowLight(bool turnOn) {
    bool changed = (_growLightOn != turnOn);
    _growLightOn = turnOn;
    digitalWrite(GardenConfig::LED_PIN, _growLightOn ? HIGH : LOW);
    return changed;
  }

  // Đóng (90°) hoặc mở (0°) mái che nắng qua động cơ Servo (GPIO 13)
  bool setRoof(bool closeRoof) {
    bool changed = (_roofClosed != closeRoof);
    _roofClosed = closeRoof;
    _roofServo.write(_roofClosed ? 90 : 0);
    return changed;
  }

  bool isPumpOn() const      { return _pumpOn; }
  bool isGrowLightOn() const { return _growLightOn; }
  bool isRoofClosed() const  { return _roofClosed; }

  const char* getPumpStateStr() const      { return _pumpOn ? "ON" : "OFF"; }
  const char* getGrowLightStateStr() const { return _growLightOn ? "ON" : "OFF"; }
  const char* getRoofStateStr() const      { return _roofClosed ? "CLOSED" : "OPEN"; }

private:
  Servo _roofServo;
  bool _pumpOn;
  bool _growLightOn;
  bool _roofClosed;
};
