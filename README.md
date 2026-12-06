# Smart Garden IoT v2.0 – Giám sát & Điều khiển Vườn thông minh (OOP)

Đồ án học phần **Lập trình di động 2** – Khoa Công nghệ Thông tin, Trường Đại học Đông Á (HK1, 2026–2027).

| Thông tin | Chi tiết |
|---|---|
| **Sinh viên thực hiện** | Phan Trần Xuân Huy – MSSV: `105341` – Lớp: `ST23D` – Nhóm: `6` |
| **Giảng viên chấm** | Tạ Quốc Ý |
| **Phiếu chấm đối chiếu** | `Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx` (Lab 3: **60%** · Lab 2: **20%** · Lab 1: **20%**) |
| **Wokwi Simulation** | https://wokwi.com/projects/482624219253073921 |

---

## 1. Tổng quan dự án

**Smart Garden v2.0** là hệ thống IoT giám sát môi trường vườn cây và tự động hóa chăm sóc theo thời gian thực dựa trên kiến trúc **tối giản không Backend riêng**:

```text
┌──────────────────────────┐        MQTTS (TLS :8883)        ┌──────────────────────────────┐
│  ESP32 (Wokwi Simulator) │ <─────────────────────────────> │   EMQX Cloud Serverless      │
│  C++ OOP · 9 linh kiện   │          User: esp32            │   Auth + Whitelist ACL       │
└──────────────────────────┘                                 │   TLS/WSS + Retain Messages  │
                                                             └──────────────┬───────────────┘
                                                                            │
                                                       MQTT over WSS (:8084/mqtt)
                                                             User: mobile_app
                                                                            ▼
                                                             ┌──────────────────────────────┐
                                                             │  React Native App (Expo)     │
                                                             │  Hybrid OOP · 3 màn hình     │
                                                             └──────────────────────────────┘
```

---

## 2. Những gì đã hoàn thiện & Tính năng nổi bật

### 2.1. Phần cứng giả lập Wokwi – 9 linh kiện (`lab1-esp32/`)
Hệ thống giữ gọn **9 linh kiện** trong `lab1-esp32/diagram.json`:

| STT | Linh kiện Wokwi | Chân ESP32 | Vai trò trong Smart Garden v2.0 |
|---:|---|---|---|
| 1 | **ESP32 DevKit C v4** | — | Vi điều khiển trung tâm, WiFi (`Wokwi-GUEST`) + TLS `:8883` |
| 2 | **DHT22** (`dht1`) | `GPIO 26` | Đo nhiệt độ (`°C`) & độ ẩm không khí (`%`) |
| 3 | **Potentiometer** (`pot1`) | `GPIO 34` (ADC1) | Giả lập cảm biến độ ẩm đất (`0–100%`) |
| 4 | **HC-SR04** (`ultrasonic1`) | `TRIG 5`, `ECHO 18` | Giả lập cảm biến mực nước bồn (`10cm=100%` $\rightarrow$ `100cm=0%`) |
| 5 | **LDR (`wokwi-photoresistor-sensor`)** (`ldr1`) | `AO -> GPIO 35` (ADC1) | Cảm biến cường độ ánh sáng (`0–100%`, `AO` tỉ lệ nghịch lux) |
| 6 | **Relay** (`relay1`) | `GPIO 12` | Điều khiển máy bơm nước tưới cây (`ON`/`OFF`) |
| 7 | **LED** (`led1`) | `GPIO 2` | Giả lập đèn quang hợp (`Grow Light`) |
| 8 | **Servo** (`servo1`) | `GPIO 13` | Đóng/mở mái che nắng (`0° OPEN`, `90° CLOSED`) |
| 9 | **OLED SSD1306** (`oled1`) | `SDA 21`, `SCL 22` (`0x3C`) | Hiển thị tại chỗ WiFi, MQTT, Mode, 5 cảm biến & trạng thái thiết bị |

