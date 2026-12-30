@echo off
setlocal
cd /d "%~dp0"
where pwsh.exe >nul 2>nul
if errorlevel 1 (
  echo PowerShell 7.2 or newer is required. Please install it and try again.
  pause
  exit /b 1
)
pwsh.exe -NoLogo -NoProfile -File "%~dp0install-windows.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" echo Installation did not finish. See the error above.
pause
exit /b %result%
