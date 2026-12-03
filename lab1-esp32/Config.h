#pragma once

#include <Arduino.h>
#include <DHT.h>

// =====================================================
// Config.h - Cau hinh tap trung Smart Garden v2.0 (OOP)
// =====================================================

namespace GardenConfig {
  // ---------------- GPIO (9 LINH KIEN WOKWI) -----------
  static constexpr uint8_t DHT_PIN       = 26;
  static constexpr uint8_t DHT_TYPE      = DHT22;
  static constexpr uint8_t TRIG_PIN      = 5;
  static constexpr uint8_t ECHO_PIN      = 18;
  static constexpr uint8_t SOIL_POT_PIN  = 34; // ADC1
  static constexpr uint8_t LIGHT_LDR_PIN = 35; // ADC1 (wokwi-photoresistor-sensor AO)
  static constexpr uint8_t RELAY_PIN     = 12; // May bom
  static constexpr uint8_t SERVO_PIN     = 13; // Mai che nang
  static constexpr uint8_t LED_PIN       = 2;  // Den quang hop

  static constexpr uint8_t I2C_SDA_PIN   = 21;
  static constexpr uint8_t I2C_SCL_PIN   = 22;
  static constexpr uint8_t OLED_ADDR     = 0x3C;
  static constexpr uint8_t SCREEN_WIDTH  = 128;
  static constexpr uint8_t SCREEN_HEIGHT = 64;

  // ---------------- WIFI & EMQX CLOUD ------------------
  static const char* const WIFI_SSID     = "Wokwi-GUEST";
  static const char* const WIFI_PASSWORD = "";

  static const char* const MQTT_HOST     = "t11da10f.ala.asia-southeast1.emqxsl.com";
  static constexpr uint16_t MQTT_PORT    = 8883;
  static const char* const MQTT_USER     = "esp32";
  static const char* const MQTT_PASSWORD = "esp32";

  // ---------------- MQTT TOPICS (14 TOPICS) ------------
  // Telemetry (ESP32 Publish QoS 0)
  static const char* const TOPIC_TEMP        = "smartgarden/temperature";
  static const char* const TOPIC_HUM         = "smartgarden/humidity";
  static const char* const TOPIC_SOIL        = "smartgarden/soil";
  static const char* const TOPIC_WATER_LEVEL = "smartgarden/water_level";
  static const char* const TOPIC_LIGHT       = "smartgarden/light";

  // Retained States & Presence/LWT
  static const char* const TOPIC_PUMP_STATE  = "smartgarden/pump/state";
  static const char* const TOPIC_LIGHT_STATE = "smartgarden/growlight/state";
  static const char* const TOPIC_ROOF_STATE  = "smartgarden/roof/state";
  static const char* const TOPIC_MODE_STATE  = "smartgarden/mode/state";
  static const char* const TOPIC_STATUS      = "smartgarden/status";

  // Commands (ESP32 Subscribe QoS 1)
  static const char* const TOPIC_PUMP_SET       = "smartgarden/pump/set";
  static const char* const TOPIC_LIGHT_SET      = "smartgarden/growlight/set";
  static const char* const TOPIC_MODE_SET       = "smartgarden/mode/set";
  static const char* const TOPIC_THRESHOLD_SOIL = "smartgarden/threshold/soil";

  // ---------------- NGUONG & HYSTERESIS ----------------
  static constexpr int DEFAULT_SOIL_THRESHOLD = 30;  // Bat bom khi soil < 30%
  static constexpr int SOIL_HYSTERESIS_BAND   = 15;  // Tat bom khi soil >= min(threshold + 15, 100)
  static constexpr int MIN_WATER_LEVEL        = 15;  // <= 15% khoa an toan ngat bom

  static constexpr float ROOF_CLOSE_TEMP_C    = 32.0f; // >= 32 C dong mai che (90 deg)
  static constexpr float ROOF_OPEN_TEMP_C     = 30.0f; // <= 30 C mo mai che (0 deg)

  static constexpr int LIGHT_ON_THRESHOLD     = 30;  // < 30% tu bat den quang hop (AUTO)
  static constexpr int LIGHT_OFF_THRESHOLD    = 45;  // >= 45% tu tat den quang hop (AUTO)

  // ---------------- CHU KY NON-BLOCKING ----------------
  static constexpr unsigned long WIFI_RETRY_MS    = 10000;
  static constexpr unsigned long MQTT_RETRY_MS    = 5000;
  static constexpr unsigned long SENSOR_READ_MS   = 1000;
  static constexpr unsigned long TELEMETRY_PUB_MS = 2000;
  static constexpr unsigned long OLED_UPDATE_MS   = 500;
  static constexpr uint16_t MQTT_KEEPALIVE_SEC    = 120; // Keepalive dai giup ket noi luon on dinh khi Wokwi cham
  static constexpr uint16_t MQTT_SOCKET_TO_SEC    = 15;
  static constexpr uint16_t MQTT_BUFFER_SIZE      = 512; // Lon hon mac dinh 256 byte cua PubSubClient
  static constexpr unsigned long TLS_HANDSHAKE_TO_SEC = 30;

  // ---------------- ROOT CA (DIGICERT GLOBAL ROOT G2) --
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
