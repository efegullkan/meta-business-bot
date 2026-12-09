@echo off
setlocal
chcp 65001 >nul 2>&1
title Meta Business Bot - Stop

cd /d "%~dp0..\.."

if exist "data\bot.pid" goto check
echo [INFO] No PID file found - the bot does not seem to be running.
timeout /t 3 >nul
exit /b 0

:check
set /p BOT_PID=<data\bot.pid

rem Only kill the process if it really is this bot (never another Node.js app)
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter 'ProcessId=%BOT_PID%' -ErrorAction SilentlyContinue; if ($p -and $p.CommandLine -match 'src[\\/]index\.js') { exit 0 } else { exit 1 }" >nul 2>&1
if not errorlevel 1 goto kill
echo [INFO] Process %BOT_PID% is not running the bot. Removing stale PID file.
del "data\bot.pid" >nul 2>&1
timeout /t 3 >nul
exit /b 0

:kill
echo [INFO] Stopping the bot (PID %BOT_PID%)...
taskkill /PID %BOT_PID% /T /F >nul 2>&1
del "data\bot.pid" >nul 2>&1
echo [OK] Bot stopped.
timeout /t 3 >nul
endlocal
