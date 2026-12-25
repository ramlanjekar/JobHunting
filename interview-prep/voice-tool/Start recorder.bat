@echo off
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 6 >nul & start http://localhost:8765"
venv\Scripts\python server.py
pause
