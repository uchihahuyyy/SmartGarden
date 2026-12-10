# Smart Garden – Sidecar Backend v2.0 (Node.js + Express + SQLite/PostgreSQL)

Phân hệ **Sidecar Backend v2.0** vận hành song song với luồng MQTT trực tiếp (`ESP32 ↔ EMQX Cloud ↔ React Native App`), giữ nguyên 100% firmware ESP32 và 14 topic `smartgarden/#`, đồng thời cung cấp trọn bộ 7 trụ cột nâng cao:

1. **Độ tin cậy phần cứng & Phục hồi sự cố:** Lưu bền vững phiên tưới `active_schedule_runs` (tự tắt bơm & hoàn trả `AUTO` nếu Server bị restart giữa chừng), xác nhận trạng thái phần cứng khép kín (`publishAndVerifyState`), chạy nhanh có hẹn giờ (`quick-run`, `run-now`) & dừng khẩn cấp (`stop-active`).
2. **Trí tuệ Nông học (Smart Agronomy):** Cài sẵn 5 hồ sơ cây trồng (*Rau cải & Xà lách, Cà chua bi, Dâu tây, Hoa lan Hồ Điệp, Sen đá & Xương rồng*), tính chỉ số **VPD (`kPa`)** và chấm **Điểm sức khỏe khu vườn (`0–100`)**.
3. **Tưới thông minh theo Thời tiết & Watchdog:** Tích hợp dự báo xác suất mưa 3 giờ tới từ **Open-Meteo** (miễn phí, không cần API Key) để hoãn tưới khi sắp mưa hoặc đất đã ẩm; `AnomalyWatchdog` tự ngắt bơm nếu chạy quá giờ hoặc nghi ngờ tuột ống/hỏng bơm.
4. **Realtime SSE & Telegram Bot 2 Chiều (ChatOps):** Luồng đẩy `GET /api/v1/stream` cập nhật đếm ngược tức thì lên App; Bot Telegram nhận lệnh `/status`, `/water [phút]`, `/stop` từ đúng `Chat ID` đã cấp quyền.
5. **Bảo mật nâng cao & Audit Trail:** Phát hiện đánh cắp Refresh Token (`Reuse Detection` theo `family_id`), thu hồi phiên từ Server (`logout`, `change-password`), quản trị quyền `admin / viewer` và bảng kiểm toán `audit_logs`.
6. **Xuất báo cáo Excel CSV & Cổng OpenAPI:** Xuất file `.csv` chuẩn `UTF-8 BOM` (mở trực tiếp bằng Excel không lỗi tiếng Việt, chống CSV Formula Injection) và tài liệu tương tác tại `/api/docs`.
7. **Quan sát hệ thống:** Gắn `X-Request-Id` trên mọi phản hồi và cung cấp `/api/v1/metrics` theo dõi độ trễ DB, gói tin MQTT, SSE clients và RAM.

---

## 1. Chạy nhanh ở máy Local

Yêu cầu **Node.js `>= 22.5.0`** (tự dùng `node:sqlite` có sẵn, không cần cài DB rời):

```powershell
cd backend
npm install
npm run dev
```

- API Server: `http://localhost:4000`
- Tài liệu OpenAPI 3.1 trực quan: `http://localhost:4000/api/docs`
- Health Check: `http://localhost:4000/api/v1/health`

---

## 2. Chạy Kiểm thử Tự động (30 Kịch bản Unit & Integration Tests)

```powershell
# Backend (25 kịch bản kiểm thử toàn bộ 7 trụ cột)
cd backend
npm test

# Mobile App (5 kịch bản kiểm thử OOP Models & BackendApiService v2.0)
cd ../lab3-mobile-app
npm test
```

---

## 3. Lệnh ChatOps trên Telegram Bot

Sau khi cấu hình `TELEGRAM_BOT_TOKEN` trong `backend/.env` và lưu `Chat ID` trên ứng dụng (gõ `/id` cho Bot để lấy nhanh mã Chat ID):
- `/status` — Xem nhanh 5 cảm biến, trạng thái Bơm/Đèn/Mái che, chỉ số `VPD` và điểm sức khỏe vườn.
- `/water 3` — Bật tưới nhanh 3 phút (vẫn kiểm tra khóa an toàn mực nước `> 15%`).
- `/stop` — Dừng khẩn cấp mọi phiên tưới đang chạy và đưa hệ thống về `AUTO`.
