# Kịch bản Kiểm thử MQTT Broker (Lab 2 – Minh chứng tiêu chí B2, B3, B4)

Tài liệu này hướng dẫn kiểm thử toàn diện Cloud MQTT Broker (**EMQX Cloud Serverless**) bằng **MQTTX** và **MQTT Explorer** trước khi nạp code vào ESP32 và xây dựng App React Native.

---

## 1. Thiết lập kết nối trên MQTTX & MQTT Explorer

### 1.1. Kết nối bằng MQTTX (khuyến nghị tạo 2 Connection chạy song song)
- **Connection 1 – Giả lập ESP32 (`MQTTX_ESP32`):**
  - **Host:** `mqtts://w1e6b610.ala.asia-southeast1.emqxsl.com` (Protocol: `mqtts://` hoặc bật SSL/TLS `ON`)
  - **Port:** `8883`
  - **Client ID:** `mqttx_esp32_test`
  - **Username:** `esp32`
  - **Password:** `<mat_khau_esp32>`
  - **SSL Secure:** `True` (hoặc `CA signed server certificate` / chọn file `emqxsl-ca.crt` tải từ EMQX Console)

- **Connection 2 – Giả lập Mobile App (`MQTTX_Mobile_WSS`):**
  - **Host:** `wss://w1e6b610.ala.asia-southeast1.emqxsl.com/mqtt` (Protocol: `wss://`)
  - **Port:** `8084` *(nếu dùng HiveMQ Cloud thì đổi sang `8884`)*
  - **Client ID:** `mqttx_mobile_test`
  - **Username:** `mobile_app`
  - **Password:** `<mat_khau_mobile_app>`
  - **SSL Secure:** `True`

### 1.2. Kết nối bằng MQTT Explorer (lưu ý quan trọng về ACL)
> ⚠️ **Lưu ý cực kỳ quan trọng:** Mặc định **MQTT Explorer** tự động subscribe vào `#` và `$SYS/#` ngay khi kết nối. Vì chúng ta đã bật rule **Deny `#`** cho `All Users` để bảo mật ACL, nếu giữ nguyên mặc định thì MQTT Explorer có thể bị Broker từ chối hoặc không nhận dữ liệu!

**Cách cấu hình MQTT Explorer đúng chuẩn ACL:**
1. Mở MQTT Explorer $\rightarrow$ tạo Connection mới:
   - **Protocol:** `mqtt://` (bật **Validate certificate** và **Encryption (tls)** `ON`)
   - **Host:** `w1e6b610.ala.asia-southeast1.emqxsl.com`
   - **Port:** `8883`
   - **Username:** `mobile_app`
   - **Password:** `<mat_khau_mobile_app>`
2. Nhấn **ADVANCED** $\rightarrow$ trong phần **Subscriptions**:
   - **Xóa** dòng `#` và `$SYS/#`.
   - **Thêm** đúng 10 topic mà `mobile_app` được phép subscribe:
     - `smartgarden/temperature`
     - `smartgarden/humidity`
     - `smartgarden/soil`
     - `smartgarden/water_level`
     - `smartgarden/light`
     - `smartgarden/pump/state`
     - `smartgarden/growlight/state`
     - `smartgarden/roof/state`
     - `smartgarden/mode/state`
     - `smartgarden/status`
3. Nhấn **SAVE** $\rightarrow$ **CONNECT**.

---

## 2. Bộ 5 kịch bản kiểm thử chi tiết

### Kịch bản 1: Kiểm thử Xác thực & Mã hóa TLS/WSS (Tiêu chí B1, B3)
| Bước | Thao tác thực hiện | Kết quả kỳ vọng |
|---:|---|---|
| 1.1 | Kết nối bằng tài khoản không có username/password (Anonymous) | Broker từ chối kết nối (`Bad username or password` / `Not authorized`). |
| 1.2 | Kết nối bằng username `esp32` nhưng nhập sai mật khẩu | Broker từ chối kết nối (`Connection refused: Not authorized`). |
| 1.3 | Kết nối `MQTTX_ESP32` qua MQTTS cổng `8883` với đúng tài khoản `esp32` | Kết nối thành công (`Connected`). |
| 1.4 | Kết nối `MQTTX_Mobile_WSS` qua WSS cổng `8084` (`/mqtt`) với đúng tài khoản `mobile_app` | Kết nối thành công (`Connected`). |

---

