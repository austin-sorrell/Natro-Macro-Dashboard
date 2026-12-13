@echo off
setlocal
where pyw.exe >nul 2>nul || (
  powershell -NoProfile -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Install Python 3.11 or newer with the Windows launcher and Tcl/Tk, then reopen Natro Dashboard.', 'Natro Dashboard')"
  exit /b 1
)
start "" pyw.exe -3 "%~dp0backend\wizard.pyw" --start %*
