@echo off
rem Stop the tierlist server on port 8765 (you normally don't need this:
rem closing the browser tab stops the server by itself).
setlocal
set "PORT=8765"
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { Stop-Process -Id $c.OwningProcess -Force; 'tierlist stopped' } else { 'tierlist is not running' }"
endlocal
