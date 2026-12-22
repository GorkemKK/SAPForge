@echo off
chcp 65001 >nul
title SAPForge Configurator Workbench
cd /d "%~dp0"

echo ========================================================
echo   SAPForge - ERP Configurator ^& Live Sandbox Portal
echo ========================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js was not found. Please install Node.js v22.5+: https://nodejs.org
  pause
  exit /b 1
)

if not exist "%~dp0portal\server\dist\portal\server\src\index.js" (
  echo [ERROR] Portal server build was not found.
  echo Please run the following command in the project directory first:
  echo   npm run build
  echo.
  pause
  exit /b 1
)

echo [Starting] Opening http://localhost:3001 ...
start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "http://localhost:3001""
node "%~dp0portal\server\dist\portal\server\src\index.js"
if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [ERROR] SAPForge server stopped unexpectedly.
  pause
)