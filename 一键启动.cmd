@echo off
chcp 65001 >nul
title Boyun AI - Quick Start
cd /d "%~dp0"

echo ============================================================
echo   Boyun AI Design Platform - Quick Start
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.13+.
  pause
  exit /b 1
)

if not exist node_modules (
  echo [INFO] Installing dependencies, please wait...
  call npm install
)

echo [1/3] Starting backend on port 3001 ...
start "Boyun-Backend" cmd /k "cd /d "%~dp0" && node server/index.mjs"

echo [2/3] Starting frontend on port 5173 ...
start "Boyun-Frontend" cmd /k "cd /d "%~dp0" && npm run dev -- --host 127.0.0.1"

echo [3/3] Waiting for services (up to ~60s) ...
set /a tries=0
:waitloop
set /a tries+=1
curl -s -o nul http://127.0.0.1:3001/api/health
set be=%errorlevel%
curl -s -o nul http://127.0.0.1:5173/
set fe=%errorlevel%
if %be%==0 if %fe%==0 goto ready
if %tries% GEQ 60 goto timeout
ping -n 2 127.0.0.1 >nul
goto waitloop

:ready
echo.
echo [OK] Both services are ready. Opening browser ...
start "" "http://127.0.0.1:5173/"
echo.
echo Demo URL: http://127.0.0.1:5173/
echo Keep the two service windows OPEN. Close them to stop servers.
echo.
pause
exit /b 0

:timeout
echo.
echo [WARN] Timeout. Check the two service windows for errors.
echo Common causes: port in use, npm install failed, Node ^< 22.13.
echo.
pause
exit /b 1
