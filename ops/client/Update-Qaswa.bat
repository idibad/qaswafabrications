@echo off
title Qaswa Fabrications - Secure System Updater
echo ============================================================
echo   Qaswa Fabrications - Secure System Updater
echo ============================================================
echo.

set "SCRIPT_DIR=%~dp0"
if "%~1"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%update-qaswa.ps1" -InstallRoot "%SCRIPT_DIR:~0,-1%"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%update-qaswa.ps1" -InstallRoot "%SCRIPT_DIR:~0,-1%" -LocalZip "%~1"
)

echo.
if %ERRORLEVEL% NEQ 0 (
  echo [FAILED] Update encountered an error. Check logs\updater.log for details.
) else (
  echo [DONE] Qaswa Fabrications is up to date!
)
pause
