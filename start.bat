@echo off
rem tierlist for Windows — double-click to start.
rem Needs Python 3 (https://www.python.org/downloads/). The server only
rem listens on 127.0.0.1 and stops itself a couple of minutes after you
rem close the browser tab, same as on Linux/macOS.
setlocal
cd /d "%~dp0"
set "PORT=8765"

rem Find Python: py launcher first, then python on PATH.
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo tierlist needs Python 3. Install it from https://www.python.org/downloads/
  echo ^(tick "Add python.exe to PATH" during install^), then run this again.
  pause
  exit /b 1
)

rem Already running? Just open the browser.
powershell -NoProfile -Command "try { Invoke-RestMethod -TimeoutSec 2 http://localhost:%PORT%/api/health | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  start http://localhost:%PORT%/
  echo tierlist is already running - opened http://localhost:%PORT%/
  exit /b 0
)

echo Starting tierlist on http://localhost:%PORT%/
start "tierlist server (close this window to stop)" /min cmd /c "%PY% server.py %PORT% && pause"
rem Give it a moment, then open the browser.
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { Invoke-RestMethod -TimeoutSec 1 http://localhost:%PORT%/api/health | Out-Null; break } catch { Start-Sleep -Milliseconds 200 } }"
start http://localhost:%PORT%/
endlocal
