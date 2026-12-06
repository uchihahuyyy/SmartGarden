#pragma once

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <time.h>
#include "Config.h"

// =========================================================================
// MqttManager.h — Lớp OOP quản lý vòng đời mạng WiFi, NTP, TLS :8883 & MQTT
// Vai trò & điểm kỹ thuật quan trọng (dùng khi Thầy hỏi về mạng & LWT):
//   1) Tự động kết nối lại WiFi (mỗi 10s) và MQTT (mỗi 5s) bằng millis() không chặn
//   2) Đồng bộ thời gian thực qua NTP để WiFiClientSecure xác thực chứng chỉ DigiCert ROOT_CA
//   3) Đăng ký LWT (Last Will and Testament): topic "smartgarden/status", payload "OFFLINE",
//      QoS 1, Retain = true -> mất điện đột ngột Broker sẽ tự thông báo cho App
//   4) Kết nối xong gửi ngay "ONLINE" (Retain) và Subscribe 4 topic lệnh ở QoS 1
// =========================================================================

class MqttManager {
public:
  typedef void (*CommandCallback)(const char* topic, const String& payload, void* ctx);
  typedef void (*ConnectedCallback)(void* ctx);

  MqttManager()
    : _client(_secureClient),
      _ntpStarted(false),
      _timeReady(false),
      _firstMqttAttempt(true),
      _wasWifiConnected(false),
      _wasMqttConnected(false),
      _lastWifiAttemptMs(0),
      _lastMqttAttemptMs(0),
      _cmdCallback(nullptr),
      _connCallback(nullptr),
      _callbackCtx(nullptr) {
    _instancePtr() = this;
  }

  void setCallbacks(CommandCallback onCmd, ConnectedCallback onConn, void* ctx) {
    _cmdCallback  = onCmd;
    _connCallback = onConn;
    _callbackCtx  = ctx;
  }

  // Khởi tạo lớp bảo mật TLS (gắn chứng chỉ gốc ROOT_CA), cấu hình MQTT Broker và kết nối WiFi
  void begin() {
    _secureClient.setCACert(GardenConfig::ROOT_CA);
    _secureClient.setHandshakeTimeout(GardenConfig::TLS_HANDSHAKE_TO_SEC);
    _secureClient.setTimeout(GardenConfig::MQTT_SOCKET_TO_SEC);

    _client.setServer(GardenConfig::MQTT_HOST, GardenConfig::MQTT_PORT);
    _client.setCallback(_staticMqttCallback);
    _client.setBufferSize(GardenConfig::MQTT_BUFFER_SIZE);
    _client.setKeepAlive(GardenConfig::MQTT_KEEPALIVE_SEC);
    _client.setSocketTimeout(GardenConfig::MQTT_SOCKET_TO_SEC);

    Serial.print("[WiFi] Connecting to ");
    Serial.println(GardenConfig::WIFI_SSID);
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.begin(GardenConfig::WIFI_SSID, GardenConfig::WIFI_PASSWORD);
    _lastWifiAttemptMs = millis();
  }

  void loop() {
    _maintainWiFi();
    _maintainTime();
    _maintainMqtt();
    poll();
  }

  // Goi truc tiep khi can phuc vu nhanh goi tin den & PINGRESP trong vong lap
  void poll() {
    bool connectedNow = _client.connected();
    if (_wasMqttConnected && !connectedNow) {
      int st = _client.state();
      Serial.print("[MQTT] Connection lost! rc=");
      Serial.print(st);
      Serial.print(" (");
      Serial.print(_stateToString(st));
      Serial.println(")");
    }
    _wasMqttConnected = connectedNow;

    if (connectedNow) {
      _client.loop();
    }
  }

  bool isWifiConnected() const {
    return WiFi.status() == WL_CONNECTED;
  }

  bool isMqttConnected() {
    return _client.connected();
  }

  bool publish(const char* topic, const char* payload, bool retained = false) {
    if (!_client.connected()) {
      Serial.print("[MQTT TX SKIP] Disconnected, topic=");
      Serial.println(topic);
      return false;
    }

    size_t estimatedSize = strlen(topic) + strlen(payload) + 6;
    if (estimatedSize > _client.getBufferSize()) {
      Serial.print("[MQTT TX FAIL] Packet exceeds buffer size (");
      Serial.print(estimatedSize);
      Serial.print(" > ");
      Serial.print(_client.getBufferSize());
      Serial.println(")");
      return false;
    }

    bool ok = _client.publish(topic, payload, retained);
    if (ok) {
      Serial.print("[MQTT TX] ");
      Serial.print(topic);
      Serial.print(" = ");
      Serial.print(payload);
      Serial.println(retained ? " [RETAIN]" : "");
    } else {
      int st = _client.state();
      Serial.print("[MQTT TX FAIL] ");
      Serial.print(topic);
      Serial.print(" rc=");
      Serial.print(st);
      Serial.print(" (");
      Serial.print(_stateToString(st));
      Serial.println(")");
    }
    return ok;
  }

private:
  WiFiClientSecure _secureClient;
  PubSubClient _client;

  bool _ntpStarted;
  bool _timeReady;
  bool _firstMqttAttempt;
  bool _wasWifiConnected;
  bool _wasMqttConnected;
  unsigned long _lastWifiAttemptMs;
  unsigned long _lastMqttAttemptMs;

  CommandCallback _cmdCallback;
  ConnectedCallback _connCallback;
  void* _callbackCtx;

  static MqttManager*& _instancePtr() {
    static MqttManager* ptr = nullptr;
    return ptr;
  }

  static void _staticMqttCallback(char* topic, byte* payload, unsigned int length) {
    if (_instancePtr() != nullptr) {
      _instancePtr()->_handleRawMessage(topic, payload, length);
    }
  }

