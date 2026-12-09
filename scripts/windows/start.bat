@echo off
setlocal
chcp 65001 >nul 2>&1
title Meta Business Bot

rem Run from the project root (this file lives in scripts\windows)
cd /d "%~dp0..\.."

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node.js 22 LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  echo [ERROR] .env file not found. Copy .env.example to .env and fill in your values.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist "data\logs" mkdir "data\logs"

rem Refuse to start twice: check whether the PID file points to a live bot process
if not exist "data\bot.pid" goto launch
set /p OLD_PID=<data\bot.pid
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter 'ProcessId=%OLD_PID%' -ErrorAction SilentlyContinue; if ($p -and $p.CommandLine -match 'src[\\/]index\.js') { exit 0 } else { exit 1 }" >nul 2>&1
if errorlevel 1 goto stale
echo [WARN] The bot is already running (PID %OLD_PID%). Run scripts\windows\stop.bat first.
pause
exit /b 1

:stale
del "data\bot.pid" >nul 2>&1

:launch
echo [INFO] Starting Meta Business Bot in the background...
start "Meta Business Bot" /MIN cmd /c "node src\index.js >> data\logs\bot.log 2>&1"

rem Wait (max 15 s) for the server to write its PID file
for /L %%i in (1,1,15) do (
  if exist "data\bot.pid" goto started
  timeout /t 1 /nobreak >nul
)
echo [ERROR] The bot did not start. Last log lines:
powershell -NoProfile -Command "Get-Content data\logs\bot.log -Tail 25"
pause
exit /b 1

:started
set /p BOT_PID=<data\bot.pid
echo.
echo   Bot is running  (PID %BOT_PID%)
echo   Dashboard:      http://localhost:3000
echo   Logs:           data\logs\bot.log
echo   Stop:           scripts\windows\stop.bat
echo.
timeout /t 5 >nul
endlocal
