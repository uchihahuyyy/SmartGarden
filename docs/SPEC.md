# ĐẶC TẢ KỸ THUẬT ĐỒ ÁN v2.0 (OOP & FULL AUTOMATION)
**Đề tài:** Xây dựng ứng dụng di động giám sát và điều khiển vườn thông minh (Smart Garden) sử dụng React Native, MQTT và ESP32

---

## 1. Thông tin hành chính & Nguồn đối chiếu
- **Trường:** Trường Đại học Đông Á – Khoa Công nghệ Thông tin
- **Học phần:** Lập trình di động 2 (Học kỳ 1 – Năm học 2026 – 2027)
- **Sinh viên thực hiện:** Phan Trần Xuân Huy – MSSV: `105341` – Lớp: `ST23D` – Nhóm: `6`
- **Giảng viên chấm:** Tạ Quốc Ý
- **Tài liệu chấm điểm chuẩn:** `Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx`
- **Cloud MQTT Broker:** `w1e6b610.ala.asia-southeast1.emqxsl.com` (EMQX Cloud Serverless – MQTTS `:8883`, WSS `:8084/mqtt`)

---

## 2. Ma trận bám sát 100% Phiếu chấm điểm (`v3`)

Tổng điểm **10,0đ**: **Lab 3 (60% / 6,0đ) – Lab 2 (20% / 2,0đ) – Lab 1 (20% / 2,0đ)**.

### Phần A – Ứng dụng Di động React Native (Lab 3 – 60% – 6,0đ)
| Mã | Tiêu chí | Điểm | Đáp ứng ở phiên bản v2.0 |
|---|---|---:|---|
| **A1** | Giao diện & UX | 1,0 | 3 màn hình Bottom Tab nhất quán (`Trang chủ`, `Cài đặt`, `Kết nối`), hiển thị 5 cảm biến + trạng thái kết nối WSS + cảnh báo khóa bơm. |
| **A2** | Kết nối Broker & truyền nhận | 1,0 | Kết nối WSS (`8084/mqtt`) user `mobile_app`; subscribe 10 topic (5 cảm biến + 4 state retain + `smartgarden/status`), publish 4 topic lệnh ở `QoS 1`. |
| **A3** | Hiển thị dữ liệu & điều khiển | 1,5 | Real-time nhiệt độ, độ ẩm KK, độ ẩm đất, ánh sáng, mực nước; điều khiển Bơm/Đèn/Mode đồng bộ 2 chiều qua `.../state` (Retain). |
| **A4** | Chất lượng mã nguồn | 1,0 | Tách module `constants/`, `models/`, `services/`, `components/`, `screens/`, chú thích đầy đủ. |
| **A5** | Xử lý lỗi & độ ổn định | 0,5 | Auto-reconnect WSS, khóa nút khi App mất kết nối Broker, khóa nút Bơm khi `AUTO` hoặc `water_level <= 15%`, validate ngưỡng đất `0–100`. |
| **A6** | Báo cáo phần ứng dụng | 0,5 | Mô tả kiến trúc App, luồng dữ liệu MQTT, minh họa & kết quả test. |
| **A7** | Slide phần ứng dụng | 0,5 | Slide súc tích, trọng tâm demo thực tế. |

### Phần B – Server / MQTT Broker (Lab 2 – 20% – 2,0đ)
| Mã | Tiêu chí | Điểm | Đáp ứng ở phiên bản v2.0 |
|---|---|---:|---|
| **B1** | Cài đặt & cấu hình Broker | 0,5 | EMQX Cloud Serverless (`8883` MQTTS, `8084` WSS `/mqtt`), lưu mẫu cấu hình tại `lab2-broker/`. |
| **B2** | Hoạt động Broker | 0,5 | Pub/Sub đa client, QoS `0`/`1`, `Retain` cho `.../state` & `status`, kiểm chứng cơ chế **LWT** (`smartgarden/status`). |
| **B3** | Bảo mật & phân quyền | 0,4 | Mã hóa TLS/WSS, 2 tài khoản `esp32` & `mobile_app`, Whitelist ACL 14 topic + `All Users Deny #`. |
| **B4** | Kiểm thử & minh chứng | 0,2 | Kịch bản test MQTTX / MQTT Explorer gồm cả LWT & `smartgarden/light`. |
| **B5** | Báo cáo phần Server | 0,2 | Nội dung kiến trúc Broker, ACL, kết quả test. |
| **B6** | Slide phần Server | 0,2 | Slide tóm tắt Broker, TLS/ACL, LWT & minh chứng. |

