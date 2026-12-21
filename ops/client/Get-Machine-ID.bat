@echo off
title Qaswa Fabrications - Machine Hardware ID
echo ============================================================
echo   Qaswa Fabrications - Hardware License ID
echo ============================================================
echo.
set "SCRIPT_DIR=%~dp0"
for /f "delims=" %%i in ('node "%SCRIPT_DIR%runtime\launcher.cjs" --machine-id') do set "MID=%%i"
echo   Your Machine ID : %MID%
echo.
echo %MID%| clip
echo   (Copied to clipboard! Paste and send to Qaswa Fabrications support
echo    to receive your signed license.qaswa file.)
echo.
echo ============================================================
pause
