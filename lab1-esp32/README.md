# Firmware ESP32 Smart Garden v2.0 – Kiến trúc C++ OOP (Lab 1 – 20% điểm)

Phiên bản **v2.0** nâng cấp lên **9 linh kiện Wokwi**, bổ sung **Cảm biến ánh sáng (LDR)**, cơ chế **LWT (`smartgarden/status`)**, thuật toán **Hysteresis chống dao động** cho cả 3 thiết bị (Bơm, Mái che, Đèn quang hợp) và tổ chức mã nguồn theo chuẩn **Lập trình hướng đối tượng (C++ OOP)**.

---

## 1. Sơ đồ lớp OOP (Class Architecture)

```mermaid
classDiagram
    class SmartGardenController {
        -SensorManager _sensors
        -ActuatorManager _actuators
        -DisplayManager _display
        -MqttManager _mqtt
        -bool _autoMode
        -int _soilThreshold
        +begin()
        +loop()
    }
    class SensorManager {
        -DHT _dht
        -SensorData _data
        +begin()
        +update() bool
        +getData() SensorData
    }
    class ActuatorManager {
        -Servo _roofServo
        -bool _pumpOn
        -bool _growLightOn
        -bool _roofClosed
        +begin()
        +setPump(turnOn, waterLevel) bool
        +enforcePumpSafety(waterLevel) bool
        +setGrowLight(turnOn) bool
        +setRoof(closeRoof) bool
    }
    class DisplayManager {
        -Adafruit_SSD1306 _display
        +begin()
        +update(...)
    }
    class MqttManager {
        -WiFiClientSecure _secureClient
        -PubSubClient _client
        +begin()
        +loop()
        +publish(topic, payload, retained) bool
    }

    SmartGardenController *-- SensorManager
    SmartGardenController *-- ActuatorManager
    SmartGardenController *-- DisplayManager
    SmartGardenController *-- MqttManager
```