### Kịch bản 2: Kiểm thử Pub/Sub đa Client đồng thời (Tiêu chí B2)
Mở đồng thời 3 client: `MQTTX_ESP32`, `MQTTX_Mobile_WSS`, và `MQTT Explorer` (đăng nhập `mobile_app`).
1. Trên `MQTTX_ESP32`: Subscribe 4 topic lệnh (`smartgarden/pump/set`, `smartgarden/growlight/set`, `smartgarden/mode/set`, `smartgarden/threshold/soil`) với `QoS 1`.
2. Trên `MQTTX_Mobile_WSS`: Subscribe 4 topic cảm biến (`temperature`, `humidity`, `soil`, `water_level`) với `QoS 0`.
3. Từ `MQTTX_ESP32` publish:
   - `smartgarden/temperature` = `"29.5"` (`QoS 0`, `Retain = false`)
   - `smartgarden/soil` = `"26"` (`QoS 0`, `Retain = false`)
   - **Kỳ vọng:** Cả `MQTTX_Mobile_WSS` và `MQTT Explorer` cùng nhận được `"29.5"` và `"26"` gần như tức thời.
4. Từ `MQTTX_Mobile_WSS` publish:
   - `smartgarden/pump/set` = `"ON"` (`QoS 1`, `Retain = false`)
   - `smartgarden/threshold/soil` = `"35"` (`QoS 1`, `Retain = false`)
   - **Kỳ vọng:** `MQTTX_ESP32` nhận được đầy đủ 2 lệnh trên.

---

### Kịch bản 3: Kiểm thử QoS 0 vs QoS 1 (Tiêu chí B2)
1. Kiểm tra trên `MQTTX_ESP32`:
   - Gửi `smartgarden/humidity` = `"68.0"` ở `QoS 0` $\rightarrow$ kiểm tra metadata gói tin nhận trên `MQTTX_Mobile_WSS` hiển thị `QoS: 0`.
2. Kiểm tra trên `MQTTX_Mobile_WSS`:
   - Gửi `smartgarden/mode/set` = `"MANUAL"` ở `QoS 1` $\rightarrow$ kiểm tra trên `MQTTX_ESP32` (đã subscribe ở `QoS 1`) nhận gói tin với `QoS: 1` (Broker có bước bắt tay `PUBACK`).

---

### Kịch bản 4: Kiểm thử cơ chế Retain & LWT cho `.../state` và `smartgarden/status` (Tiêu chí B2)
1. Ngắt kết nối (`Disconnect`) `MQTTX_Mobile_WSS`.
2. Trên `MQTTX_ESP32`, publish 4 bản tin trạng thái với `QoS 0` và **bật cờ `Retain = true`**:
   - `smartgarden/pump/state` = `"ON"`
   - `smartgarden/growlight/state` = `"OFF"`
   - `smartgarden/roof/state` = `"OPEN"`
   - `smartgarden/mode/state` = `"MANUAL"`
   - `smartgarden/status` = `"ONLINE"`
3. Kết nối lại (`Connect`) `MQTTX_Mobile_WSS` và subscribe các topic `.../state` + `smartgarden/status`.
4. **Kỳ vọng:** Dù `MQTTX_ESP32` không gửi thêm gì mới, `MQTTX_Mobile_WSS` **vẫn nhận lại ngay lập tức** các giá trị kèm nhãn `Retained`.
5. **Kiểm tra LWT (Last Will and Testament) với ESP32 thực tế:** Khi ESP32 trên Wokwi đang kết nối (`smartgarden/status = "ONLINE"`), nhấn nút **Stop Simulation** trên Wokwi (ngắt kết nối đột ngột không gửi DISCONNECT) $\rightarrow$ sau khoảng thời gian KeepAlive, Broker tự động phát `"OFFLINE"` (Retained) lên `smartgarden/status`.

---

### Kịch bản 5: Kiểm thử Phân quyền ACL Allow/Deny chặn sai quyền (Tiêu chí B3, B4)
1. Trên `MQTTX_Mobile_WSS` (đăng nhập user `mobile_app`):
   - **Test 5.1 (Publish sai quyền):** Thử publish vào `smartgarden/temperature` với payload `"99.9"`.
   - **Test 5.2 (Subscribe sai quyền):** Thử subscribe vào `smartgarden/pump/set` hoặc `#`.
   - **Kỳ vọng:** Broker từ chối thao tác (MQTTX báo `Publish failed` / `Reason code: 135 Not authorized` ở MQTT v5 hoặc tự ngắt/không phân phối bản tin ở MQTT v3.1.1; kiểm tra trên `MQTT Explorer` không thấy giá trị `"99.9"` giả mạo xuất hiện).
2. Trên `MQTTX_ESP32` (đăng nhập user `esp32`):
   - **Test 5.3 (Publish sai quyền):** Thử publish vào `smartgarden/pump/set` với payload `"ON"`.
   - **Test 5.4 (Subscribe sai quyền):** Thử subscribe vào `smartgarden/temperature`.
   - **Kỳ vọng:** Broker từ chối theo đúng rule `All Users -> Deny #`.

---

## 3. Bảng nhật ký kết quả kiểm thử (Đã chạy thực tế trên EMQX Cloud Serverless)

