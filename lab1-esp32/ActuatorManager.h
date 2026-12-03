#pragma once

#include <Arduino.h>
#include <ESP32Servo.h>
#include "Config.h"

// =====================================================
// ActuatorManager.h - Dong goi co cau chap hanh & Khoa an toan bom
// =====================================================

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

  // Khoa bao ve phan cung dong goi kin ben trong class:
  // Khi muc nuoc <= 15%, luon chan bat va ep ngat Relay o ca AUTO & MANUAL.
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

  // Kiem tra cuong che ngat bom neu muc nuoc giam xuong <= 15% trong khi bom dang chay
  bool enforcePumpSafety(int waterLevel) {
    if (waterLevel <= GardenConfig::MIN_WATER_LEVEL && _pumpOn) {
      Serial.println("[Actuator] SAFETY LOCK TRIGGERED: Stopping pump immediately.");
      return setPump(false, waterLevel);
    }
    return false;
  }

  bool setGrowLight(bool turnOn) {
    bool changed = (_growLightOn != turnOn);
    _growLightOn = turnOn;
    digitalWrite(GardenConfig::LED_PIN, _growLightOn ? HIGH : LOW);
    return changed;
  }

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