### Danh sách 7 tệp mã nguồn trong `lab1-esp32/`
1. [Config.h](file:///e:/wokwi/lab1-esp32/Config.h) – Hằng số GPIO, WiFi, EMQX Cloud, `ROOT_CA`, 14 topic, ngưỡng & Hysteresis.
2. [SensorManager.h](file:///e:/wokwi/lab1-esp32/SensorManager.h) – Đọc DHT22, HC-SR04, Potentiometer, LDR (`AO`) trả về `SensorData`.
3. [ActuatorManager.h](file:///e:/wokwi/lab1-esp32/ActuatorManager.h) – Điều khiển Relay, LED, Servo và đóng gói kín khóa bảo vệ bơm `water_level <= 15%`.
4. [DisplayManager.h](file:///e:/wokwi/lab1-esp32/DisplayManager.h) – Hiển thị 5 thông số cảm biến + trạng thái WiFi/MQTT/Mode/Thiết bị lên OLED SSD1306.
5. [MqttManager.h](file:///e:/wokwi/lab1-esp32/MqttManager.h) – Đóng gói WiFi, NTP, TLS `8883`, LWT (`smartgarden/status`), reconnect non-blocking, Pub/Sub.
6. [SmartGardenController.h](file:///e:/wokwi/lab1-esp32/SmartGardenController.h) – Bộ điều phối trung tâm xử lý `AUTO` (Hysteresis) / `MANUAL` và lệnh MQTT.
7. [sketch.ino](file:///e:/wokwi/lab1-esp32/sketch.ino) – Tệp khởi chạy tối giản chỉ gọi `garden.begin()` và `garden.loop()`.

---

## 2. Bảng đấu nối 9 linh kiện Wokwi

| STT | Linh kiện Wokwi | Chân kết nối ESP32 | Chức năng Smart Garden v2.0 |
|---:|---|---|---|
| 1 | **ESP32 DevKit C v4** | — | Vi điều khiển trung tâm, WiFi + TLS `:8883` |
| 2 | **DHT22** (`dht1`) | `SDA -> GPIO 26`, `VCC -> 3V3`, `GND -> GND` | Nhiệt độ (`°C`) & Độ ẩm KK (`%`) |
| 3 | **Potentiometer** (`pot1`) | `SIG -> GPIO 34`, `VCC -> 3V3`, `GND -> GND` | Độ ẩm đất (`0–100%`) |
| 4 | **LDR** (`ldr1`: `wokwi-photoresistor-sensor`) | `AO -> GPIO 35`, `VCC -> 3V3`, `GND -> GND` | Cường độ ánh sáng (`0–100%`, `AO` nghịch đảo lux) |
| 5 | **HC-SR04** (`ultrasonic1`) | `TRIG -> 5`, `ECHO -> 18`, `VCC -> 5V`, `GND -> GND` | Mực nước bồn (`10cm=100%` $\rightarrow$ `100cm=0%`) |
| 6 | **Relay** (`relay1`) | `IN -> GPIO 12`, `VCC -> 5V`, `GND -> GND` | Máy bơm nước |
| 7 | **LED** (`led1`) | `A -> GPIO 2`, `C -> GND` | Đèn quang hợp (`Grow Light`) |
| 8 | **Servo** (`servo1`) | `PWM -> GPIO 13`, `V+ -> 5V`, `GND -> GND` | Mái che nắng (`0° OPEN`, `90° CLOSED`) |
| 9 | **OLED SSD1306** (`oled1`) | `SDA -> 21`, `SCL -> 22`, `VCC -> 3V3`, `GND -> GND` | Màn hình hiển thị tại chỗ (`0x3C`) |

---

## 3. Cần thêm 4 Rule ACL trên EMQX Cloud Console (trước khi chạy Wokwi)
Trong trang **Access Control $\rightarrow$ Authorization (ACL)** của EMQX Cloud Serverless, hãy thêm **4 rule Allow** sau *(đảm bảo đặt **TRÊN** rule `All Users -> Deny #`)*:

| STT | Target | Username | Action | Permission | Topic |
|---:|---|---|---|---|---|
| 1 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/light` |
| 2 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/status` |
| 3 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/light` |
| 4 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/status` |

---

## 4. Hướng dẫn đưa bộ code OOP lên Wokwi
1. Mở project Wokwi của bạn (`https://wokwi.com/projects/482357836790019073`).
2. **Cập nhật mạch & thư viện:**
   - Mở tab `diagram.json` $\rightarrow$ thay bằng nội dung [diagram.json](file:///e:/wokwi/lab1-esp32/diagram.json) (đã có sẵn `ldr1` nối `GPIO 35`).
   - Mở tab `libraries.txt` $\rightarrow$ đảm bảo khớp nội dung [libraries.txt](file:///e:/wokwi/lab1-esp32/libraries.txt).
3. **Tạo 6 tab file `.h` mới trên Wokwi:**
   - Ở thanh tab code phía trên trình soạn thảo Wokwi, nhấn dấu **`+`** (hoặc mũi tên cạnh tab $\rightarrow$ **New file...**) và tạo lần lượt đúng tên:
     - `Config.h`
     - `SensorManager.h`
     - `ActuatorManager.h`
     - `DisplayManager.h`
     - `MqttManager.h`
     - `SmartGardenController.h`
   - Copy nội dung từng file `.h` tương ứng từ `e:\wokwi\lab1-esp32\` dán vào từng tab trên Wokwi.
4. **Cập nhật `sketch.ino`:**
   - Dán nội dung mới của [sketch.ino](file:///e:/wokwi/lab1-esp32/sketch.ino) (chỉ 15 dòng).
5. Nhấn **Start Simulation** để biên dịch và chạy!

---

## 5. Checklist kiểm thử Wokwi v2.0 + MQTTX
1. **Kết nối & LWT:** Serial Monitor hiện `[MQTT] EMQX MQTT CONNECTED!` và gửi `smartgarden/status = "ONLINE"` (`Retain`). Khi bấm **Stop Simulation** trên Wokwi, đợi ~20–30s trên MQTTX sẽ nhận `smartgarden/status = "OFFLINE"` (LWT).
2. **5 Cảm biến trên OLED & MQTTX:** Thấy `temperature`, `humidity`, `soil`, `water_level`, `light` cập nhật mỗi 2 giây. Kéo thanh sáng trên `ldr1`: tối (`< 100 lux`) $\rightarrow$ `light` giảm về `< 30%`, sáng (`>= 500 lux`) $\rightarrow$ `light` tăng `~75%+`.
3. **Hysteresis Máy bơm (`AUTO`):** Giảm độ ẩm đất `< 30%` (nước `> 15%`) $\rightarrow$ Bơm `ON`; tăng độ ẩm đất lên `35%` (`30%..44%`) $\rightarrow$ Bơm **vẫn giữ `ON`** (chống bật tắt liên tục); tăng lên `>= 45%` (`30 + 15`) $\rightarrow$ Bơm `OFF`.
4. **Hysteresis Mái che:** Tăng DHT22 `>= 32.0°C` $\rightarrow$ Servo `90°` (`CLOSED`); giảm về `31.0°C` $\rightarrow$ **vẫn giữ `CLOSED`**; giảm xuống `<= 30.0°C` $\rightarrow$ Servo về `0°` (`OPEN`).
5. **Hysteresis Đèn quang hợp (`AUTO`):** Giảm ánh sáng `< 30%` $\rightarrow$ LED `ON`; tăng ánh sáng lên `38%` (`30%..44%`) $\rightarrow$ **vẫn giữ `ON`**; tăng lên `>= 45%` $\rightarrow$ LED `OFF`.
6. **Khóa bảo vệ bơm & `MANUAL`:** Kéo HC-SR04 `>= 87cm` (`water_level <= 15%`) $\rightarrow$ Relay ngắt ngay ở cả `AUTO` & `MANUAL`; chuyển sang `MANUAL` (`smartgarden/mode/set = "MANUAL"`) và test `pump/set` + `growlight/set`.
