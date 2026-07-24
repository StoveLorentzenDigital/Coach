@echo off
REM Start the Coach host
REM Double-click this file, or run it from a terminal.

cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on your PATH.
  echo Install it from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)

echo Coach update host running from http://localhost:4321
echo Close this window ^(or press Ctrl+C^) to stop the host.
echo.

node host.js
