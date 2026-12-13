@echo off
setlocal
cd /d "%~dp0"

set "PID_FILE=%~dp0backend\data\server.pid"

if exist "%PID_FILE%" (
    for /f "usebackq delims=" %%P in ("%PID_FILE%") do (
        echo [Reach Intelligence] Stopping server PID %%P ...
        taskkill /PID %%P /T /F >nul 2>&1
    )
    del /q "%PID_FILE%" >nul 2>&1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name = 'python.exe'\" | Where-Object { $_.CommandLine -like '*uvicorn*app.main:app*8787*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo [Reach Intelligence] Server stopped. (Your Agent Reach browser profile and data are untouched.)
endlocal
