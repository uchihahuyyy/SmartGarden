#include "SmartGardenController.h"

// =========================================================================
// sketch.ino — Điểm khởi chạy chính của Firmware ESP32 Smart Garden (C++ OOP)
// Toàn bộ logic được tách gọn vào 6 lớp header (.h), tệp chính chỉ khởi tạo
// đối tượng SmartGardenController và gọi begin() / loop() giúp mã nguồn rất sạch.
// =========================================================================

SmartGardenController garden;

void setup() {
  garden.begin(); // Khởi tạo Serial, cảm biến, ngoại vi, OLED và kết nối WiFi/MQTT TLS
}

void loop() {
  garden.loop();  // Chạy vòng lặp non-blocking: đọc cảm biến, tự động hóa & đồng bộ MQTT
}
