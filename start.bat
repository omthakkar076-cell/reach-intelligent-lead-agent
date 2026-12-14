@echo off
setlocal
cd /d "%~dp0"

set "PORT=8787"
set "HOST=127.0.0.1"
set "PID_FILE=%~dp0backend\data\server.pid"

if not exist "backend\.venv\Scripts\python.exe" (
    echo [Reach Intelligence] Creating Python virtual environment...
    python -m venv backend\.venv
    backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
)

if not exist "frontend\dist\index.html" (
    echo [Reach Intelligence] Building frontend assets...
    pushd frontend
    call npm install
    call npm run build
    popd
)

if not exist "backend\data" mkdir "backend\data"

echo [Reach Intelligence] Starting server on http://%HOST%:%PORT% ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = Start-Process -FilePath '%~dp0backend\.venv\Scripts\python.exe' -ArgumentList '-m','uvicorn','app.main:app','--host','%HOST%','--port','%PORT%' -WorkingDirectory '%~dp0backend' -WindowStyle Hidden -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id; $ok = $false; for ($i=0; $i -lt 50; $i++) { try { $r = Invoke-WebRequest -Uri 'http://%HOST%:%PORT%/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if ($ok) { Write-Host '[Reach Intelligence] Server is ready.' } else { Write-Host '[Reach Intelligence] Warning: Server took longer than expected to respond.' }"

start "" "http://%HOST%:%PORT%"
echo [Reach Intelligence] Running at http://%HOST%:%PORT%
echo [Reach Intelligence] Double-click stop.bat to shut down the server.
endlocal
