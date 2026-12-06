#pragma once

#include <Arduino.h>
#include "Config.h"
#include "SensorManager.h"
#include "ActuatorManager.h"
#include "DisplayManager.h"
#include "MqttManager.h"

// =========================================================================
// SmartGardenController.h — Bộ điều phối trung tâm (Coordinator OOP)
// Vai trò:
//   Kết nối 4 lớp chuyên trách (SensorManager, ActuatorManager, DisplayManager, MqttManager)
//   và thực thi luồng nghiệp vụ chính:
//     1) Kiểm tra ưu tiên #1: Khóa an toàn máy bơm khi mực nước <= 15%
//     2) Chạy thuật toán vùng trễ Hysteresis (_applyAutomation) cho Mái che, Bơm, Đèn
//     3) Gửi 5 thông số cảm biến mỗi 2 giây (_publishTelemetryIfDue) ở QoS 0
//     4) Nhận & xác thực lệnh từ ứng dụng di động (_handleCommand) và gửi trả .../state (Retain)
// =========================================================================

class SmartGardenController {
public:
  SmartGardenController()
    : _autoMode(true),
      _soilThreshold(GardenConfig::DEFAULT_SOIL_THRESHOLD),
      _lastTelemetryPubMs(0) {}

  void begin() {
    Serial.begin(115200);
    delay(100);
    Serial.println();
    Serial.println("=== SMART GARDEN (OOP + HYSTERESIS + LWT) ===");

    _sensors.begin();
    _actuators.begin();
    _display.begin();

    _mqtt.setCallbacks(_onMqttCommand, _onMqttConnected, this);
    _mqtt.begin();
  }

  // Vòng lặp chính không chặn (non-blocking) — tuyệt đối không dùng delay() dài
  void loop() {
    _mqtt.loop(); // Duy trì WiFi, NTP, MQTT và nhận lệnh đến

    if (_sensors.update()) {
      const SensorData& data = _sensors.getData();

      // Ưu tiên #1 (cao nhất): Cưỡng chế ngắt bơm nếu mực nước <= 15%
      if (_actuators.enforcePumpSafety(data.waterLevel)) {
        _publishPumpState();
      }

      // Chạy logic điều khiển tự động có vùng trễ Hysteresis
      _applyAutomation(data);
    }

    // Gửi 5 chỉ số cảm biến lên Broker mỗi 2 giây
    _publishTelemetryIfDue();

    // Cập nhật màn hình OLED tại chỗ mỗi 500ms
    _display.update(
      _mqtt.isWifiConnected(),
      _mqtt.isMqttConnected(),
      _autoMode,
      _sensors.getData(),
      _actuators.isPumpOn(),
      _actuators.isGrowLightOn(),
      _actuators.isRoofClosed()
    );

    // Gọi thêm 1 lượt xử lý MQTT để giảm độ trễ gói tin trên trình mô phỏng Wokwi
    _mqtt.poll();
  }

private:
  SensorManager   _sensors;
  ActuatorManager _actuators;
  DisplayManager  _display;
  MqttManager     _mqtt;

  bool _autoMode;
  int  _soilThreshold;
  unsigned long _lastTelemetryPubMs;

  static void _onMqttCommand(const char* topic, const String& payload, void* ctx) {
    if (ctx != nullptr) {
      static_cast<SmartGardenController*>(ctx)->_handleCommand(topic, payload);
    }
  }

  static void _onMqttConnected(void* ctx) {
    if (ctx != nullptr) {
      static_cast<SmartGardenController*>(ctx)->_publishAllStates();
    }
  }

  static bool _isValidPositiveInt(const String& s) {
    if (s.length() == 0) return false;
    for (unsigned int i = 0; i < s.length(); i++) {
      if (!isDigit(s.charAt(i))) return false;
    }
    return true;
  }

  void _publishPumpState() {
    _mqtt.publish(GardenConfig::TOPIC_PUMP_STATE, _actuators.getPumpStateStr(), true);
  }

  void _publishLightState() {
    _mqtt.publish(GardenConfig::TOPIC_LIGHT_STATE, _actuators.getGrowLightStateStr(), true);
  }

  void _publishRoofState() {
    _mqtt.publish(GardenConfig::TOPIC_ROOF_STATE, _actuators.getRoofStateStr(), true);
  }

  void _publishModeState() {
    _mqtt.publish(GardenConfig::TOPIC_MODE_STATE, _autoMode ? "AUTO" : "MANUAL", true);
  }

  void _publishAllStates() {
    _publishPumpState();
    _publishLightState();
    _publishRoofState();
    _publishModeState();
  }

  void _publishTelemetryIfDue() {
    if (!_mqtt.isMqttConnected()) return;

    unsigned long now = millis();
    if (_lastTelemetryPubMs != 0 && (now - _lastTelemetryPubMs < GardenConfig::TELEMETRY_PUB_MS)) {
      return;
    }
    _lastTelemetryPubMs = now;

    const SensorData& data = _sensors.getData();

    if (!isnan(data.temperature)) {
      String tempStr = String(data.temperature, 1);
      _mqtt.publish(GardenConfig::TOPIC_TEMP, tempStr.c_str(), false);
    }
    if (!isnan(data.humidity)) {
      String humStr = String(data.humidity, 1);
      _mqtt.publish(GardenConfig::TOPIC_HUM, humStr.c_str(), false);
    }

    String soilStr  = String(data.soil);
    String waterStr = String(data.waterLevel);
    String lightStr = String(data.light);

    _mqtt.publish(GardenConfig::TOPIC_SOIL, soilStr.c_str(), false);
    _mqtt.publish(GardenConfig::TOPIC_WATER_LEVEL, waterStr.c_str(), false);
    _mqtt.publish(GardenConfig::TOPIC_LIGHT, lightStr.c_str(), false);
  }

