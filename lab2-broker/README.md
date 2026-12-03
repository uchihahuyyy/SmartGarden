# Hướng dẫn tạo & cấu hình Cloud MQTT Broker (Lab 2 – 20% điểm)

> **Nền tảng đề xuất:** **EMQX Cloud Serverless** (Miễn phí 100%, không cần thẻ tín dụng, hỗ trợ sẵn mã hóa TLS/WSS, xác thực Username/Password và bảng phân quyền ACL chi tiết cho từng user/topic).

---

## 1. Lưu ý quan trọng về cổng kết nối (Ports)
EMQX Cloud Serverless sử dụng kiến trúc multi-tenant bắt buộc mã hóa nên các cổng không mã hóa (`1883`, `8083`) bị khóa mặc định:

| Giao thức | Cổng trên **EMQX Cloud Serverless** | Cổng nếu dùng HiveMQ Cloud | Client sử dụng |
|---|---:|---:|---|
| **MQTTS (MQTT over TLS)** | **`8883`** | `8883` | ESP32 (`WiFiClientSecure` + `PubSubClient`), MQTTX / MQTT Explorer |
| **WSS (MQTT over Secure WebSocket)** | **`8084`** (path `/mqtt`) | `8884` (path `/mqtt`) | Ứng dụng React Native (`wss://<host>:8084/mqtt`), MQTTX WebSocket |

> **Ghi chú:** Trên EMQX Cloud Serverless, cổng **`8883`** (MQTTS) và **`8084`** (WSS) được **bật sẵn tự động** ngay khi tạo Deployment (không cần mở firewall thủ công). Nếu bạn chọn HiveMQ Cloud thay thế thì WSS là cổng `8884`.

---

## 2. Bước 1 – Tạo Deployment miễn phí trên EMQX Cloud Serverless
1. Truy cập https://www.emqx.com/en/cloud và đăng nhập (có thể dùng tài khoản Google/GitHub).
2. Nhấn **New Deployment** $\rightarrow$ chọn gói **Serverless** (Free, 1 triệu session-minutes/tháng).
3. Cấu hình cơ bản:
   - **Deployment Name:** `smart-garden-broker`
   - **Cloud Provider & Region:** Chọn **AWS – Singapore (`ap-southeast-1`)** để độ trễ thấp nhất tại Việt Nam.
   - Nhấn **Deploy** và chờ khoảng 15–30 giây đến khi trạng thái chuyển sang **Running**.
4. Vào trang **Overview** của Deployment vừa tạo, ghi lại 3 thông số sau:
   - **Address (Broker Host):** dạng `xxxxxxxx.ala.asia-southeast1.emqxsl.com`
   - **Port MQTTS:** `8883`
   - **Port WSS:** `8084` (đường dẫn `/mqtt`)
   - *(Khuyến nghị tải luôn tệp **CA Certificate** `emqxsl-ca.crt` ở mục Connect/Overview để dùng khi test TLS xác thực chứng chỉ hoặc tích hợp vào ESP32 nếu cần.)*

---

## 3. Bước 2 – Tạo 2 tài khoản xác thực (Authentication)
EMQX Cloud Serverless **không cho phép kết nối ẩn danh**. Tạo đúng 2 tài khoản riêng biệt:

1. Ở menu trái, vào **Access Control** $\rightarrow$ **Client Authentication** (hoặc **Authentication**).
2. Nhấn **Add** để tạo tài khoản thứ nhất:
   - **Username:** `esp32`
   - **Password:** `<mat_khau_esp32>` *(tự đặt, ví dụ có chữ hoa + số, không dùng ký tự dễ lỗi copy)*
   - Nhấn **Confirm**.
3. Nhấn **Add** để tạo tài khoản thứ hai:
   - **Username:** `mobile_app`
   - **Password:** `<mat_khau_mobile_app>` *(khác mật khẩu `esp32`)*
   - Nhấn **Confirm**.

---

## 4. Bước 3 – Cấu hình phân quyền topic chi tiết (Authorization / ACL)

### Nguyên tắc đánh giá ACL của EMQX Cloud Serverless
- EMQX kiểm tra theo thứ tự **từ trên xuống dưới (Top-to-Bottom)** và dừng ở rule khớp đầu tiên (**First-Match-Wins**):
  1. Các rule theo **Client ID / Username** được kiểm tra trước.
  2. Các rule trong nhóm **All Users** được kiểm tra sau cùng.
- **Quan trọng:** Nếu không có rule nào khớp, EMQX mặc định **Allow**. Do đó, để **chặn tuyệt đối hành vi publish/subscribe sai quyền** (tiêu chí B3 – 0,4đ), bắt buộc cấu hình theo mô hình **Whitelist**:
  - Khai báo đầy đủ các rule **Allow** cho `esp32` và `mobile_app` ở trên.
  - Khai báo **1 rule Deny tất cả (`#`)** trong **All Users** ở dưới cùng!

### 4.1. Bảng Rule ACL cho Username `esp32` (Tạo tại mục ACL $\rightarrow$ Add Rule $\rightarrow$ chọn Username: `esp32`)

