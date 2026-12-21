@echo off
title Qaswa Fabrications - Encrypted CypCut Bridge
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"
node "%SCRIPT_DIR%runtime\launcher.cjs" --target=bridge
pause
