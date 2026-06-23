@echo off
echo =========================================
echo QR Check App Launcher
echo =========================================
echo.
echo Starting local server...
echo Please do NOT close this black window.
echo.

%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
