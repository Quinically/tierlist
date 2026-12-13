@echo off
rem tierlist for Windows — double-click to start.
rem Needs Python 3 (https://www.python.org/downloads/). The server only
rem listens on 127.0.0.1 and stops itself a couple of minutes after you
rem close the browser tab, same as on Linux/macOS.
setlocal
cd /d "%~dp0"
set "PORT=8765"

rem Find Python 3.9+: py launcher first, then python on PATH.
rem If missing, try winget install, then fall back to python.org.
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if defined PY %PY% -c "import sys; sys.exit(0 if sys.version_info>=(3,9) else 1)" >nul 2>nul || set "PY="
if not defined PY goto :install_python
goto :python_ready
:install_python
echo Python 3 not found - trying winget install ^(you may see a prompt^)...
where winget >nul 2>nul && winget install -e --id Python.Python.3.13 --accept-source-agreements --accept-package-agreements
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if defined PY %PY% -c "import sys; sys.exit(0 if sys.version_info>=(3,9) else 1)" >nul 2>nul || set "PY="
if defined PY goto :python_ready
echo Could not find or install Python 3 automatically.
echo Opening https://www.python.org/downloads/ - install Python 3, tick "Add python.exe to PATH", then run this again.
start https://www.python.org/downloads/
pause
exit /b 1
:python_ready

rem Already running? Just open the browser.
powershell -NoProfile -Command "try { Invoke-RestMethod -TimeoutSec 2 http://localhost:%PORT%/api/health | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  call :open_app
  echo tierlist is already running - opened http://localhost:%PORT%/
  exit /b 0
)

echo Starting tierlist on http://localhost:%PORT%/
start "tierlist server (close this window to stop)" /min cmd /c "%PY% server.py %PORT% && pause"
rem Give it a moment, then open the browser.
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { Invoke-RestMethod -TimeoutSec 1 http://localhost:%PORT%/api/health | Out-Null; break } catch { Start-Sleep -Milliseconds 200 } }"
call :open_app
endlocal
exit /b 0

rem Open like a proper app: a dedicated Chrome/Edge app window (no tabs
rem or address bar) when one is installed, else the default browser.
rem TIERLIST_PLAIN_BROWSER=1 forces a normal tab.
:open_app
if defined TIERLIST_PLAIN_BROWSER goto :open_plain
set "APP_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "APP_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined APP_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "APP_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined APP_EXE if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "APP_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined APP_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "APP_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined APP_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "APP_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if defined APP_EXE (
  start "" "%APP_EXE%" --app=http://localhost:%PORT%/ --window-size=1400,900 --no-first-run
  exit /b
)
:open_plain
start http://localhost:%PORT%/
exit /b
