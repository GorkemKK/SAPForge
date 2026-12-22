@echo off
chcp 65001 >nul
title SAPForge Configurator Workbench
cd /d "%~dp0"

echo ========================================================
echo   SAPForge — ERP Yapilandirma ve Canli Sandbox Portali
echo ========================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [HATA] Node.js bulunamadi! Lutfen Node.js v22.5+ kurun: https://nodejs.org
  pause
  exit /b 1
)

if not exist "%~dp0portal\server\dist\portal\server\src\index.js" (
  echo [HATA] Portal sunucu derlemesi bulunamadi!
  echo Lutfen once proje klasorunde su komutu calistirin:
  echo   npm run build
  echo.
  pause
  exit /b 1
)

echo [Baslatiliyor] http://localhost:3001 adresinde aciliyor...
start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "http://localhost:3001""
node "%~dp0portal\server\dist\portal\server\src\index.js"
if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [HATA] SAPForge sunucusu beklenmedik sekilde durdu.
  pause
)
