# Smart Garden IoT – Giám sát & Điều khiển Vườn thông minh (OOP)

Đồ án học phần **Lập trình di động 2** – Khoa Công nghệ Thông tin, Trường Đại học Đông Á (HK1, 2026–2027).

| Thông tin | Chi tiết |
|---|---|
| **Tên đề tài** | Xây dựng ứng dụng di động giám sát và điều khiển vườn thông minh (Smart Garden) sử dụng React Native, MQTT và ESP32 |
| **Nhóm thực hiện** | Nhóm 6 – Lớp `ST23D` |
| **Giảng viên hướng dẫn** | ThS. Tạ Quốc Ý |
| **Wokwi Simulation** | https://wokwi.com/projects/482624219253073921 |
| **Cloud MQTT Broker** | `w1e6b610.ala.asia-southeast1.emqxsl.com` (EMQX Cloud Serverless · TLS `:8883` / WSS `:8084/mqtt`) |

---

## 1. Danh mục sản phẩm nộp (Truy cập nhanh)

| Hạng mục | Thư mục / Liên kết trực tiếp | Mô tả nội dung |
|---|---|---|
| **Bài lab 3 – Ứng dụng di động (React Native)** | [`lab3-mobile-app/`](lab3-mobile-app/) | Mã nguồn Hybrid OOP (Expo SDK 58), 3 tab thuần Việt, biểu đồ 16 mẫu trực tiếp, bộ lọc nhật ký MQTT & 8 ảnh minh chứng |
| **Bài lab 2 – Cloud MQTT Broker (EMQX)** | [`lab2-broker/`](lab2-broker/) | Tệp cấu hình mẫu, bảng 29 luật Whitelist ACL, kịch bản test, script tự động `verify-broker.mjs`, `test-results.log` (5/5 PASS) & 7 ảnh EMQX |
| **Bài lab 1 – ESP32 & Sơ đồ mạch (Wokwi)** | [`lab1-esp32/`](lab1-esp32/) · [Chạy Wokwi](https://wokwi.com/projects/482624219253073921) | Firmware 6 lớp C++ OOP, sơ đồ 9 linh kiện (`diagram.json`), thư viện (`libraries.txt`) & 3 ảnh minh chứng |
| **Báo cáo đồ án (Word / PDF)** | [`docs/bao-cao/`](docs/bao-cao/) | Báo cáo hoàn chỉnh 31 trang ([Word](docs/bao-cao/Bao_cao_do_an_Smart_Garden.docx) · [PDF](docs/bao-cao/Bao_cao_do_an_Smart_Garden.pdf)) |
| **Slide thuyết trình (PowerPoint / PDF)** | [`docs/slide/`](docs/slide/) | Bộ 13 Slide trình chiếu ([PowerPoint](docs/slide/Slide_thuyet_trinh_Smart_Garden.pptx) · [PDF](docs/slide/Slide_thuyet_trinh_Smart_Garden.pdf)) & [Kịch bản thuyết trình](docs/slide/Kich_ban_thuyet_trinh_Smart_Garden.docx) |
| **Sơ đồ thiết kế & Đặc tả kỹ thuật** | [`docs/diagrams/`](docs/diagrams/) · [`docs/SPEC.md`](docs/SPEC.md) | 4 sơ đồ thiết kế độ phân giải cao (Kiến trúc, Use Case, Lưu đồ Hysteresis, Biểu đồ lớp OOP) |
| **Phiếu chấm đồ án** | [`Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx`](Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx) | Phiếu chấm học phần đã điền đầy đủ thông tin và đường dẫn sản phẩm |

---

## 2. Kiến trúc tổng thể hệ thống

**Smart Garden** áp dụng kiến trúc IoT **tối giản không Backend riêng**, giao tiếp bảo mật trực tiếp theo thời gian thực (`< 1 giây`):

```text
┌──────────────────────────┐        MQTTS (TLS :8883)        ┌──────────────────────────────┐
│  ESP32 (Wokwi Simulator) │ <─────────────────────────────> │   EMQX Cloud Serverless      │
│  C++ OOP · 9 linh kiện   │          User: esp32            │   Auth + 29 Whitelist ACL    │
└──────────────────────────┘                                 │   TLS/WSS + Retain + LWT     │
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

## 3. Cấu trúc thư mục dự án

```text
SmartGarden/
├── README.md                                        # Tài liệu tổng quan & liên kết nộp sản phẩm
├── Phieu_cham_do_an_Lap_trinh_di_dong_2_v3.docx     # Phiếu chấm học phần đã điền đủ link nộp
├── .gitignore                                       # Bỏ qua node_modules/, giữ lại test-results.log
├── AGENTS.md                                        # Quy ước kỹ thuật & ranh giới dự án
│
├── lab1-esp32/                                      # Bài lab 1: Phần cứng & Firmware ESP32 C++ OOP
│   ├── Config.h                                     # Cấu hình GPIO, WiFi, EMQX TLS, ROOT_CA & 14 topic
│   ├── SensorManager.h                              # Đọc DHT22, độ ẩm đất, HC-SR04 & ánh sáng LDR
│   ├── ActuatorManager.h                            # Điều khiển Relay, LED, Servo & khóa bơm <= 15%
│   ├── DisplayManager.h                             # Hiển thị 5 thông số & cảnh báo trên OLED SSD1306
│   ├── MqttManager.h                                # WiFi, NTP, TLS :8883, LWT OFFLINE & auto-reconnect
│   ├── SmartGardenController.h                      # Điều phối non-blocking (millis) & thuật toán Hysteresis
│   ├── sketch.ino                                   # Điểm khởi chạy gọn 15 dòng
│   ├── diagram.json                                 # Sơ đồ mạch Wokwi đúng 9 linh kiện & 27 dây nối
│   ├── libraries.txt                                # Danh sách thư viện Arduino/Wokwi
│   ├── README.md                                    # Tài liệu hướng dẫn chạy Lab 1
│   └── evidence/                                    # 3 ảnh minh chứng Wokwi & Serial Monitor
│
├── lab2-broker/                                     # Bài lab 2: EMQX Cloud Serverless, ACL & Kiểm thử
│   ├── broker-config.template.json                  # Tệp cấu hình mẫu cổng TLS/WSS & 14 topic
│   ├── README.md                                    # Hướng dẫn cài đặt & bảng 29 luật Whitelist ACL
│   ├── TEST_SCENARIOS.md                            # 5 kịch bản kiểm thử giao thức MQTT
│   ├── verify-broker.mjs                            # Script kiểm thử tự động đa client (5/5 PASS)
│   ├── test-results.log                             # Nhật ký kiểm thử thực tế trên EMQX Cloud
│   └── evidence/                                    # 7 ảnh minh chứng EMQX Console & Nhật ký MQTT
│
├── lab3-mobile-app/                                 # Bài lab 3: Ứng dụng React Native (Expo SDK 58)
│   ├── App.js                                       # Thanh điều hướng Bottom Tab nổi & EventPopupModal
│   ├── index.js                                     # Điểm khởi chạy Expo
│   ├── app.json                                     # Cấu hình ứng dụng Expo
│   ├── package.json                                 # Khai báo thư viện (React Native, Paho MQTT, Icons)
│   ├── README.md                                    # Tài liệu hướng dẫn chạy Lab 3
│   ├── assets/                                      # Biểu tượng & màn hình khởi động ứng dụng
│   ├── evidence/                                    # 8 ảnh minh chứng giao diện & tính năng App
│   └── src/
│       ├── constants/                               # Cấu hình Broker WSS, 14 topic & bảng màu giao diện
│       │   ├── mqttConfig.js
│       │   └── theme.js
│       ├── models/                                  # Lớp OOP trạng thái, kiểm tra ngưỡng & bộ mô phỏng
│       │   ├── GardenState.js                       # Trạng thái vườn, 16 mẫu lịch sử & đánh giá sức khỏe
│       │   ├── ThresholdPolicy.js                   # Kiểm tra hợp lệ 0–100% & vùng trễ bơm +15%
│       │   └── DemoSimulator.js                     # Bộ mô phỏng 5 kịch bản cục bộ
│       ├── services/                                # Tầng dịch vụ giao tiếp MQTT tách biệt giao diện
│       │   └── MqttClientService.js                 # Singleton WSS, QoS 1, Retain, LWT, snapshot & log
│       ├── components/                              # Thành phần giao diện tái sử dụng
│       │   ├── SensorCard.js                        # Thẻ cảm biến kèm thanh tiến trình & vạch ngưỡng
│       │   ├── LiveTrendCard.js                     # Biểu đồ cột theo dõi trực tiếp 16 mẫu gần nhất
│       │   ├── DeviceControlCard.js                 # Thẻ điều khiển thiết bị & hiển thị lý do khóa
│       │   ├── WaterAlertBanner.js                  # Banner đỏ cảnh báo cạn nước <= 15%
│       │   ├── ConnectionBanner.js                  # Banner trạng thái kết nối EMQX Cloud WSS
│       │   ├── EventPopupModal.js                   # Hộp thoại cảnh báo & thông báo sự kiện tự động
│       │   └── DemoControlPanel.js                  # Bảng mô phỏng nhanh 5 kịch bản & nút tăng/giảm
│       └── screens/                                 # 3 màn hình chính của ứng dụng
│           ├── HomeScreen.js                        # Tab Vườn cây: tổng quan, cảm biến, biểu đồ & điều khiển
│           ├── SettingsScreen.js                    # Tab Ngưỡng: dải 3 vùng, nút -/+, chặn nhập sai & QoS 1
│           └── ConnectionScreen.js                  # Tab Hệ thống: Broker WSS, LWT, 5 bộ lọc & Tạm dừng log
│
└── docs/                                            # Hồ sơ tài liệu đồ án
    ├── SPEC.md                                      # Đặc tả kỹ thuật chi tiết (14 topic, 9 linh kiện)
    ├── bao-cao/                                     # Báo cáo đồ án hoàn chỉnh (31 trang)
    │   ├── Bao_cao_do_an_Smart_Garden.docx
    │   └── Bao_cao_do_an_Smart_Garden.pdf
    ├── slide/                                       # Slide thuyết trình (13 slide) & kịch bản trình bày
    │   ├── Slide_thuyet_trinh_Smart_Garden.pptx
    │   ├── Slide_thuyet_trinh_Smart_Garden.pdf
    │   └── Kich_ban_thuyet_trinh_Smart_Garden.docx
    └── diagrams/                                    # 4 sơ đồ thiết kế hệ thống độ phân giải cao (PNG)
        ├── 01-system-architecture.png
        ├── 02-use-case-diagram.png
        ├── 03-hysteresis-flowchart.png
        └── 04-oop-class-diagram.png
```

---

## 4. Tính năng kỹ thuật cốt lõi

1. **Phần cứng mô phỏng 9 linh kiện & Firmware 6 lớp C++ OOP (`lab1-esp32/`):**
   - Thu thập 5 đại lượng môi trường: Nhiệt độ & Độ ẩm không khí (`DHT22`), Độ ẩm đất (`Potentiometer`), Mực nước bồn (`HC-SR04`), Ánh sáng (`LDR`).
   - Điều khiển 3 thiết bị: Máy bơm (`Relay`), Đèn quang hợp (`LED`), Mái che nắng (`Servo 0°/90°`) và hiển thị tại chỗ trên `OLED SSD1306` mỗi `500ms`.
   - **Khóa bảo vệ phần cứng máy bơm (`water_level <= 15%`):** Cưỡng chế ngắt Relay và chặn mọi lệnh bật ở cả chế độ Tự động & Thủ công.
   - **Vùng trễ Hysteresis chống bật-tắt liên tục:** Máy bơm (`+15%`), Mái che (`≥ 32°C` đóng / `≤ 30°C` mở), Đèn quang hợp (`< 30%` bật / `≥ 45%` tắt).
   - Kết nối mã hóa `MQTTS TLS :8883` xác thực chứng chỉ gốc DigiCert Global Root G2 + NTP + cơ chế **LWT (`smartgarden/status = "OFFLINE"`)**.

2. **Cloud MQTT Broker & Phân quyền Whitelist ACL (`lab2-broker/`):**
   - Triển khai trên **EMQX Cloud Serverless** (`w1e6b610.ala.asia-southeast1.emqxsl.com`), bắt buộc mã hóa cổng `8883` (TLS) và `8084/mqtt` (WSS), khóa cổng `1883`/`8083`.
   - Tách 2 tài khoản `esp32` (14 quyền Allow) và `mobile_app` (14 quyền Allow) + quy tắc chặn mặc định `All Users -> Deny #` ở cuối bảng ACL.
   - Đã kiểm chứng tự động đạt **5/5 PASS** qua [verify-broker.mjs](lab2-broker/verify-broker.mjs) và lưu nhật ký thật tại [test-results.log](lab2-broker/test-results.log).

3. **Ứng dụng di động React Native Hybrid OOP (`lab3-mobile-app/`):**
   - Giao diện thuần Việt hiện đại, tự động căn giữa cân đối trên cả điện thoại (Expo Go) và trình duyệt Web.
   - **Tab Vườn cây:** Dải đánh giá sức khỏe khu vườn tự động, thanh chỉ số nhanh, 5 thẻ cảm biến kèm vạch ngưỡng, **Biểu đồ theo dõi trực tiếp 16 mẫu gần nhất**, Popup cảnh báo cạn nước và chế độ **Mô phỏng** có snapshot khôi phục tức thì dữ liệu thật.
   - **Tab Ngưỡng:** Thanh dải hoạt động 3 vùng trực quan (**Bật bơm · Duy trì · Ngừng tưới**), nút `− / +`, 4 mức chọn nhanh (`20%`, `30%`, `45%`, `60%`), kiểm tra hợp lệ chặt chẽ `0–100%` và gửi lệnh ở `QoS 1`.
   - **Tab Hệ thống:** Thông tin Broker WSS, trạng thái ESP32 (`ONLINE`/`OFFLINE`), nút Ngắt/Kết nối lại, tự động kết nối lại mỗi `5s`, khóa điều khiển khi mất mạng và **Nhật ký bản tin MQTT** tích hợp 5 bộ lọc nhanh cùng nút **Tạm dừng**.

---

## 5. Hướng dẫn chạy nhanh

### 1. Chạy mô phỏng ESP32 trên Wokwi
- Mở trực tiếp dự án công khai: https://wokwi.com/projects/482624219253073921 → bấm **Start Simulation (Play)** → đợi OLED hiện `W:OK M:OK`.

### 2. Chạy ứng dụng React Native (Expo)
```bash
cd lab3-mobile-app
npm install
npx expo start --web
```
- Mở trên trình duyệt: http://localhost:8081 *(hoặc quét mã QR bằng ứng dụng **Expo Go** trên điện thoại Android/iOS)*.

### 3. Chạy kiểm thử tự động MQTT Broker (5 kịch bản)
```bash
node lab2-broker/verify-broker.mjs
```
