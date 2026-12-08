@echo off
title Install Punch Sync
cd /d "%~dp0"
echo Punch Sync sends the machine punches to your server by itself.
call "Start Punch Sync.cmd" --install-startup
if errorlevel 1 exit /b 1
echo.
echo Checking the server ...
call "Start Punch Sync.cmd" --test
if errorlevel 1 (
  echo.
  echo The server did not accept this. Punch Sync will still start, and keeps trying.
)
start "Punch Sync" /min "%~dp0Start Punch Sync.cmd" --quiet
echo.
echo Done. Punch Sync is running and starts again whenever you sign in to Windows. You can close this window.
pause