### 2.2. Kiến trúc C++ OOP cho ESP32 (`lab1-esp32/`)
Toàn bộ firmware được tách thành **6 lớp OOP độc lập** (header-only `.h` tương thích 100% trình biên dịch Wokwi/Arduino) và vòng lặp non-blocking dùng `millis()`:
- **`Config.h`**: Tập trung hằng số GPIO, WiFi, EMQX Cloud, chứng chỉ `ROOT_CA` (DigiCert Global Root G2), 14 topic `smartgarden/#`, ngưỡng Hysteresis và `MQTT_KEEPALIVE_SEC = 120`, `MQTT_BUFFER_SIZE = 512`.
- **`SensorManager.h`**: Đọc DHT22, Potentiometer, HC-SR04 và LDR (`ADC 12-bit`), đóng gói vào struct `SensorData`.
- **`ActuatorManager.h`**: Đóng gói Relay, LED, Servo và **khóa bảo vệ phần cứng bơm (`water_level <= 15%`)** ngay bên trong lớp.
- **`DisplayManager.h`**: Chuyên trách vẽ 5 dòng thông số cảm biến + trạng thái mạng/chế độ/thiết bị lên OLED 128×64.
- **`MqttManager.h`**: Đóng gói WiFi auto-reconnect, đồng bộ NTP cho TLS, `WiFiClientSecure` (`setHandshakeTimeout(30)`), `PubSubClient`, chẩn đoán lỗi kết nối, đăng ký **LWT (`smartgarden/status = "OFFLINE"`, `willQos = 1`, `willRetain = true`)**, publish `"ONLINE"` (`Retain`) khi kết nối thành công và subscribe 4 topic điều khiển ở `QoS 1`.
- **`SmartGardenController.h`**: Điều phối trung tâm chạy logic `AUTO` / `MANUAL`, Hysteresis và cập nhật đồng bộ các topic `.../state` (`Retain = true`).
- **`sketch.ino`**: Gọn 15 dòng, chỉ khởi tạo `SmartGardenController garden;` và gọi `garden.begin()` / `garden.loop()`.

### 2.3. Bảo mật EMQX Cloud Serverless (`lab2-broker/`)
- **Broker:** `w1e6b610.ala.asia-southeast1.emqxsl.com` (AWS Singapore).
- **Mã hóa bắt buộc:** MQTTS TLS cổng **`8883`** (ESP32, MQTTX, MQTT Explorer) và WSS cổng **`8084`**, path `/mqtt` (React Native App). Các cổng không mã hóa (`1883`, `8083`) bị khóa mặc định.
- **Tách 2 tài khoản & Whitelist ACL (14 topic `smartgarden/#`):**
  - `esp32`: chỉ được `Publish` 5 telemetry (`temperature`, `humidity`, `soil`, `water_level`, `light` ở `QoS 0`) + 4 state (`pump/state`, `growlight/state`, `roof/state`, `mode/state` ở `QoS 0`, `Retain = true`) + `status` (`Retain = true`), và `Subscribe` 4 topic lệnh (`QoS 1`).
  - `mobile_app`: chỉ được `Subscribe` 10 topic dữ liệu/trạng thái trên và `Publish` 4 topic lệnh (`pump/set`, `growlight/set`, `mode/set`, `threshold/soil` ở `QoS 1`).
  - **`All Users -> Deny #`** ở cuối bảng ACL để chặn toàn bộ thao tác sai quyền.
- **Cơ chế LWT & `smartgarden/status`:** `MqttManager.h` đăng ký LWT `"OFFLINE"` (`willQos = 1`, `willRetain = true`) và gửi `"ONLINE"` (`Retain`) khi kết nối thành công. Ứng dụng React Native subscribe `smartgarden/status` (`QoS 1`) để hiển thị trạng thái `ESP32 Online`/`ESP32 Offline` trên màn hình **Vườn cây** và **Hệ thống** (chỉ hiển thị thông tin, **không khóa cứng nút điều khiển** để tránh gián đoạn khi thuyết trình).

### 2.4. Logic vận hành thông minh & An toàn v2.0
- **Khóa bảo vệ phần cứng máy bơm (ưu tiên tuyệt đối ở cả `AUTO` và `MANUAL`):** Khi `water_level <= 15%`, `ActuatorManager` lập tức ngắt Relay (`OFF`), chặn mọi lệnh bật bơm và phát `smartgarden/pump/state = "OFF"` (`Retain`).
- **Hysteresis Máy bơm (chế độ `AUTO`):** Bật khi `soil < soilThreshold` (mặc định `30%`) và `water_level > 15%`; chỉ tắt khi `soil >= min(soilThreshold + 15, 100)` (`45%`) hoặc `water_level <= 15%`.
- **Hysteresis Mái che nắng (luôn tự động bảo vệ):** Đóng `90°` (`CLOSED`) khi `temp >= 32.0°C`, mở `0°` (`OPEN`) khi `temp <= 30.0°C` (vùng trễ `2°C` chống rung Servo).
- **Hysteresis Đèn quang hợp (chế độ `AUTO`):** Tự bật khi `light < 30%`, tự tắt khi `light >= 45%`; khi chuyển sang `MANUAL` có thể bật/tắt thủ công qua `smartgarden/growlight/set`.