### Phần C – ESP32 Giả lập Wokwi (Lab 1 – 20% – 2,0đ)
| Mã | Tiêu chí | Điểm | Đáp ứng ở phiên bản v2.0 |
|---|---|---:|---|
| **C1** | Thiết kế phần cứng | 0,4 | **9 linh kiện chuẩn Wokwi** (`ESP32`, `DHT22`, `Potentiometer`, `HC-SR04`, `LDR`, `Relay`, `LED`, `Servo`, `OLED SSD1306`) trong `diagram.json`. |
| **C2** | Đọc cảm biến & điều khiển | 0,5 | Đọc 5 đại lượng (Temp, Hum, Soil, Water, Light); chạy logic **Hysteresis** cho Bơm, Mái che, Đèn quang hợp + khóa an toàn bơm `<= 15%` trong `ActuatorManager`. |
| **C3** | Kết nối WiFi & Broker | 0,5 | `MqttManager` đóng gói WiFi, NTP, TLS `8883`, LWT (`smartgarden/status`), publish telemetry/state & subscribe `QoS 1`. |
| **C4** | Chất lượng mã nguồn OOP & xử lý lỗi | 0,2 | Kiến trúc C++ OOP tách 6 file `.h` (`Config`, `SensorManager`, `ActuatorManager`, `DisplayManager`, `MqttManager`, `SmartGardenController`) + `sketch.ino` gọn sạch, non-blocking `millis()`. |
| **C5** | Báo cáo phần ESP32 | 0,2 | Sơ đồ phần cứng 9 linh kiện, sơ đồ lớp OOP, lưu đồ Hysteresis. |
| **C6** | Slide phần ESP32 | 0,2 | Slide tóm tắt kiến trúc OOP, cảm biến LDR & kết quả Wokwi. |

---

## 3. Kiến trúc hệ thống tối giản

```mermaid
flowchart LR
    ESP["ESP32 C++ OOP trên Wokwi<br/>(9 linh kiện + LWT)<br/>User: esp32"]
    BROKER["EMQX Cloud Serverless<br/>w1e6b610.ala.asia-southeast1.emqxsl.com<br/>Auth + Whitelist ACL + Retain + LWT"]
    APP["App React Native (Expo)<br/>User: mobile_app"]
    TOOL["MQTTX / MQTT Explorer<br/>(Kiểm thử Lab 2)"]

    ESP <-->|"MQTTS (TLS) - Port 8883"| BROKER
    BROKER <-->|"MQTT over WSS - Port 8084/mqtt"| APP
    BROKER <-->|"MQTTS / WSS"| TOOL
```

---

## 4. Đặc tả Phần cứng Wokwi (9 linh kiện – Lab 1)

| STT | Linh kiện Wokwi | Chân ESP32 | Vai trò Smart Garden | Ghi chú kỹ thuật |
|---:|---|---|---|---|
| 1 | **ESP32 DevKit v1** | — | Vi điều khiển trung tâm | WiFi `Wokwi-GUEST` + TLS `:8883` |
| 2 | **DHT22** | `GPIO 26` | Nhiệt độ (`°C`) & Độ ẩm KK (`%`) | Mái che Hysteresis `32°C / 30°C` |
| 3 | **Potentiometer** | `GPIO 34` (ADC) | Giả lập Độ ẩm đất (`0–100%`) | ADC `0..4095` $\rightarrow$ `0..100%` |
| 4 | **HC-SR04** | `TRIG 5`, `ECHO 18` | Giả lập Mực nước bồn (`0–100%`) | `<= 15%` khóa bảo vệ bơm |
| 5 | **LDR (`wokwi-photoresistor-sensor`)** | `AO -> GPIO 35`, `VCC -> 3V3`, `GND -> GND` | Cảm biến cường độ ánh sáng (`0–100%`) | `AO` tỉ lệ nghịch lux: ADC `4095..0` $\rightarrow$ `0..100%` |
| 6 | **Relay (`wokwi-relay-module`)** | `GPIO 12` | Điều khiển Máy bơm nước | Chịu khóa an toàn trong `ActuatorManager` |
| 7 | **LED (`wokwi-led`)** | `GPIO 2` | Đèn quang hợp (`Grow Light`) | AUTO theo ánh sáng (`30% / 45%`) hoặc MANUAL |
| 8 | **Servo (`wokwi-servo`)** | `GPIO 13` | Mái che nắng (`0° OPEN` / `90° CLOSED`) | Hysteresis nhiệt độ `>= 32°C` / `<= 30°C` |
| 9 | **OLED SSD1306** | `SDA 21`, `SCL 22` (`0x3C`) | Hiển thị tại chỗ 128×64 I2C | Đủ Temp, Hum, Soil, Light, Water, Mode, P/L/R |

