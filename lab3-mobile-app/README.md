# Smart Garden Mobile App v2.0 – Botanical Studio & Hybrid OOP (Lab 3 – 60% điểm)

Ứng dụng di động giám sát và điều khiển vườn thông minh xây dựng bằng **React Native (Expo SDK 58)** theo kiến trúc **Hybrid OOP** (ES6 Classes cho `models/` & `services/`, Functional Components + Hooks cho `components/` & `screens/`), giao diện **Botanical Greenhouse Studio** (Dark Canopy + Warm Linen + thanh đo ngưỡng trực quan + Floating Tab Bar), kết nối **EMQX Cloud Serverless** qua **WSS (`8084/mqtt`)** bằng `paho-mqtt`.

---

## 1. Cấu trúc mã nguồn (`src/`)
- `src/constants/`
  - [mqttConfig.js](./src/constants/mqttConfig.js): Cấu hình Broker WSS, 14 topic `smartgarden/#`, ngưỡng Hysteresis & an toàn.
  - [theme.js](./src/constants/theme.js): Bảng màu *Botanical Greenhouse Studio* (`canopy`, `mint`, `background`, bảng màu cảm biến & terminal log).
- `src/models/` *(ES6 OOP Classes)*
  - [GardenState.js](./src/models/GardenState.js): Đóng gói 5 cảm biến, 4 trạng thái thiết bị/chế độ, `demoMode`, `activeEvent` và các getter nghiệp vụ.
  - [ThresholdPolicy.js](./src/models/ThresholdPolicy.js): Đóng gói quy tắc validation `0–100%` và tính ngưỡng tắt Hysteresis `min(threshold + 15, 100)`.
  - [DemoSimulator.js](./src/models/DemoSimulator.js): Mô phỏng logic `AUTO` / `Hysteresis` / khóa an toàn ngay trên App với 5 kịch bản nhanh và các nút tăng/giảm `-` / `+`.
- `src/services/` *(ES6 Singleton Class)*
  - [MqttClientService.js](./src/services/MqttClientService.js): Quản lý kết nối WSS, auto-reconnect, subscribe 10 topic, publish lệnh `QoS 1`, điều phối Demo Simulator, phát sự kiện Popup khi thiết bị đổi trạng thái và ghi Live Log tối đa 80 bản tin.
- `src/components/`
  - [EventPopupModal.js](./src/components/EventPopupModal.js): Popup thông báo tự động khi Bơm/Đèn/Mái che kích hoạt hoặc khóa nước `<= 15%`.
  - [DemoControlPanel.js](./src/components/DemoControlPanel.js): Bảng kịch bản nhanh + stepper `-` / `+` để demo trực tiếp trên App.
  - [SensorCard.js](./src/components/SensorCard.js): Thẻ cảm biến kèm thanh đo tiến trình & vạch ngưỡng tham chiếu.
  - [DeviceControlCard.js](./src/components/DeviceControlCard.js): Thẻ thiết bị với nút gạt Pill `BẬT`/`TẮT`.
  - [ConnectionBanner.js](./src/components/ConnectionBanner.js) & [WaterAlertBanner.js](./src/components/WaterAlertBanner.js)
- `src/screens/` & [App.js](./App.js)
  - [HomeScreen.js](./src/screens/HomeScreen.js) · [SettingsScreen.js](./src/screens/SettingsScreen.js) · [ConnectionScreen.js](./src/screens/ConnectionScreen.js)

---

## 2. Chạy thử trên Expo Go (Android) & Web
```powershell
cd lab3-mobile-app
npm install
npx expo start
```
*(Chạy `npm install` trước nếu cài trên máy mới.)*