### 2.5. Kiến trúc Hybrid OOP & Giao diện *Botanical Studio* (`lab3-mobile-app/`)
- **Tầng Model OOP (`src/models/`):**
  - `GardenState.js`: Đóng gói 5 cảm biến, 4 trạng thái thiết bị/chế độ, `demoMode`, `activeEvent` và các getter nghiệp vụ (`isWaterCritical`, `isAutoMode`, `canControlDevice`, `canTogglePump`, `canToggleGrowlight`).
  - `ThresholdPolicy.js`: Đóng gói quy tắc validation ngưỡng độ ẩm đất `0–100%` (chặn rỗng, chữ, số âm, số thập phân, `> 100`) và tính ngưỡng tắt Hysteresis `min(threshold + 15, 100)`.
  - `DemoSimulator.js`: Mô phỏng logic `AUTO`, Hysteresis và khóa an toàn ngay trên App với 5 kịch bản nhanh và các nút tăng/giảm `-` / `+` để demo mượt mà khi thuyết trình.
- **Tầng Service OOP (`src/services/`):**
  - `MqttClientService.js`: Singleton dùng `paho-mqtt` (JS thuần tương thích **Expo Go** & **Web**) kết nối `wss://.../mqtt:8084`, tự động reconnect mỗi `5s`, subscribe 10 topic, publish lệnh `QoS 1`, phát sự kiện Popup khi thiết bị kích hoạt và lưu Live Log tối đa 80 bản tin.
- **3 màn hình Bottom Tab (`src/screens/`) & Popup tự động:**
  - **`HomeScreen.js`**: Hero Canopy tối màu tích hợp công tắc **Chế độ Demo**, Segmented `AUTO`/`MANUAL`, lưới 5 thẻ cảm biến kèm thanh đo ngưỡng trực quan, nút gạt thiết bị dạng Pill `BẬT`/`TẮT` và **Popup Modal (`EventPopupModal`)** tự bật thông báo khi Bơm/Đèn/Mái che kích hoạt hoặc khóa nước `<= 15%`.
  - **`SettingsScreen.js`**: Biểu đồ trực quan 3 vùng Hysteresis (Bật / Vùng trễ / Tắt), nhập ngưỡng độ ẩm đất `0–100%` qua `ThresholdPolicy` và chọn nhanh (`20%`, `30%`, `45%`, `60%`).
  - **`ConnectionScreen.js`**: Thông số WSS, nút **Kết nối lại** / **Ngắt kết nối**, công tắc **Tự động kết nối lại** và **Live MQTT Console** nền tối (`SUB`/`PUB`/`DEMO`/`SYS`/`ERR`).

---

## 3. Cấu trúc thư mục dự án

