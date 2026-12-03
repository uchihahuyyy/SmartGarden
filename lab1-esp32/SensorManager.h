#pragma once

#include <Arduino.h>
#include <DHT.h>
#include "Config.h"

// =====================================================
// SensorManager.h - Dong goi doc 4 cam bien Smart Garden
// =====================================================

struct SensorData {
  float temperature = NAN;
  float humidity    = NAN;
  int soil          = 0;
  int waterLevel    = 100;
  int light         = 0;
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

  // Doc dinh ky non-blocking; tra ve true khi co mau moi
  bool update() {
    unsigned long now = millis();
    if (_lastReadMs != 0 && (now - _lastReadMs < GardenConfig::SENSOR_READ_MS)) {
      return false;
    }
    _lastReadMs = now;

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

  int _readSoilPercent() const {
    int raw = analogRead(GardenConfig::SOIL_POT_PIN);
    return constrain(map(raw, 0, 4095, 0, 100), 0, 100);
  }

  // Module LDR Wokwi co mach chia ap: cang sang dien tro cang giam -> dien ap AO giam
  // Toi (0.1 lux) ~ 4095 -> 0%, Sang manh (100k lux) ~ 0 -> 100%
  int _readLightPercent() const {
    int raw = analogRead(GardenConfig::LIGHT_LDR_PIN);
    return constrain(map(raw, 4095, 0, 0, 100), 0, 100);
  }

  int _readWaterLevelPercent() const {
    digitalWrite(GardenConfig::TRIG_PIN, LOW);
    delayMicroseconds(2);
    digitalWrite(GardenConfig::TRIG_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(GardenConfig::TRIG_PIN, LOW);

    unsigned long duration = pulseIn(GardenConfig::ECHO_PIN, HIGH, 30000UL);
    if (duration == 0) {
      return _data.waterLevel; // Giu gia tri gan nhat neu timeout xung
    }

    float distanceCm = duration * 0.0343f / 2.0f;
    // Quy doi: <= 10cm = day 100%, >= 100cm = can 0%
    int percent = map(static_cast<int>(distanceCm), 100, 10, 0, 100);
    return constrain(percent, 0, 100);
  }
};
