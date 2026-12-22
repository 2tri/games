@echo off
chcp 65001 >nul
node "%~dp0sort.js" --undo "%~1"
pause