```text
SmartGarden/
├── .gitignore
├── AGENTS.md                                       # Quy ước kỹ thuật & ranh giới dự án v2.0
├── Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx    # Phiếu chấm chuẩn của học phần
├── README.md                                       # Tài liệu tổng quan & hướng dẫn vận hành
├── docs/
│   └── SPEC.md                                     # Đặc tả kỹ thuật chi tiết v2.0 (14 topic, 9 linh kiện)
├── lab1-esp32/                                     # Phần C (20%): Firmware ESP32 C++ OOP trên Wokwi
│   ├── Config.h
│   ├── SensorManager.h
│   ├── ActuatorManager.h
│   ├── DisplayManager.h
│   ├── MqttManager.h
│   ├── SmartGardenController.h
│   ├── sketch.ino
│   ├── diagram.json
│   ├── libraries.txt
│   ├── README.md
│   └── evidence/                                   # 3 ảnh minh chứng Wokwi chạy thật
├── lab2-broker/                                    # Phần B (20%): EMQX Cloud, ACL & Kịch bản test
│   ├── README.md
│   ├── broker-config.template.json
│   ├── TEST_SCENARIOS.md
│   ├── verify-broker.mjs                           # Script kiểm thử tự động 5/5 PASS
│   ├── test-results.log                            # Nhật ký kiểm thử thật trên EMQX Cloud
│   └── evidence/                                   # 7 ảnh minh chứng EMQX Console & MQTT Console
└── lab3-mobile-app/                                # Phần A (60%): Ứng dụng React Native (Expo SDK 58)
    ├── App.js
    ├── app.json
    ├── package.json
    ├── README.md
    ├── evidence/                                   # 8 ảnh minh chứng giao diện & tính năng App
    └── src/
        ├── constants/
        │   ├── mqttConfig.js
        │   └── theme.js
        ├── models/
        │   ├── DemoSimulator.js
        │   ├── GardenState.js
        │   └── ThresholdPolicy.js
        ├── services/
        │   └── MqttClientService.js
        ├── components/
        │   ├── ConnectionBanner.js
        │   ├── DemoControlPanel.js
        │   ├── DeviceControlCard.js
        │   ├── EventPopupModal.js
        │   ├── SensorCard.js
        │   └── WaterAlertBanner.js
        └── screens/
            ├── HomeScreen.js
            ├── SettingsScreen.js
            └── ConnectionScreen.js
```

---

## 4. Hướng dẫn cài đặt & vận hành từ A–Z

### Bước 1: Cấu hình Cloud MQTT Broker (EMQX Cloud Serverless)
1. Đăng nhập **EMQX Cloud** $\rightarrow$ tạo Deployment gói **Serverless** (khuyến nghị Region **Singapore `ap-southeast-1`**).
2. Tại **Access Control $\rightarrow$ Client Authentication**, tạo 2 tài khoản riêng: `esp32` (mật khẩu `esp32`) và `mobile_app` (mật khẩu `mobile_app`).
3. Tại **Access Control $\rightarrow$ Authorization (ACL)**, nhập **28 rule `Allow`** theo bảng trong [lab2-broker/README.md](lab2-broker/README.md) và đặt rule **`All Users | Publish & Subscribe | Deny | #`** ở dòng cuối cùng.
4. Kiểm tra lại cấu hình mẫu trong [lab2-broker/broker-config.template.json](lab2-broker/broker-config.template.json).

### Bước 2: Chạy mô phỏng ESP32 trên Wokwi
1. Mở project Wokwi: https://wokwi.com/projects/482624219253073921
2. Cập nhật tab `diagram.json` từ [lab1-esp32/diagram.json](lab1-esp32/diagram.json) và `libraries.txt` từ [lab1-esp32/libraries.txt](lab1-esp32/libraries.txt).
3. Tạo lần lượt **6 tab file `.h`** trên Wokwi (`Config.h`, `SensorManager.h`, `ActuatorManager.h`, `DisplayManager.h`, `MqttManager.h`, `SmartGardenController.h`) và copy nội dung từ `lab1-esp32/`.
4. Dán nội dung [lab1-esp32/sketch.ino](lab1-esp32/sketch.ino) vào tab `sketch.ino`.
5. File [lab1-esp32/Config.h](lab1-esp32/Config.h) đã điền sẵn thông số tài khoản ESP32 (`MQTT_HOST = "w1e6b610.ala.asia-southeast1.emqxsl.com"`, `MQTT_PORT = 8883`, `MQTT_USER = "esp32"`, `MQTT_PASSWORD = "esp32"`), còn tài khoản App (`username: "mobile_app"`, `password: "mobile_app"`, WSS `:8084/mqtt`) đã điền sẵn tại [lab3-mobile-app/src/constants/mqttConfig.js](lab3-mobile-app/src/constants/mqttConfig.js). Chỉ cần sửa lại nếu bạn tạo Deployment EMQX mới.
6. Nhấn **Start Simulation** và quan sát Serial Monitor hiện `[MQTT] EMQX MQTT CONNECTED!`.

### Bước 3: Cài đặt & chạy App React Native (Expo)
*(Yêu cầu máy tính đã cài Node.js LTS; điện thoại Android cài ứng dụng **Expo Go**.)*

```bash
cd lab3-mobile-app
npm install
npx expo start
```

