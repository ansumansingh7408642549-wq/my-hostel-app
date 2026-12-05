@echo off
chcp 65001 >nul
title Hostel Management System - Launcher
color 0A
cls
echo ================================================================
echo              HOSTEL / LODGE MANAGEMENT SYSTEM
echo        हॉस्टल मैनेजमेंट सिस्टम (Local + Multi-Device Server)
echo ================================================================
echo.
echo [1] Single PC Offline Mode (Browser me direct index.html kholein)
echo [2] Multi-Device Wi-Fi Server (Node.js - Owner + Tenants Mobile)
echo [3] Python Static Server (http://localhost:8080)
echo.
set /p choice="Apna vikalp chune (1, 2 ya 3, default is 2): "

if "%choice%"=="1" (
    echo.
    echo Offline mode me browser open ho raha hai...
    start "" "%~dp0index.html"
    goto :eof
)

if "%choice%"=="3" (
    echo.
    echo Python Static Server start ho raha hai...
    start http://localhost:8080
    python -m http.server 8080
    goto :eof
)

echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [!] Node.js install nahi hai. Offline browser mode open kiya ja raha hai...
    echo     Multi-device server chalane ke liye https://nodejs.org install karein.
    pause
    start "" "%~dp0index.html"
    goto :eof
)

echo Multi-Device Node.js Server start ho raha hai...
echo Niche dikhne wala "Wi-Fi / Mobile URL" apne Tenants ke phone me kholein!
echo.
start http://localhost:3000
node "%~dp0server.js"
pause
