@echo off
setlocal
cd /d "%~dp0"

start "Reach Intelligence API" cmd /k "cd /d %~dp0backend && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8787 --reload"
start "Reach Intelligence UI" cmd /k "cd /d %~dp0frontend && npm run dev"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"
endlocal
