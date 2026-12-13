@echo off
rem tierlist for Windows — run once after unzipping: creates a "tierlist"
rem shortcut on your Desktop and Start Menu that launches start.bat.
rem Remove anytime by deleting the shortcut.
setlocal
set "DIR=%~dp0"

rem Make sure Python 3.9+ exists first (same assisted install as start.bat).
rem Even if this fails, still create the shortcut — start.bat retries.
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
echo Warning: Python 3 is still missing. The shortcut below will try again
echo when launched; or install from https://www.python.org/downloads/
echo ^(tick "Add python.exe to PATH"^).
:python_ready

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$dir = $env:DIR;" ^
  "foreach ($loc in @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'tierlist.lnk'))) {" ^
  "  $path = if ($loc -like '*.lnk') { $loc } else { Join-Path $loc 'tierlist.lnk' };" ^
  "  $s = $ws.CreateShortcut($path);" ^
  "  $s.TargetPath = Join-Path $dir 'start.bat';" ^
  "  $s.WorkingDirectory = $dir;" ^
  "  $s.IconLocation = (Join-Path $dir 'tierlist2.ico');" ^
  "  $s.Description = 'tierlist — local watchlist poster wall';" ^
  "  $s.Save(); Write-Host ('created ' + $path)" ^
  "}"
echo.
echo Done — look for "tierlist" on your Desktop / Start Menu.
echo Tip: right-click the shortcut -^> Properties to pin it to the taskbar.
pause
endlocal
