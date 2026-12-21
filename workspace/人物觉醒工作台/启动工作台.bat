@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Renwu Juexing Workbench v8.5 Bridge

if not exist "网络桥接.py" (
  echo [ERROR] Cannot find 网络桥接.py in %CD%
  pause
  exit /b 1
)

rem 1) Already listening on 8791: only open the page, never start a second bridge
netstat -ano | findstr /r /c:":8791 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo Workbench v8.5 is already running. Opening http://127.0.0.1:8791/
  start "" "http://127.0.0.1:8791/"
  exit /b 0
)

rem 2) Locate Python: python first, then py -3
set "PY="
where python >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY (
  where py >nul 2>nul
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  echo [ERROR] Python 3 not found. Install Python 3 with Add to PATH.
  pause
  exit /b 1
)

echo Starting bridge service. Browser opens when health check passes...

rem 3) Background watcher: open browser ONLY after /api/health returns 200
start "" /min C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -Command "$u='http://127.0.0.1:8791/'; $ok=$false; for($i=0;$i -lt 120;$i++){ try{ $r=Invoke-WebRequest -UseBasicParsing -Uri ($u+'api/health') -TimeoutSec 1; if($r.StatusCode -eq 200){ $ok=$true; break } }catch{}; Start-Sleep -Milliseconds 500 }; if($ok){ Start-Process $u }"

rem 4) Foreground keep-alive: auto restart 5s after unexpected exit.
rem    Closing this console window stops the bridge completely.
:loop
%PY% 网络桥接.py --port 8791
echo.
echo [INFO] Bridge exited. Restarting in 5 seconds. Close this window to stop.
C:\Windows\System32\ping.exe -n 6 127.0.0.1 >nul
goto loop