  static const char* _stateToString(int state) {
    switch (state) {
      case -4: return "CONNECTION_TIMEOUT";
      case -3: return "CONNECTION_LOST";
      case -2: return "CONNECT_FAILED";
      case -1: return "DISCONNECTED";
      case 0:  return "CONNECTED";
      case 1:  return "BAD_PROTOCOL";
      case 2:  return "BAD_CLIENT_ID";
      case 3:  return "UNAVAILABLE";
      case 4:  return "BAD_CREDENTIALS";
      case 5:  return "UNAUTHORIZED";
      default: return "UNKNOWN";
    }
  }

  void _handleRawMessage(char* topic, byte* payload, unsigned int length) {
    if (topic == nullptr) {
      Serial.println("[MQTT RX] Ignored: null topic");
      return;
    }
    if (length == 0 || length > 128) {
      Serial.print("[MQTT RX] Ignored invalid length=");
      Serial.print(length);
      Serial.print(" on topic=");
      Serial.println(topic);
      return;
    }

    String msg;
    msg.reserve(length);
    for (unsigned int i = 0; i < length; i++) {
      msg += static_cast<char>(payload[i]);
    }
    msg.trim();

    Serial.print("[MQTT RX] ");
    Serial.print(topic);
    Serial.print(" = ");
    Serial.println(msg);

    if (_cmdCallback != nullptr) {
      _cmdCallback(topic, msg, _callbackCtx);
    }
  }

  void _subscribeTopic(const char* topic, uint8_t qos) {
    bool ok = _client.subscribe(topic, qos);
    Serial.print(ok ? "[MQTT SUB OK] " : "[MQTT SUB FAIL] ");
    Serial.print(topic);
    Serial.print(" (QoS ");
    Serial.print(qos);
    Serial.println(")");
  }

  void _maintainWiFi() {
    wl_status_t status = WiFi.status();
    if (status == WL_CONNECTED) {
      _wasWifiConnected = true;
      return;
    }

    if (_wasWifiConnected) {
      _wasWifiConnected = false;
      Serial.print("[WiFi] Connection dropped! status=");
      Serial.println(static_cast<int>(status));
    }

    unsigned long now = millis();
    if (now - _lastWifiAttemptMs >= GardenConfig::WIFI_RETRY_MS) {
      _lastWifiAttemptMs = now;
      Serial.println("[WiFi] Attempting reconnect...");
      WiFi.reconnect();
    }
  }

  void _maintainTime() {
    if (WiFi.status() != WL_CONNECTED) return;

    if (!_ntpStarted) {
      Serial.println("[WiFi] Connected. Syncing NTP time for TLS...");
      configTime(0, 0, "pool.ntp.org", "time.google.com");
      _ntpStarted = true;
    }

    if (!_timeReady && time(nullptr) > 1700000000) {
      _timeReady = true;
      Serial.println("[NTP] Time synchronized.");
    }
  }

  void _maintainMqtt() {
    if (_client.connected()) return;
    if (WiFi.status() != WL_CONNECTED) return;
    if (!_timeReady) return;

    unsigned long now = millis();
    if (!_firstMqttAttempt && (now - _lastMqttAttemptMs < GardenConfig::MQTT_RETRY_MS)) {
      return;
    }
    _firstMqttAttempt  = false;
    _lastMqttAttemptMs = now;

    String clientId = "esp32_garden_";
    clientId += WiFi.macAddress();
    clientId.replace(":", "");

    Serial.print("[MQTT] Connecting to ");
    Serial.print(GardenConfig::MQTT_HOST);
    Serial.print(":");
    Serial.print(GardenConfig::MQTT_PORT);
    Serial.println(" (TLS)...");

    // Đăng ký đồng thời LWT khi kết nối Broker:
    //   - willTopic  = "smartgarden/status"
    //   - willQos    = 1, willRetain = true, willMessage = "OFFLINE"
    // Nếu ESP32 mất điện hoặc đứt mạng đột ngột, Broker tự phát "OFFLINE" cho ứng dụng.
    bool connected = _client.connect(
      clientId.c_str(),
      GardenConfig::MQTT_USER,
      GardenConfig::MQTT_PASSWORD,
      GardenConfig::TOPIC_STATUS,
      1,
      true,
      "OFFLINE"
    );

    if (connected) {
      _wasMqttConnected = true;
      Serial.println("[MQTT] EMQX MQTT CONNECTED!");

      // Gửi ngay trạng thái ONLINE (cờ Retain = true) ghi đè bản tin LWT cũ
      publish(GardenConfig::TOPIC_STATUS, "ONLINE", true);

      // Đăng ký (Subscribe) 4 chủ đề lệnh điều khiển từ App ở mức QoS 1
      _subscribeTopic(GardenConfig::TOPIC_PUMP_SET, 1);
      _subscribeTopic(GardenConfig::TOPIC_LIGHT_SET, 1);
      _subscribeTopic(GardenConfig::TOPIC_MODE_SET, 1);
      _subscribeTopic(GardenConfig::TOPIC_THRESHOLD_SOIL, 1);

      if (_connCallback != nullptr) {
        _connCallback(_callbackCtx);
      }
    } else {
      int st = _client.state();
      Serial.print("[MQTT] Connect failed, rc=");
      Serial.print(st);
      Serial.print(" (");
      Serial.print(_stateToString(st));
      Serial.println(")");

      char errBuf[256] = {0};
      int errCode = _secureClient.lastError(errBuf, sizeof(errBuf));
      if (errCode != 0) {
        Serial.print("[TLS] Error (");
        Serial.print(errCode);
        Serial.print("): ");
        Serial.println(errBuf);
      }
    }
  }
};