- **File nhật ký đầy đủ (real-time log):** [test-results.log](./test-results.log)
- **Script kiểm thử tự động tái lập được (MQTTS `:8883` + WSS `:8084/mqtt`):** [verify-broker.mjs](./verify-broker.mjs) (`node lab2-broker/verify-broker.mjs`)

| STT | Kịch bản test | Công cụ sử dụng | Thời gian test | Kết quả thực tế (Pass/Fail) | Ghi chú / Mã lỗi quan sát |
|---:|---|---|---|---|---|
| 1 | Test 1: Auth & TLS/WSS (`8883` & `8084`) | Node MQTT TLS/WSS (`verify-broker.mjs`) | 2026-12-06 08:29 (UTC+7) | **PASS** | Anonymous & sai mật khẩu bị chặn (`CONNACK rc=4`); `esp32` TLS `:8883` & `mobile_app` WSS `:8084/mqtt` thành công (`rc=0`). |
| 2 | Test 2: Pub/Sub đa client đồng thời | 3 clients đồng thời (`esp32` MQTTS + `mobile_app` WSS + `mobile_app` MQTTS) | 2026-12-06 08:29 (UTC+7) | **PASS** | 3 client kết nối song song; `temperature=29.5`, `light=72` đến đủ 2 client mobile; `pump/set=ON`, `threshold/soil=35` đến `esp32` ở `QoS 1`. |
| 3 | Test 3: Kiểm tra QoS 0 và QoS 1 | Node MQTT TLS/WSS (`verify-broker.mjs`) | 2026-12-06 08:29 (UTC+7) | **PASS** | Telemetry `humidity` nhận đúng `QoS=0`; lệnh `mode/set=MANUAL` nhận đủ `PUBACK` (`packetId=5`) và phát tới `esp32` với `QoS=1`. |
| 4 | Test 4: Kiểm tra cờ `Retain` & **LWT** (`.../state`, `status`) | Node MQTT TLS/WSS (`verify-broker.mjs`) | 2026-12-06 08:29 (UTC+7) | **PASS** | Reconnect nhận ngay **5/5** bản tin `Retained` (`pump`, `growlight`, `roof`, `mode`, `status`); ngắt đột ngột socket `esp32` kích hoạt LWT `smartgarden/status = "OFFLINE"` (`QoS=1`). |
| 5 | Test 5: Test chặn sai quyền ACL (Allow/Deny) | Node MQTT TLS/WSS (`verify-broker.mjs`) | 2026-12-06 08:29 (UTC+7) | **PASS** | `mobile_app` sub `pump/set`, `#` trả `SUBACK [0x80, 0x80]`; `esp32` sub `temperature` trả `SUBACK [0x80]`; publish trái quyền cả 2 chiều đều bị Broker chặn (`leaked=false`). |

---

## 4. Checklist ảnh chụp & minh chứng (Đã đủ 100% để đưa vào Báo cáo & Slide Lab 2)
- [x] **Nhật ký kiểm thử tự động 5/5 PASS (Auth/TLS/WSS, Multi-client, QoS 0/1, Retain/LWT, ACL Deny `0x80`):** [test-results.log](./test-results.log) & [verify-broker.mjs](./verify-broker.mjs).
- [x] **Ảnh 1 – EMQX Cloud Overview (`smart-garden-broker`, `Running`, `w1e6b610.ala.asia-southeast1.emqxsl.com`, cổng `8883` & `8084`):** [evidence/03-emqx-overview-running.png](./evidence/03-emqx-overview-running.png).
- [x] **Ảnh 2 – EMQX Client Authentication (2 tài khoản `esp32` & `mobile_app`):** [evidence/04-emqx-authentication-users.png](./evidence/04-emqx-authentication-users.png).
- [x] **Ảnh 3a – EMQX Authorization ACL (Username `esp32` – 14 quyền Allow):** [evidence/05-emqx-acl-esp32-rules.png](./evidence/05-emqx-acl-esp32-rules.png).
- [x] **Ảnh 3b – EMQX Authorization ACL (Username `mobile_app` – 14 quyền Allow):** [evidence/06-emqx-acl-mobile-app-rules.png](./evidence/06-emqx-acl-mobile-app-rules.png).
- [x] **Ảnh 3c – EMQX Authorization ACL (`All Users` – Priority 1 Deny `#`):** [evidence/07-emqx-acl-all-users-deny.png](./evidence/07-emqx-acl-all-users-deny.png).
- [x] **Ảnh 4 – Kết nối WSS `:8084/mqtt` & trạng thái LWT (`OFFLINE`):** [evidence/01-wss-broker-lwt-connection.png](./evidence/01-wss-broker-lwt-connection.png).
- [x] **Ảnh 5 – Live MQTT Console (`PUB QoS 1` & `SUB RETAIN`):** [evidence/02-live-mqtt-retain-qos1-log.png](./evidence/02-live-mqtt-retain-qos1-log.png).