---

## 5. Đặc tả 14 Topic MQTT, QoS, Retain, LWT & ACL (Lab 2)

### 5.1. Danh sách 14 Topic chuẩn hóa (`smartgarden/#`)

#### Nhóm 1: ESP32 Publish $\rightarrow$ App Subscribe (10 topics)
| Topic | Loại | Payload hợp lệ | QoS | Retain | Ghi chú |
|---|---|---|---:|:---:|---|
| `smartgarden/temperature` | Telemetry | Số thực (VD: `"28.5"`) | `0` | `false` | Chu kỳ 2s |
| `smartgarden/humidity` | Telemetry | Số thực (VD: `"65.0"`) | `0` | `false` | Chu kỳ 2s |
| `smartgarden/soil` | Telemetry | Số nguyên `0..100` | `0` | `false` | Chu kỳ 2s |
| `smartgarden/water_level` | Telemetry | Số nguyên `0..100` | `0` | `false` | Chu kỳ 2s |
| **`smartgarden/light`** | Telemetry | Số nguyên `0..100` | `0` | `false` | Cường độ ánh sáng `%` từ LDR (chu kỳ 2s) |
| `smartgarden/pump/state` | State | `"ON"` \| `"OFF"` | `0` | **`true`** | Khởi động, reconnect hoặc đổi trạng thái |
| `smartgarden/growlight/state` | State | `"ON"` \| `"OFF"` | `0` | **`true`** | Khởi động, reconnect hoặc đổi trạng thái |
| `smartgarden/roof/state` | State | `"OPEN"` \| `"CLOSED"` | `0` | **`true`** | `OPEN`=`0°`, `CLOSED`=`90°` |
| `smartgarden/mode/state` | State | `"AUTO"` \| `"MANUAL"` | `0` | **`true`** | Chế độ vận hành hiện tại |
| **`smartgarden/status`** | LWT / Presence | `"ONLINE"` \| `"OFFLINE"` | LWT `1` / Pub `0` | **`true`** | `connect()` đăng ký LWT `"OFFLINE"` (`willQos=1, willRetain=true`); vừa kết nối xong ESP32 publish `"ONLINE"` (`retain=true`). App subscribe `QoS 1`. |

#### Nhóm 2: App Publish (`QoS 1`) $\rightarrow$ ESP32 Subscribe (`QoS 1`) (4 topics)
| Topic | Mục đích | Payload hợp lệ | QoS | Retain | Hành vi trên ESP32 |
|---|---|---|---:|:---:|---|
| `smartgarden/pump/set` | Bật/tắt máy bơm | `"ON"` \| `"OFF"` | `1` | `false` | Chỉ nhận khi `MANUAL`. Nếu `water_level <= 15%`, khóa phần cứng từ chối bật & gửi lại `"OFF"`. |
| `smartgarden/growlight/set` | Bật/tắt đèn quang hợp | `"ON"` \| `"OFF"` | `1` | `false` | Chỉ nhận điều khiển thủ công khi ở chế độ `MANUAL` (tránh xung đột với logic tự động ánh sáng ở `AUTO`). |
| `smartgarden/mode/set` | Chuyển chế độ | `"AUTO"` \| `"MANUAL"` | `1` | `false` | Đổi chế độ, chạy lại tự động ngay nếu sang `AUTO` và publish `mode/state`. |
| `smartgarden/threshold/soil` | Cài ngưỡng độ ẩm đất | Số nguyên `"0"`..`"100"` | `1` | `false` | Kiểm tra hợp lệ `0..100`, cập nhật `soilThreshold`. |

### 5.2. Ma trận phân quyền ACL (EMQX Cloud Serverless)
- **`esp32`**:
  - **Allow Publish (10 topics):** `temperature`, `humidity`, `soil`, `water_level`, `light`, `pump/state`, `growlight/state`, `roof/state`, `mode/state`, `status`.
  - **Allow Subscribe (4 topics):** `pump/set`, `growlight/set`, `mode/set`, `threshold/soil`.
- **`mobile_app`**:
  - **Allow Subscribe (10 topics):** `temperature`, `humidity`, `soil`, `water_level`, `light`, `pump/state`, `growlight/state`, `roof/state`, `mode/state`, `status`.
  - **Allow Publish (4 topics):** `pump/set`, `growlight/set`, `mode/set`, `threshold/soil`.
- **`All Users` (dòng cuối cùng):** **Deny `Publish & Subscribe` trên `#`**.

---

## 6. Logic nghiệp vụ & Hysteresis v2.0 trên ESP32

