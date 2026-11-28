@echo off
title Sync RMS Menu to BUSY 21
echo ========================================================
echo       Sync Restaurant Menu and Categories into BUSY 21
echo ========================================================
echo.
echo NOTE: If BUSY 21 is currently open, please close it for
echo 5 seconds so the script can write to the BUSY database file.
echo.
set "SCRIPT_PATH=%~dp0scripts\sync_all_to_busy_bds.ps1"
if not exist "%SCRIPT_PATH%" set "SCRIPT_PATH=C:\Users\AKSHAY\Desktop\NSG Software\Restaurant-Management-System-RMS\scripts\sync_all_to_busy_bds.ps1"
powershell -ExecutionPolicy Bypass -NoProfile -File "%SCRIPT_PATH%"
echo.
echo If BUSY was open or you prefer XML Import inside BUSY:
echo Open BUSY -> Administration -> Data Export/Import -> XML Import
echo and select file: C:\BusyWin\BUSY_Masters_Restaurant_Import.xml
echo.
pause
