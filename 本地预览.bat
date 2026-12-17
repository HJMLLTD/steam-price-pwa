@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动本地预览服务器...
start "" "http://localhost:3000"
node dev-server.mjs
pause