### 6.1. Khóa bảo vệ phần cứng máy bơm (Ưu tiên tuyệt đối – chạy ở cả `AUTO` và `MANUAL`)
- Đóng gói ngay trong `ActuatorManager::setPump(...)` và `ActuatorManager::enforcePumpSafety(waterLevel)`:
- Bất kỳ lúc nào `water_level <= 15%`: ép Relay `LOW` (`OFF`), từ chối mọi yêu cầu bật bơm ở cả `AUTO` và `MANUAL`, đồng thời phát hành `smartgarden/pump/state = "OFF"` (`retain = true`).

### 6.2. Mái che nắng tự động (Hysteresis nhiệt độ `2°C`)
- Nếu `temperature >= 32.0°C` $\rightarrow$ kéo mái che `90°` (`CLOSED`).
- Nếu `temperature <= 30.0°C` $\rightarrow$ mở mái che `0°` (`OPEN`).
- Trong khoảng `30.0°C < temperature < 32.0°C` $\rightarrow$ giữ nguyên trạng thái hiện tại để tránh Servo đóng/mở liên tục.

### 6.3. Chế độ `AUTO` (Hysteresis cho Bơm & Đèn quang hợp)
- **Máy bơm (khi `water_level > 15%`):**
  - Ngưỡng bật: `soil < soilThreshold` (mặc định `30%`) $\rightarrow$ Bật bơm (`ON`).
  - Ngưỡng tắt: `soil >= min(soilThreshold + 15, 100)` (mặc định `45%`) $\rightarrow$ Tắt bơm (`OFF`).
  - Trong dải trễ `soilThreshold <= soil < min(soilThreshold + 15, 100)` $\rightarrow$ giữ nguyên trạng thái hiện tại.
- **Đèn quang hợp:**
  - Nếu `light < 30%` $\rightarrow$ Bật đèn (`ON`).
  - Nếu `light >= 45%` $\rightarrow$ Tắt đèn (`OFF`).
  - Trong dải trễ `30% <= light < 45%` $\rightarrow$ giữ nguyên trạng thái hiện tại.

### 6.4. Chế độ `MANUAL`
- Người dùng bật/tắt **Máy bơm** (`smartgarden/pump/set`) và **Đèn quang hợp** (`smartgarden/growlight/set`) từ App.
- Máy bơm vẫn chịu khóa bảo vệ `water_level <= 15%`. Mái che tiếp tục tự bảo vệ theo nhiệt độ `32°C / 30°C`.

---

## 7. Kiến trúc C++ OOP (Lab 1) & Lộ trình v2.0

### Kiến trúc 6 lớp OOP trong `lab1-esp32/`
- `Config.h`: Cấu hình chân GPIO, thông số WiFi/EMQX, `ROOT_CA`, danh sách 14 topic, các ngưỡng & dải Hysteresis.
- `SensorManager.h`: Struct `SensorData` + class đọc DHT22, Potentiometer, HC-SR04, LDR (`AO` GPIO 35).
- `ActuatorManager.h`: Class đóng gói Relay, LED, Servo kèm khóa bảo vệ bơm nội tại `water_level <= 15%`.
- `DisplayManager.h`: Class điều khiển OLED SSD1306 128×64 hiển thị đầy đủ 5 thông số và trạng thái thiết bị.
- `MqttManager.h`: Class đóng gói WiFi, đồng bộ NTP, TLS `8883`, LWT (`smartgarden/status`), reconnect không `delay()`, Pub/Sub.
- `SmartGardenController.h`: Class điều phối trung tâm xử lý `AUTO` (Hysteresis), `MANUAL`, callback lệnh và chu kỳ `millis()`.
- `sketch.ino`: Chỉ khởi tạo `SmartGardenController` và gọi `begin()` / `loop()`.

### Lộ trình thực hiện v2.0
- **Chặng 1 (Hiện tại):** Cập nhật `SPEC.md`, `AGENTS.md`, `lab2-broker/` lên v2.0 và xây mới hoàn toàn `lab1-esp32/` theo C++ OOP + 9 linh kiện $\rightarrow$ **Dừng chờ test Wokwi**.
- **Chặng 2 (Tiếp theo):** Xây mới toàn bộ `lab3-mobile-app/` (Expo React Native v2.0) hỗ trợ cảm biến ánh sáng `smartgarden/light`, trạng thái ESP32 `ONLINE`/`OFFLINE` (`smartgarden/status` LWT), giao diện & logic đồng bộ v2.0.
- **Chặng 3 (Cuối):** Tổng hợp Báo cáo đồ án & Slide thuyết trình cho đủ 3 phần A, B, C theo `Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx`.
