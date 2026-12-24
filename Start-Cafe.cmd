@echo off
setlocal
cd /d "%~dp0"
node scripts/demo.mjs
if errorlevel 1 (
  echo Demo check failed. See .audit\demo.log
  pause
  exit /b 1
)
start "" "http://127.0.0.1:3237/?lang=zh"