  // Logic điều khiển tự động theo thuật toán vùng trễ Hysteresis (chống bật/tắt liên tục)
  void _applyAutomation(const SensorData& data) {
    // 1. Mái che nắng (luôn hoạt động ở cả AUTO & MANUAL) — vùng trễ 2°C:
    //    Nhiệt độ >= 32.0°C -> đóng 90° | Nhiệt độ <= 30.0°C -> mở 0° | Ở giữa giữ nguyên
    if (!isnan(data.temperature)) {
      if (data.temperature >= GardenConfig::ROOF_CLOSE_TEMP_C) {
        if (_actuators.setRoof(true)) _publishRoofState();
      } else if (data.temperature <= GardenConfig::ROOF_OPEN_TEMP_C) {
        if (_actuators.setRoof(false)) _publishRoofState();
      }
    }

    // Các quy tắc bên dưới chỉ chạy tự động khi đang ở chế độ AUTO
    if (!_autoMode) return;

    // 2. Máy bơm tưới cây (AUTO) — vùng trễ +15%:
    //    Bật khi độ ẩm đất < _soilThreshold (mặc định 30%) và mực nước > 15%
    //    Chỉ tắt khi độ ẩm đất >= min(_soilThreshold + 15, 100) (45%) hoặc cạn nước <= 15%
    int pumpOffThreshold = min(_soilThreshold + GardenConfig::SOIL_HYSTERESIS_BAND, 100);
    if (data.waterLevel <= GardenConfig::MIN_WATER_LEVEL) {
      if (_actuators.setPump(false, data.waterLevel)) _publishPumpState();
    } else if (data.soil < _soilThreshold) {
      if (_actuators.setPump(true, data.waterLevel)) _publishPumpState();
    } else if (data.soil >= pumpOffThreshold) {
      if (_actuators.setPump(false, data.waterLevel)) _publishPumpState();
    }

    // 3. Đèn quang hợp (AUTO) — vùng trễ 15%:
    //    Tự bật khi ánh sáng < 30% | Tự tắt khi ánh sáng >= 45% | Ở giữa giữ nguyên
    if (data.light < GardenConfig::LIGHT_ON_THRESHOLD) {
      if (_actuators.setGrowLight(true)) _publishLightState();
    } else if (data.light >= GardenConfig::LIGHT_OFF_THRESHOLD) {
      if (_actuators.setGrowLight(false)) _publishLightState();
    }
  }

  // Xử lý lệnh điều khiển gửi xuống từ Ứng dụng di động (4 topic QoS 1)
  void _handleCommand(const char* topic, const String& message) {
    // Lệnh 1: Cập nhật ngưỡng độ ẩm đất mới (kiểm tra số nguyên dương 0..100%)
    if (strcmp(topic, GardenConfig::TOPIC_THRESHOLD_SOIL) == 0) {
      if (!_isValidPositiveInt(message)) {
        Serial.println("[Ctrl] Invalid soil threshold (not a positive integer)");
        return;
      }
      int val = message.toInt();
      if (val >= 0 && val <= 100) {
        _soilThreshold = val;
        Serial.print("[Ctrl] Updated soilThreshold = ");
        Serial.print(_soilThreshold);
        Serial.println("%");
        _applyAutomation(_sensors.getData());
      } else {
        Serial.println("[Ctrl] Invalid soil threshold (must be 0..100)");
      }
      return;
    }

    String cmd = message;
    cmd.toUpperCase();

    // 2. Chuyen che do AUTO / MANUAL
    if (strcmp(topic, GardenConfig::TOPIC_MODE_SET) == 0) {
      if (cmd == "AUTO") {
        _autoMode = true;
        _publishModeState();
        _applyAutomation(_sensors.getData());
      } else if (cmd == "MANUAL") {
        _autoMode = false;
        _publishModeState();
      } else {
        Serial.println("[Ctrl] Invalid mode command (expected AUTO or MANUAL)");
      }
      return;
    }

    // Kiem tra lenh ON / OFF
    if (cmd != "ON" && cmd != "OFF") {
      Serial.println("[Ctrl] Invalid ON/OFF command");
      return;
    }
    bool turnOn = (cmd == "ON");

    // 3. Dieu khien may bom (chi cho phep khi o che do MANUAL + van chiu khoa nuoc <= 15%)
    if (strcmp(topic, GardenConfig::TOPIC_PUMP_SET) == 0) {
      if (_autoMode) {
        Serial.println("[Ctrl] Ignored pump/set in AUTO mode");
        _publishPumpState();
        return;
      }
      _actuators.setPump(turnOn, _sensors.getData().waterLevel);
      _publishPumpState();
      return;
    }

    // 4. Dieu khien den quang hop (cho phep thu cong khi o che do MANUAL)
    if (strcmp(topic, GardenConfig::TOPIC_LIGHT_SET) == 0) {
      if (_autoMode) {
        Serial.println("[Ctrl] Ignored growlight/set in AUTO mode");
        _publishLightState();
        return;
      }
      _actuators.setGrowLight(turnOn);
      _publishLightState();
      return;
    }
  }
};
