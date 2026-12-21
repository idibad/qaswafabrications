# Qaswa Fabrications — Register Elevated CypCutE & USB-Lock Bridge Auto-Start (Windows)
# Run ONCE in an Administrator PowerShell window on the AORE Fiber Laser PC:
#   powershell -ExecutionPolicy Bypass -File .\install-bridge-autostart.ps1

#Requires -RunAsAdministrator
$ErrorActionPreference = "Stop"
$bridgeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$entryFile = Join-Path $bridgeDir "dist\index.js"
$nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue).Source

if (-not $nodeExe) {
  throw "Node.js 20 LTS not found in PATH. Install from https://nodejs.org/ first."
}
if (-not (Test-Path $entryFile)) {
  throw "dist\index.js not found in $bridgeDir. Copy the built qaswa-bridge folder first."
}

$taskName = "QaswaCypCutBridge"
$action = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$entryFile`"" -WorkingDirectory $bridgeDir
$trigger = New-ScheduledTaskTrigger -AtLogOn
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)

Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "Qaswa Fabrications CypCutE & Admin USB-Lock Bridge (Elevated Interactive, http://127.0.0.1:47821)" | Out-Null
Start-ScheduledTask -TaskName $taskName

Start-Sleep -Seconds 2
try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:47821/health" -TimeoutSec 4
  Write-Output "QaswaCypCutBridge installed with Elevated Admin Rights & running!"
  Write-Output ("  Server URL      : " + $health.serverUrl)
  Write-Output ("  CypCutE Path    : " + $health.cypCutExePath)
  Write-Output ("  CypCutE Found   : " + $health.cypCutConfigured)
  Write-Output ("  USB Storage Now : " + $health.usbStorageState)
  Write-Output ("  Local Endpoint  : http://127.0.0.1:47821")
} catch {
  Write-Warning "Task registered, but health check did not respond yet. Run start-cypcut-bridge.bat as Administrator to view console logs."
}
