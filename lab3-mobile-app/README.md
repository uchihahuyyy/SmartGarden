# Smart Garden Mobile App – React Native (Expo SDK 58)

Ứng dụng di động giám sát và điều khiển vườn thông minh xây dựng bằng **React Native (Expo SDK 58)** theo kiến trúc **Hybrid OOP** (ES6 Classes cho `models/` & `services/`, Functional Components + Hooks cho `components/` & `screens/`), giao diện thuần Việt hiện đại, kết nối **EMQX Cloud Serverless** qua **WSS (`8084/mqtt`)** bằng `paho-mqtt`.

---

## 1. Cấu trúc mã nguồn (`src/`)
- `src/constants/`
  - [mqttConfig.js](./src/constants/mqttConfig.js): Cấu hình Broker WSS, 14 topic `smartgarden/#`, ngưỡng tự động & khóa an toàn.
  - [theme.js](./src/constants/theme.js): Bảng màu giao diện, đổ bóng (`SHADOWS`) và khung căn giữa đáp ứng di động/web (`LAYOUT`).
- `src/models/` *(ES6 OOP Classes)*
  - [GardenState.js](./src/models/GardenState.js): Đóng gói 5 cảm biến, bộ đệm lịch sử 16 mẫu gần nhất, hàm đánh giá sức khỏe khu vườn, 4 trạng thái thiết bị/chế độ và điều kiện khóa an toàn.
  - [ThresholdPolicy.js](./src/models/ThresholdPolicy.js): Đóng gói quy tắc validation `0–100%` và tính ngưỡng tắt tự động `min(threshold + 15, 100)`.
  - [DemoSimulator.js](./src/models/DemoSimulator.js): Mô phỏng logic tự động & khóa an toàn ngay trên App với 5 kịch bản nhanh và các nút tăng/giảm `−` / `+`.
- `src/services/` *(ES6 Singleton Class)*
  - [MqttClientService.js](./src/services/MqttClientService.js): Quản lý kết nối WSS, tự động kết nối lại, subscribe 10 topic, publish lệnh `QoS 1`, snapshot khôi phục trạng thái thật khi thoát Mô phỏng, phát sự kiện Popup và lưu nhật ký 80 bản tin.
- `src/components/`
  - [SensorCard.js](./src/components/SensorCard.js): Thẻ cảm biến kèm thanh tiến trình & vạch ngưỡng tham chiếu.
  - [LiveTrendCard.js](./src/components/LiveTrendCard.js): Biểu đồ cột theo dõi trực tiếp 16 mẫu đo gần nhất cho cả 5 đại lượng kèm đường ngưỡng.
  - [DeviceControlCard.js](./src/components/DeviceControlCard.js): Thẻ điều khiển thiết bị với nút gạt `BẬT`/`TẮT` và khung giải thích lý do khóa.
  - [EventPopupModal.js](./src/components/EventPopupModal.js): Hộp thoại cảnh báo & thông báo sự kiện tự động.
  - [DemoControlPanel.js](./src/components/DemoControlPanel.js): Bảng mô phỏng nhanh 5 kịch bản + stepper `−` / `+`.
  - [ConnectionBanner.js](./src/components/ConnectionBanner.js) & [WaterAlertBanner.js](./src/components/WaterAlertBanner.js)
- `src/screens/` & [App.js](./App.js)
  - [HomeScreen.js](./src/screens/HomeScreen.js) *(Vườn cây)* · [SettingsScreen.js](./src/screens/SettingsScreen.js) *(Ngưỡng)* · [ConnectionScreen.js](./src/screens/ConnectionScreen.js) *(Hệ thống & Nhật ký MQTT có 5 bộ lọc + nút Tạm dừng)*

---

## 2. Chạy thử trên Expo Go (Android / iOS) & Web
```powershell
cd lab3-mobile-app
npm install
npx expo start --web
```
*(Mở trình duyệt tại http://localhost:8081 hoặc quét mã QR bằng ứng dụng **Expo Go**.)*
