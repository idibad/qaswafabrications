@echo off
title Qaswa Fabrications — CypCutE & USB-Lock Bridge Agent
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo Please install Node.js 20 LTS from https://nodejs.org/ and double-click this file again.
  pause
  exit /b 1
)

net session >nul 2>&1
if errorlevel 1 (
  echo [NOTE] Not running as Windows Administrator.
  echo        CypCutE file launch will work, but USB Mass Storage Lock/Unlock requires
  echo        right-click -^> "Run as administrator" or running install-bridge-autostart.ps1 as Admin.
  echo.
)

if not exist "dist\index.js" (
  echo Building Qaswa CypCutE Bridge...
  call npm install
  call npm run build
)

echo Starting Qaswa CypCutE Bridge Agent...
node dist\index.js
if errorlevel 1 (
  echo.
  echo [ERROR] QaswaBridge exited with an error. Check config.json and internet connection.
  pause
)
