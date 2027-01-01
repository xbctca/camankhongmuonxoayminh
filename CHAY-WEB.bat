@echo off
cd /d "%~dp0"
echo Dang khoi dong web truyen tai http://localhost:3456 ...
start "" http://localhost:3456
node server.js
pause
