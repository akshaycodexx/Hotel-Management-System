@echo off
title RMS Firewall Setup
echo ========================================================
echo   Adding Windows Firewall Inbound Rules for RMS
echo ========================================================
echo.

:: Check for admin rights and auto-elevate
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Requesting Administrator permissions...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process cmd -ArgumentList '/c \"%~f0\"' -Verb RunAs"
    exit /b
)

echo Adding rule for Vite Frontend (Port 5173)...
netsh advfirewall firewall delete rule name="RMS Vite Frontend (Port 5173)" >nul 2>&1
netsh advfirewall firewall add rule name="RMS Vite Frontend (Port 5173)" dir=in action=allow protocol=TCP localport=5173 profile=any

echo Adding rule for PHP Backend (Port 8000)...
netsh advfirewall firewall delete rule name="RMS PHP Backend (Port 8000)" >nul 2>&1
netsh advfirewall firewall add rule name="RMS PHP Backend (Port 8000)" dir=in action=allow protocol=TCP localport=8000 profile=any

echo.
echo ========================================================
echo [SUCCESS] Windows Firewall rules added successfully!
echo Ports 5173 and 8000 are now open for all Wi-Fi networks.
echo Mobile devices on the same Wi-Fi can now connect freely!
echo ========================================================
echo.
pause

