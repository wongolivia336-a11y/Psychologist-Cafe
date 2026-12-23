@echo off
setlocal
cd /d "%~dp0"
node scripts/demo.mjs stop
if errorlevel 1 pause
