@echo off
chcp 65001 >nul
node "%~dp0sort.js" "%~1"
pause
