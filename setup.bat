@echo off
rem tierlist for Windows — run once after unzipping: creates a "tierlist"
rem shortcut on your Desktop and Start Menu that launches start.bat.
rem Remove anytime by deleting the shortcut.
setlocal
set "DIR=%~dp0"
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
