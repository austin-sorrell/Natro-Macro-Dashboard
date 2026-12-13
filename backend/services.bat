@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "DASH_ROOT=%~dp0..\"
if /I "%~1"=="collector" goto collector
if /I "%~1"=="dashboard" goto dashboard
cd /d "%DASH_ROOT%" || exit /b 1
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS on this PC, then double-click this file again.
  goto setup_failed
)
if not exist "backend\.venv\Scripts\python.exe" (
  echo Preparing Python for the collector...
  py -3 -m venv "backend\.venv"
  if errorlevel 1 (
    echo Install Python 3.11 or newer with the Windows Python launcher.
    goto setup_failed
  )
)
fc /b "backend\requirements.txt" "backend\.venv\installed-requirements.txt" >nul 2>nul
if errorlevel 1 (
  echo Installing collector dependencies...
  "backend\.venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt" || goto setup_failed
  copy /y "backend\requirements.txt" "backend\.venv\installed-requirements.txt" >nul || goto setup_failed
)
if not exist "backend\.env" copy "backend\.env.example" "backend\.env" >nul
if not exist "frontend\node_modules\next\dist\bin\next" goto build_frontend
if not exist "frontend\.next\BUILD_ID" goto build_frontend
fc /b "frontend\package.json" "frontend\.next\built-package.json" >nul 2>nul
if not errorlevel 1 goto launch

:build_frontend
cd /d "%DASH_ROOT%frontend" || goto setup_failed
echo Installing and building the dashboard. The first run can take several minutes.
call npm.cmd ci --include=dev || goto setup_failed
call npm.cmd run build || goto setup_failed
copy /y "package.json" ".next\built-package.json" >nul || goto setup_failed

:launch
exit /b 0

:setup_failed
exit /b 1

:port_free
powershell.exe -NoProfile -Command "if (Get-NetTCPConnection -LocalPort %1 -State Listen -ErrorAction SilentlyContinue) { exit 1 }; exit 0"
if errorlevel 1 (
  echo Port %1 already has a listener. Skipping a second service on this port.
  exit /b 1
)
exit /b 0

:collector
cd /d "%DASH_ROOT%backend" || exit /b 1
:run_collector
".venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000
call :retry_if_free 8000
if not errorlevel 1 goto run_collector
exit /b 1

:dashboard
cd /d "%DASH_ROOT%frontend" || exit /b 1
:run_dashboard
call npm.cmd run start
call :retry_if_free 3000
if not errorlevel 1 goto run_dashboard
exit /b 1

:retry_if_free
echo [%date% %time%] Service on port %1 exited. Checking for restart in 10 seconds.
powershell.exe -NoProfile -Command "Start-Sleep -Seconds 10"
call :port_free %1
exit /b %errorlevel%
