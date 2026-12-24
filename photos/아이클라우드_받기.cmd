@echo off
chcp 65001 >nul
python -I -X utf8 "%~dp0icloud.py" %*
pause
