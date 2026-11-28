@echo off
title Restaurant Management System Launcher
echo ========================================================
echo       Restaurant Management System (RMS + BUSY)
echo ========================================================
echo.

:: Detect current Wi-Fi / LAN IPv4 Address
set "CURRENT_IP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4 Address"') do (
    for /f "tokens=1" %%b in ("%%a") do (
        echo %%b | findstr /r "^192\.168\." >nul && if not defined CURRENT_IP set "CURRENT_IP=%%b"
        echo %%b | findstr /r "^10\." >nul && if not defined CURRENT_IP set "CURRENT_IP=%%b"
    )
)
if not defined CURRENT_IP set "CURRENT_IP=192.168.1.176"

echo [OK] Active Wi-Fi IP Detected: %CURRENT_IP%
echo.
echo Starting all 3 services in separate windows...
echo.

:: Auto-sync backend/.env FRONTEND_URL to match detected IP
powershell -NoProfile -Command "$f = '%~dp0backend\.env'; if (Test-Path $f) { $c = [IO.File]::ReadAllText($f); $c = $c -replace 'FRONTEND_URL=.*', ('FRONTEND_URL=http://' + '%CURRENT_IP%' + ':5173'); [IO.File]::WriteAllText($f, $c, [Text.Encoding]::UTF8) }"

:: 1. Start PHP Backend API (with multi-worker concurrency)
start "RMS Backend (PHP API - Port 8000)" cmd /k "cd /d "%~dp0backend" && set PHP_CLI_SERVER_WORKERS=4 && php -S 0.0.0.0:8000 -t public"

:: 2. Start React Frontend
start "RMS Frontend (Vite - Port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

:: 3. Start BUSY Middleware
start "RMS BUSY Middleware" cmd /k "cd /d "%~dp0backend\busy-middleware" && npm start"

echo.
echo ========================================================
echo   Services are running!
echo   - Local Admin PC: http://localhost:5173/admin/login
echo   - Mobile Wi-Fi:   http://%CURRENT_IP%:5173
echo   - Backend API:    http://%CURRENT_IP%:8000/api
echo ========================================================
echo.
echo NOTE: Mobile phone MUST be connected to the SAME Wi-Fi network.
echo If the phone cannot open the link, double-click 'fix_firewall.bat' once.
echo.
pause
