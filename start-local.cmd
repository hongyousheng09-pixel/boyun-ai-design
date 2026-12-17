@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PORT=3001"
set "APP_URL=http://127.0.0.1:%PORT%"
set "LOGIN_URL=%APP_URL%/admin/login"
title Boyun AI Design
where node >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
powershell -NoProfile -Command "try { $health = Invoke-RestMethod ($env:APP_URL + '/api/health') -TimeoutSec 2; $html = (Invoke-WebRequest $env:APP_URL -UseBasicParsing -TimeoutSec 2).Content; if ($health.ok -and $health.db -eq 'sqlite' -and $html.Contains(([char]0x535A).ToString() + [char]0x97F5)) { exit 0 } } catch {} exit 1"
if not errorlevel 1 goto :running
if not exist "node_modules\.bin\vite.cmd" goto :install
fc /b package-lock.json node_modules\.boyun-installed-lock >nul 2>&1
if not errorlevel 1 goto :build
:install
call npm.cmd ci --include=dev --cache "D:\Downloads\npm-cache" --no-audit --no-fund
if errorlevel 1 goto :failed
copy /y package-lock.json node_modules\.boyun-installed-lock >nul || goto :failed
:build
call npm.cmd run build
if errorlevel 1 goto :failed
echo Starting %APP_URL% - press Ctrl+C in this window to stop.
if /i not "%~1"=="--no-browser" start "" /b powershell -NoProfile -Command "foreach ($attempt in 1..30) { Start-Sleep -Seconds 1; try { if ((Invoke-RestMethod ($env:APP_URL + '/api/health') -TimeoutSec 1).ok) { Start-Process $env:LOGIN_URL; break } } catch {} }"
node server/index.mjs
if errorlevel 1 goto :failed
exit /b 0
:running
echo Already running at %APP_URL%
if /i not "%~1"=="--no-browser" start "" "%LOGIN_URL%"
exit /b 0
:missing
echo Install Node.js 24 with npm and try again.
:failed
echo Startup failed. See the message above.
if /i not "%~1"=="--no-browser" pause
exit /b 1
