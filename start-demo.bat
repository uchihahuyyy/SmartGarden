@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================================
echo   SMART GARDEN v2.0 - KHOI DONG NHANH HE THONG DEMO
echo ============================================================
echo.

if exist "tools\muse2api\.venv\Scripts\uvicorn.exe" (
    echo [1/3] Dang khoi chay Muse AI Gateway (http://127.0.0.1:18610)...
    start "SmartGarden - Muse2API (18610)" /D "%~dp0tools\muse2api" cmd /k ".venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 18610"
) else (
    echo [1/3] Khong thay tools\muse2api - Backend se dung che do AI du phong.
)

timeout /t 2 /nobreak >nul

echo [2/3] Dang khoi chay SmartGarden Backend (http://localhost:4000)...
start "SmartGarden - Backend API (4000)" /D "%~dp0backend" cmd /k "npm start"

timeout /t 3 /nobreak >nul

echo [3/3] Dang khoi chay App Demo Web (http://localhost:8081)...
start "SmartGarden - App Demo Web (8081)" /D "%~dp0lab3-mobile-app" cmd /k "set EXPO_NO_TELEMETRY=1 && npx expo start --web --port 8081"

echo.
echo ============================================================
echo   HOAN TAT! Cac duong dan demo:
echo   - App Demo Web : http://localhost:8081
echo   - Backend Docs : http://localhost:4000/api/docs
echo   - Muse2API UI  : http://127.0.0.1:18610/login.html
echo   - Wokwi ESP32  : https://wokwi.com/projects/482624219253073921
echo ============================================================
echo.
pause
