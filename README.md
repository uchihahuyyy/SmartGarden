# Smart Garden IoT v2.0 (ESP32 OOP + EMQX Cloud + React Native Expo)

Đồ án học phần **Lập trình di động 2** – Trường Đại học Đông Á (Khoa CNTT).
- **Sinh viên thực hiện:** Phan Trần Xuân Huy – MSSV: `105341` – Lớp: `ST23D` – Nhóm: `6`
- **Giảng viên hướng dẫn / chấm:** Tạ Quốc Ý

---

## Cấu trúc dự án
- `lab1-esp32/` *(20% điểm)*: Firmware ESP32 C++ OOP (`Config.h`, `SensorManager.h`, `ActuatorManager.h`, `DisplayManager.h`, `MqttManager.h`, `SmartGardenController.h`, `sketch.ino`), sơ đồ mạch Wokwi 9 linh kiện (`diagram.json`) và danh sách thư viện (`libraries.txt`).
- `lab2-broker/` *(20% điểm)*: Hướng dẫn cấu hình Cloud MQTT Broker (**EMQX Cloud Serverless** – MQTTS `:8883` & WSS `:8084/mqtt`), phân quyền Whitelist ACL cho `esp32` & `mobile_app` và bộ kịch bản kiểm thử MQTTX / MQTT Explorer.
- `lab3-mobile-app/` *(60% điểm)*: Ứng dụng di động React Native (**Expo SDK 58**, Hybrid OOP) với 3 màn hình (`Trang chủ`, `Cài đặt`, `Kết nối & Nhật ký`), đồng bộ 2 chiều qua topic Retain, validation ngưỡng `0–100%` và auto-reconnect.
- `docs/`: Đặc tả kỹ thuật hệ thống ([SPEC.md](docs/SPEC.md)).
