# -*- coding: utf-8 -*-
"""
人物觉醒工作台 · 启动端唯一生成源

用法：python 生成启动端.py

以后任何启动端改动，只改本脚本的模板，然后重新运行它。
禁止用 sed / 文本编辑器直接改 .bat —— Git Bash 的 sed 会把 CRLF 转成 LF，
导致 cmd 解析错位（set -> 'et'、errorlevel -> 'orlevel'、if exist -> 'st'），
这是此前桌面启动端失效的根因。
"""

import os

ROOT = r"C:\Users\Admin\WorkBuddy\2026-12-18-22-03-41\人物觉醒工作台"
PROJ = r"F:\CDisk\Users\Admin\WorkBuddy\2026-12-18-22-03-41\人物觉醒工作台"
DESKTOP = os.path.join(r"F:\Users\Admin\Desktop", "人物觉醒工作台 v8.5.bat")
DESKTOP_FIX = os.path.join(r"F:\Users\Admin\Desktop", "人物觉醒工作台 一键修复.bat")
DRYRUN = os.path.join(ROOT, "data", "_launcher_dryrun.bat")

# 项目内启动端：唯一业务逻辑源。桌面端只做路径检测后 call 它。
PROJECT_TMPL = """@echo off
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
start "" /min C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoProfile -WindowStyle Hidden -Command "$u='http://127.0.0.1:8791/'; $ok=$false; for($i=0;$i -lt 120;$i++){ try{ $r=Invoke-WebRequest -UseBasicParsing -Uri ($u+'api/health') -TimeoutSec 1; if($r.StatusCode -eq 200){ $ok=$true; break } }catch{}; Start-Sleep -Milliseconds 500 }; if($ok){ Start-Process $u }"

rem 4) Foreground keep-alive: auto restart 5s after unexpected exit.
rem    Closing this console window stops the bridge completely.
:loop
%PY% 网络桥接.py --port 8791
echo.
echo [INFO] Bridge exited. Restarting in 5 seconds. Close this window to stop.
C:\\Windows\\System32\\ping.exe -n 6 127.0.0.1 >nul
goto loop
"""

# 桌面启动端：极简，只检测项目目录并委托给项目启动端（逻辑单一来源）
DESKTOP_TMPL = """@echo off
chcp 65001 >nul
title Renwu Juexing Workbench v8.5 Launcher
set "PROJ=""" + PROJ + """"
if not exist "%PROJ%\\启动工作台.bat" (
  echo [ERROR] Launcher not found: %PROJ%\\启动工作台.bat
  echo Please keep the workbench folder at its original location.
  pause
  exit /b 1
)
cd /d "%PROJ%"
call "%PROJ%\\启动工作台.bat"
"""

# 桌面独立一键修复端：页面打不开、桥接起不来时也能诊断并修复常见故障
FIX_TMPL = """@echo off
chcp 65001 >nul
title Renwu Juexing Workbench One Click Repair
set "PROJ=""" + PROJ + """"
if not exist "%PROJ%\\网络桥接.py" (
  echo [ERROR] Cannot find bridge script: %PROJ%\\网络桥接.py
  pause
  exit /b 1
)
cd /d "%PROJ%"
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
echo Diagnosing and repairing workbench...
%PY% 网络桥接.py --selfheal
echo.
echo Done. You can close this window.
pause
"""

# 自检用 dry-run：与桌面端同样的 PROJ 与编码，但绝不启动服务
DRYRUN_TMPL = """@echo off
chcp 65001 >nul
set "PROJ=""" + PROJ + """"
cd /d "%PROJ%"
if errorlevel 1 (echo RESULT=CDFAIL) else (echo RESULT=CDOK)
if exist "%PROJ%\\网络桥接.py" (echo FILE=OK) else (echo FILE=MISSING)
if exist "%PROJ%\\启动工作台.bat" (echo LAUNCHER=OK) else (echo LAUNCHER=MISSING)
if exist "%PROJ%\\人物觉醒工作台.html" (echo HTML=OK) else (echo HTML=MISSING)
"""


def write_bat(path, text):
    # 先统一成 LF，再一次性转成 CRLF：保证任何来源都不会混入裸 LF
    raw = text.replace("\r\n", "\n").replace("\r", "\n")
    raw = raw.encode("utf-8").replace(b"\n", b"\r\n")
    with open(path, "wb") as f:
        f.write(raw)
    # 生成后自检
    if raw.startswith(b"\xef\xbb\xbf"):
        raise RuntimeError("BOM found in " + path)
    if b"\n" in raw.replace(b"\r\n", b""):
        raise RuntimeError("bare LF found in " + path)
    print("written: %s (%d bytes, UTF-8 no BOM, CRLF)" % (path, len(raw)))


def main():
    os.makedirs(os.path.dirname(DRYRUN), exist_ok=True)
    write_bat(os.path.join(ROOT, "启动工作台.bat"), PROJECT_TMPL)
    write_bat(DESKTOP, DESKTOP_TMPL)
    write_bat(DESKTOP_FIX, FIX_TMPL)
    write_bat(DRYRUN, DRYRUN_TMPL)
    print("done. run: node test-launcher.js")


if __name__ == "__main__":
    main()