| STT | Type / Target | Username | Action | Permission | Topic | Mục đích |
|---:|---|---|---|---|---|---|
| 1 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/temperature` | Gửi nhiệt độ |
| 2 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/humidity` | Gửi độ ẩm không khí |
| 3 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/soil` | Gửi độ ẩm đất |
| 4 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/water_level` | Gửi mực nước bồn |
| 5 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/light` | Gửi cường độ ánh sáng (`0–100%`) *(v2.0)* |
| 6 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/pump/state` | Đồng bộ trạng thái bơm (Retain) |
| 7 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/growlight/state` | Đồng bộ trạng thái đèn (Retain) |
| 8 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/roof/state` | Đồng bộ trạng thái mái che (Retain) |
| 9 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/mode/state` | Đồng bộ chế độ AUTO/MANUAL (Retain) |
| 10 | Username | `esp32` | `Publish` | `Allow` | `smartgarden/status` | Gửi trạng thái `ONLINE` & LWT `OFFLINE` (Retain) *(v2.0)* |
| 11 | Username | `esp32` | `Subscribe` | `Allow` | `smartgarden/pump/set` | Nhận lệnh bật/tắt bơm |
| 12 | Username | `esp32` | `Subscribe` | `Allow` | `smartgarden/growlight/set` | Nhận lệnh bật/tắt đèn |
| 13 | Username | `esp32` | `Subscribe` | `Allow` | `smartgarden/mode/set` | Nhận lệnh chuyển chế độ |
| 14 | Username | `esp32` | `Subscribe` | `Allow` | `smartgarden/threshold/soil` | Nhận ngưỡng độ ẩm đất mới |

### 4.2. Bảng Rule ACL cho Username `mobile_app` (Add Rule $\rightarrow$ chọn Username: `mobile_app`)

| STT | Type / Target | Username | Action | Permission | Topic | Mục đích |
|---:|---|---|---|---|---|---|
| 15 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/temperature` | Nhận nhiệt độ |
| 16 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/humidity` | Nhận độ ẩm không khí |
| 17 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/soil` | Nhận độ ẩm đất |
| 18 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/water_level` | Nhận mực nước bồn |
| 19 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/light` | Nhận cường độ ánh sáng *(v2.0)* |
| 20 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/pump/state` | Nhận trạng thái bơm (Retain) |
| 21 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/growlight/state` | Nhận trạng thái đèn (Retain) |
| 22 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/roof/state` | Nhận trạng thái mái che (Retain) |
| 23 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/mode/state` | Nhận chế độ AUTO/MANUAL (Retain) |
| 24 | Username | `mobile_app` | `Subscribe` | `Allow` | `smartgarden/status` | Nhận trạng thái ESP32 `ONLINE`/`OFFLINE` (LWT) *(v2.0)* |
| 25 | Username | `mobile_app` | `Publish` | `Allow` | `smartgarden/pump/set` | Gửi lệnh bơm |
| 26 | Username | `mobile_app` | `Publish` | `Allow` | `smartgarden/growlight/set` | Gửi lệnh đèn |
| 27 | Username | `mobile_app` | `Publish` | `Allow` | `smartgarden/mode/set` | Gửi lệnh đổi chế độ |
| 28 | Username | `mobile_app` | `Publish` | `Allow` | `smartgarden/threshold/soil` | Gửi ngưỡng độ ẩm đất |

### 4.3. Rule chặn mặc định (Fallback Deny-All – BẮT BUỘC)
Tại mục **All Users** (hoặc chọn Target = `All Users` ở cuối bảng ACL):

| STT | Type / Target | Action | Permission | Topic | Mục đích |
|---:|---|---|---|---|---|
| 29 | **All Users** | `Publish & Subscribe` (`All`) | **`Deny`** | `#` | Từ chối mọi hành vi publish/subscribe ngoài danh sách Allow ở trên |

> **Kiểm tra nhanh logic chặn:**
> - Nếu `mobile_app` cố tình `Publish` vào `smartgarden/temperature` hoặc `smartgarden/status`: không khớp rule 15–28 $\rightarrow$ rơi xuống rule 29 (**All Users Deny `#`**) $\rightarrow$ **Bị Broker chặn ngay!**
> - Nếu `esp32` cố tình `Publish` vào `smartgarden/pump/set`: không khớp rule 1–14 $\rightarrow$ rơi xuống rule 29 $\rightarrow$ **Bị Broker chặn ngay!**

---

## 5. Tài liệu tham chiếu trong `lab2-broker/`
- [broker-config.template.json](file:///e:/wokwi/lab2-broker/broker-config.template.json): Tệp mẫu cấu hình Broker, cổng kết nối, topic contract và bảng ACL phục vụ nộp bài.
- [TEST_SCENARIOS.md](file:///e:/wokwi/lab2-broker/TEST_SCENARIOS.md): Kịch bản kiểm thử đầy đủ bằng **MQTTX** và **MQTT Explorer** + bảng log minh chứng.