- **Chạy trên điện thoại Android:** Mở **Expo Go** $\rightarrow$ quét mã QR hiện trên terminal *(điện thoại và máy tính dùng chung WiFi; nếu khác mạng có thể chạy `npx expo start --tunnel`)*.
- **Chạy trên trình duyệt Web:** Nhấn phím **`w`** trong terminal sau khi `npx expo start` chạy, hoặc chạy `npx expo start --web`.
- File [lab3-mobile-app/src/constants/mqttConfig.js](lab3-mobile-app/src/constants/mqttConfig.js) đã điền sẵn `MQTT_BROKER_CONFIG` (`host: "w1e6b610.ala.asia-southeast1.emqxsl.com"`, `port: 8084`, `path: "/mqtt"`, `username: "mobile_app"`, `password: "mobile_app"`). Chỉ sửa lại khi bạn đổi sang Broker mới.

---

## 5. Hướng dẫn sử dụng & Kịch bản kiểm thử nhanh

| STT | Kịch bản kiểm thử | Thao tác thực hiện | Kết quả mong đợi |
|---:|---|---|---|
| 1 | **Giám sát 5 cảm biến thời gian thực** | Chạy Wokwi + mở tab **Trang chủ** trên App | 5 thẻ (`Nhiệt độ`, `Độ ẩm KK`, `Độ ẩm đất`, `Mực nước`, `Ánh sáng`) cập nhật mỗi `2s` khớp với màn hình OLED trên Wokwi. |
| 2 | **Logic `AUTO` + Hysteresis Bơm** | Đặt `AUTO`, kéo Potentiometer giảm độ ẩm đất `< 30%` (nước `> 15%`), rồi tăng dần qua `35%` lên `>= 45%` | `< 30%` bơm `ON`; ở `35%` bơm **vẫn giữ `ON`**; đạt `>= 45%` bơm mới chuyển `OFF`. |
| 3 | **Hysteresis Mái che & Đèn** | Kéo DHT22 `>= 32°C` $\rightarrow$ giảm về `31°C` $\rightarrow$ `<= 30°C`. Kéo LDR tối (`< 30%`) $\rightarrow$ sáng (`>= 45%`) | Mái che đóng `90°` ở `>= 32°C`, giữ nguyên ở `31°C`, mở `0°` ở `<= 30°C`. Ở `AUTO`, đèn tự bật `< 30%` và tắt `>= 45%`. |
| 4 | **Khóa an toàn bơm `<= 15%`** | Kéo HC-SR04 ra xa `>= 87cm` (mực nước `<= 15%`) ở cả `AUTO` và `MANUAL` | ESP32 ngắt Relay ngay, gửi `pump/state = "OFF"`; App hiện banner cảnh báo đỏ và khóa nút bật bơm. |
| 5 | **Validation & Đổi ngưỡng (`Settings`)** | Vào tab **Cài đặt**, nhập `""`, `"abc"`, `"-5"`, `"101"` rồi nhập `"40"` và bấm Lưu | Các giá trị sai bị báo lỗi đỏ tại chỗ và chặn gửi; `"40"` publish `QoS 1` thành công và cập nhật dải Hysteresis thành `< 40% / >= 55%`. |
| 6 | **Mất kết nối Broker & Auto-Reconnect** | Vào tab **Kết nối** $\rightarrow$ bấm **Ngắt kết nối** (hoặc tắt WiFi điện thoại) rồi bấm **Kết nối lại** | Khi mất kết nối Broker, banner chuyển đỏ và toàn bộ nút điều khiển trên App bị khóa; khi kết nối lại nhận ngay trạng thái `Retain` mới nhất. |
| 7 | **Kiểm thử Retain, ACL & LWT (Lab 2)** | Dùng **MQTTX / MQTT Explorer** theo [lab2-broker/TEST_SCENARIOS.md](lab2-broker/TEST_SCENARIOS.md) và test bấm **Stop Simulation** trên Wokwi | Client mới subscribe nhận ngay gói `Retained`; publish chéo quyền (`mobile_app` gửi `temperature`) bị Broker từ chối; khi ngắt ESP32 đột ngột trên Wokwi, Broker tự phát `"OFFLINE"` (`Retain`) lên `smartgarden/status` và App cập nhật nhãn `ESP32 Offline`. |
