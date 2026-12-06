#pragma once

#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "Config.h"
#include "SensorManager.h"

// =========================================================================
// DisplayManager.h — Lớp OOP hiển thị tại chỗ trên màn hình OLED SSD1306 (128x64)
// Vai trò:
//   Cập nhật không chặn mỗi 500ms hiển thị 5 dòng thông tin:
//   Dòng 1: Trạng thái WiFi/MQTT & chế độ AUTO/MAN
//   Dòng 2: Nhiệt độ (T) & Độ ẩm không khí (H)
//   Dòng 3: Độ ẩm đất (Soil) & Ánh sáng (Lgt)
//   Dòng 4: Mực nước (Water) + cảnh báo "!LOCK!" khi <= 15%
//   Dòng 5: Trạng thái Bơm (P), Đèn (L), Mái che (R)
// =========================================================================

class DisplayManager {
public:
  DisplayManager()
    : _display(GardenConfig::SCREEN_WIDTH, GardenConfig::SCREEN_HEIGHT, &Wire, -1),
      _ready(false),
      _lastUpdateMs(0) {}

  void begin() {
    Wire.begin(GardenConfig::I2C_SDA_PIN, GardenConfig::I2C_SCL_PIN);
    _ready = _display.begin(SSD1306_SWITCHCAPVCC, GardenConfig::OLED_ADDR);

    if (_ready) {
      _display.clearDisplay();
      _display.setTextSize(1);
      _display.setTextColor(SSD1306_WHITE);
      _display.setCursor(0, 18);
      _display.println("Smart Garden");
      _display.setCursor(0, 32);
      _display.println("Initializing OOP...");
      _display.display();
    } else {
      Serial.println("[Display] OLED SSD1306 init failed!");
    }
  }

  void update(
    bool wifiConnected,
    bool mqttConnected,
    bool autoMode,
    const SensorData& data,
    bool pumpOn,
    bool growLightOn,
    bool roofClosed
  ) {
    if (!_ready) return;

    unsigned long now = millis();
    if (_lastUpdateMs != 0 && (now - _lastUpdateMs < GardenConfig::OLED_UPDATE_MS)) {
      return;
    }
    _lastUpdateMs = now;

    _display.clearDisplay();
    _display.setTextSize(1);
    _display.setTextColor(SSD1306_WHITE);

    // Dong 1: Trang thai ket noi & Che do
    _display.setCursor(0, 0);
    _display.print("W:");
    _display.print(wifiConnected ? "OK" : "--");
    _display.print(" M:");
    _display.print(mqttConnected ? "OK" : "--");
    _display.print(" | ");
    _display.print(autoMode ? "AUTO" : "MAN");

    // Dong 2: Nhiet do & Do am khong khi
    _display.setCursor(0, 13);
    _display.print("T:");
    if (isnan(data.temperature)) _display.print("--");
    else _display.print(data.temperature, 1);
    _display.print("C  H:");
    if (isnan(data.humidity)) _display.print("--");
    else _display.print(data.humidity, 0);
    _display.print("%");

    // Dong 3: Do am dat & Cuong do anh sang
    _display.setCursor(0, 26);
    _display.print("Soil:");
    _display.print(data.soil);
    _display.print("% Lgt:");
    _display.print(data.light);
    _display.print("%");

    // Dong 4: Muc nuoc bon & Canh bao khoa bom
    _display.setCursor(0, 39);
    _display.print("Water:");
    _display.print(data.waterLevel);
    _display.print("%");
    if (data.waterLevel <= GardenConfig::MIN_WATER_LEVEL) {
      _display.print(" !LOCK!");
    }

    // Dong 5: Trang thai Bom, Den, Mai che
    _display.setCursor(0, 52);
    _display.print("P:");
    _display.print(pumpOn ? "ON " : "OFF");
    _display.print(" L:");
    _display.print(growLightOn ? "ON " : "OFF");
    _display.print(" R:");
    _display.print(roofClosed ? "CLS" : "OPN");

    _display.display();
  }

private:
  Adafruit_SSD1306 _display;
  bool _ready;
  unsigned long _lastUpdateMs;
};
