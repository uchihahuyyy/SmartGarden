# Smart Garden Mobile App v2.0 – Hybrid OOP (Lab 3 – 60% điểm)

Ứng dụng di động giám sát và điều khiển vườn thông minh xây dựng bằng **React Native (Expo SDK 58)** theo kiến trúc **Hybrid OOP** (lớp ES6 OOP cho `models/` & `services/`, Functional Components + Hooks cho `components/` & `screens/`), kết nối **EMQX Cloud Serverless** qua **WSS (`8084/mqtt`)** bằng `paho-mqtt`.

---

## 1. Cấu trúc mã nguồn (`src/`)
- `src/constants/`
  - [mqttConfig.js](file:///e:/wokwi/lab3-mobile-app/src/constants/mqttConfig.js): Cấu hình Broker WSS, 14 topic `smartgarden/#`, ngưỡng Hysteresis & an toàn.
  - [theme.js](file:///e:/wokwi/lab3-mobile-app/src/constants/theme.js): Bảng màu, spacing, radius đồng bộ.
- `src/models/` *(ES6 OOP Classes)*
  - [GardenState.js](file:///e:/wokwi/lab3-mobile-app/src/models/GardenState.js): Đóng gói 5 cảm biến, 4 trạng thái thiết bị/chế độ, trạng thái ESP32 (`ONLINE`/`OFFLINE`), và các getter nghiệp vụ (`isWaterCritical`, `isDeviceOnline`, `canTogglePump`, `canToggleGrowlight`).
  - [ThresholdPolicy.js](file:///e:/wokwi/lab3-mobile-app/src/models/ThresholdPolicy.js): Đóng gói quy tắc validation ngưỡng độ ẩm đất `0–100%` và tính ngưỡng tắt Hysteresis `min(threshold + 15, 100)`.
- `src/services/` *(ES6 Singleton Class)*
  - [MqttClientService.js](file:///e:/wokwi/lab3-mobile-app/src/services/MqttClientService.js): Quản lý kết nối WSS, auto-reconnect, subscribe 10 topic (`5 telemetry QoS 0` + `4 state retain & 1 LWT status QoS 1`), publish lệnh `QoS 1`, lưu Live Log tối đa 80 bản tin.
- `src/components/`
  - [ConnectionBanner.js](file:///e:/wokwi/lab3-mobile-app/src/components/ConnectionBanner.js) · [WaterAlertBanner.js](file:///e:/wokwi/lab3-mobile-app/src/components/WaterAlertBanner.js) · [SensorCard.js](file:///e:/wokwi/lab3-mobile-app/src/components/SensorCard.js) · [DeviceControlCard.js](file:///e:/wokwi/lab3-mobile-app/src/components/DeviceControlCard.js)
- `src/screens/` & [App.js](file:///e:/wokwi/lab3-mobile-app/App.js)
  - [HomeScreen.js](file:///e:/wokwi/lab3-mobile-app/src/screens/HomeScreen.js): Hiển thị trạng thái **ESP32 ONLINE/OFFLINE** (LWT), 5 cảm biến real-time (thêm **Ánh sáng `%`**), cảnh báo đỏ khi `water_level <= 15%`, chuyển `AUTO`/`MANUAL`, điều khiển Bơm/Đèn và hiển thị Mái che.
  - [SettingsScreen.js](file:///e:/wokwi/lab3-mobile-app/src/screens/SettingsScreen.js): Nhập ngưỡng độ ẩm đất `0–100%` qua `ThresholdPolicy` kèm xem trước dải Hysteresis bật/tắt bơm.
  - [ConnectionScreen.js](file:///e:/wokwi/lab3-mobile-app/src/screens/ConnectionScreen.js): Thông số WSS, trạng thái ESP32 LWT, Reconnect thủ công/tự động và Live Log.

---

## 2. Chạy thử trên Expo Go (Android) & Web
```powershell
cd e:\wokwi\lab3-mobile-app
npx expo start
```
*(Chạy `npm install` trước nếu cài trên máy mới.)*
- Quét mã QR trên terminal bằng **Expo Go** (Android) hoặc nhấn **`w`** để chạy trên trình duyệt Web.
