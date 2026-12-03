# AGENTS.md – Quy ước kỹ thuật & Cộng tác dự án Smart Garden v2.0 (OOP)

Tài liệu này định nghĩa các ràng buộc, chuẩn mã nguồn và quy trình phối hợp khi phát triển đồ án **Smart Garden v2.0 (ESP32 OOP + Cloud MQTT Broker + React Native)** trong thư mục `e:\wokwi`.

---

## 1. Bối cảnh & Ràng buộc bất biến
1. **Bám sát 100% phiếu chấm:** Mọi tính năng và tài liệu phải truy vết trực tiếp về `Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx` (Trọng số: Lab 3 = 60%, Lab 2 = 20%, Lab 1 = 20%).
2. **Đúng 9 linh kiện Wokwi v2.0:** `lab1-esp32/` chỉ sử dụng đúng 9 linh kiện (`ESP32`, `DHT22`, `Potentiometer`, `HC-SR04`, `wokwi-photoresistor-sensor` LDR, `Relay`, `LED`, `Servo`, `OLED SSD1306`). Không thêm linh kiện ngoài danh sách này.
3. **Kiến trúc tối giản không Backend riêng:** Giao tiếp trực tiếp giữa `ESP32` (`MQTTS :8883`) $\leftrightarrow$ `Cloud MQTT Broker` (`t11da10f.ala.asia-southeast1.emqxsl.com`) $\leftrightarrow$ `React Native App` (`WSS :8084/mqtt`). Không tạo server trung gian.
4. **Chuẩn hóa 14 Topic `smartgarden/#`:** Không tự ý đổi tên hoặc phát sinh topic mới ngoài hợp đồng đã chốt trong `docs/SPEC.md` trừ khi được người dùng phê duyệt.
5. **Quy tắc nghiệp vụ & an toàn cốt lõi v2.0:**
   - **Khóa bảo vệ phần cứng bơm (`water_level <= 15%`):** Đóng gói bên trong `ActuatorManager`, luôn ngắt Relay và chặn bật bơm ở cả `AUTO` và `MANUAL`.
   - **Hysteresis máy bơm (`AUTO`):** Bật khi `soil < soilThreshold` (mặc định `30%`) và `water_level > 15%`; chỉ tắt khi `soil >= min(soilThreshold + 15, 100)` hoặc `water_level <= 15%`.
   - **Hysteresis mái che (tự động):** Đóng `90°` (`CLOSED`) khi `temp >= 32.0°C`; mở `0°` (`OPEN`) khi `temp <= 30.0°C`.
   - **Hysteresis đèn quang hợp (`AUTO`):** Tự bật khi `light < 30%`, tự tắt khi `light >= 45%`; ở `MANUAL` điều khiển qua `smartgarden/growlight/set`.
   - App React Native phải khóa điều khiển khi mất kết nối Broker WSS, đồng thời validate ngưỡng độ ẩm đất (`0–100`) trước khi publish.

---

## 2. Phân ranh giới thư mục
- `AGENTS.md` (thư mục gốc) – Quy ước kỹ thuật & ranh giới dự án v2.0.
- `docs/` – Tài liệu đặc tả (`SPEC.md`), dàn ý báo cáo và slide thuyết trình.
- `lab1-esp32/` – Firmware C++ OOP (`Config.h`, `SensorManager.h`, `ActuatorManager.h`, `DisplayManager.h`, `MqttManager.h`, `SmartGardenController.h`, `sketch.ino`), sơ đồ mạch Wokwi 9 linh kiện (`diagram.json`), thư viện (`libraries.txt`) và `README.md`.
- `lab2-broker/` – Tài liệu hướng dẫn EMQX Cloud Serverless, bảng cấu hình xác thực & ACL 14 topic cho `esp32` / `mobile_app`, kịch bản kiểm thử MQTTX / MQTT Explorer.
- `lab3-mobile-app/` – Toàn bộ mã nguồn dự án React Native (Expo), tách rõ `src/constants/`, `src/models/`, `src/services/`, `src/components/`, `src/screens/`.

---

## 3. Quy chuẩn mã nguồn theo từng phần

### 3.1. Firmware ESP32 C++ OOP (`lab1-esp32/`)
- Tách module thành các file `.h` hướng đối tượng tương thích hoàn toàn với trình biên dịch Arduino/Wokwi, đặt `#pragma once` / include guard đầy đủ.
- `sketch.ino` chỉ giữ `SmartGardenController garden;` và gọi `garden.begin()` / `garden.loop()`.
- Không dùng `delay()` dài trong vòng lặp; dùng `millis()` cho đọc cảm biến, publish telemetry, cập nhật OLED và reconnect WiFi/MQTT.
- Dùng `WiFiClientSecure` + `PubSubClient` qua TLS `:8883` với chứng chỉ `ROOT_CA` và đồng bộ NTP.
- Cấu hình **LWT** trong `PubSubClient::connect(...)` cho topic `smartgarden/status` với payload `"OFFLINE"`, `willQos = 1`, `willRetain = true`; ngay khi kết nối thành công publish `"ONLINE"` với `retain = true`.
- Toàn bộ 4 topic `.../state` (`pump/state`, `growlight/state`, `roof/state`, `mode/state`) publish ở `QoS 0` với `retain = true` (phù hợp `PubSubClient::publish()`).
- Các topic lệnh (`pump/set`, `growlight/set`, `mode/set`, `threshold/soil`) được ESP32 subscribe với `QoS 1`.

### 3.2. Cấu hình Broker & Bảo mật (`lab2-broker/`)
- Tách biệt 2 tài khoản `esp32` và `mobile_app` theo nguyên tắc Whitelist ACL (`Allow` cụ thể từng topic ở trên, `All Users -> Deny #` ở cuối).
- Tài liệu hóa đầy đủ 14 topic (bao gồm `smartgarden/light` và `smartgarden/status`), port (`8883` TLS, `8084` WSS `/mqtt`), QoS, Retain và LWT.

### 3.3. Ứng dụng React Native (`lab3-mobile-app/`)
- Mọi giao tiếp MQTT phải đi qua `src/services/MqttClientService.js` (không gọi trực tiếp thư viện MQTT trong `screens/` hay `components/`).
- Hiển thị trạng thái thiết bị theo Single Source of Truth từ các topic `.../state` (Retain), không tự ý khóa cứng nút điều khiển vì trạng thái LWT `OFFLINE` để tránh gián đoạn khi demo trực tiếp.
- Kiểm tra hợp lệ toàn bộ input người dùng trước khi publish (`QoS 1`).

---

## 4. Quy trình làm việc theo chặng (Phase-Gate)
- Thực hiện Chặng 1 (Cập nhật Spec + Broker docs + Xây mới hoàn toàn Lab 1 ESP32 C++ OOP) $\rightarrow$ **Dừng chờ người dùng test thực tế trên Wokwi** $\rightarrow$ Chặng 2 (Xây mới Lab 3 React Native App v2.0) $\rightarrow$ Báo cáo & Slide.
- Không tự ý đánh dấu hoàn thành kiểm thử khi chưa chạy hoặc chưa xác minh kết quả thực tế.
