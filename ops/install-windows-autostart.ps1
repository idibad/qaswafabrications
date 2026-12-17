# Qaswa Fabrications — Native Windows Auto-Start Installer (No Linux / No PM2 Required)
# Run once in an Administrator PowerShell on the Reserved Windows Office Server PC.
# Registers the Fastify Backend API to start automatically at Windows boot (before login)
# and automatically restart if it ever stops unexpectedly.

param(
  [string]$ProjectRoot = "C:\Users\ibads\Desktop\qaswafabrication",
  [string]$BackupRoot = "E:\QaswaBackups",
  [string]$PgPassword = "1234",
  [switch]$SkipBackupTask
)

$ErrorActionPreference = "Stop"

$nodeExe = (Get-Command node -ErrorAction Stop).Source
$backendDir = Join-Path $ProjectRoot "backend"
$serverEntry = Join-Path $backendDir "dist\server.js"

if (-not (Test-Path $serverEntry)) {
  Write-Output "Building backend first..."
  Set-Location $backendDir
  npx prisma generate
  npm run build
}

# 1. Windows Firewall rule for Workshop LAN (Private network only)
$fwRule = Get-NetFirewallRule -DisplayName "Qaswa API (LAN 4000)" -ErrorAction SilentlyContinue
if (-not $fwRule) {
  New-NetFirewallRule -DisplayName "Qaswa API (LAN 4000)" -Direction Inbound -Protocol TCP -LocalPort 4000 -Profile Private -Action Allow | Out-Null
  Write-Output "[OK] Windows Firewall rule added for LAN TCP 4000."
}

# 2. Register Qaswa API in Windows Task Scheduler (runs as SYSTEM at Windows startup)
$apiAction = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$serverEntry`"" -WorkingDirectory $backendDir
$apiTrigger = New-ScheduledTaskTrigger -AtStartup
$apiPrincipal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$apiSettings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask `
  -TaskName "Qaswa Fabrications API" `
  -Action $apiAction `
  -Trigger $apiTrigger `
  -Principal $apiPrincipal `
  -Settings $apiSettings `
  -Force | Out-Null

Write-Output "[OK] Registered Windows boot service task: 'Qaswa Fabrications API'"
Write-Output "     To start now: Start-ScheduledTask -TaskName 'Qaswa Fabrications API'"
Write-Output "     To stop now : Stop-ScheduledTask -TaskName 'Qaswa Fabrications API'"

# 3. Register Nightly 2:00 AM Backup Task (PostgreSQL + CAD Vault + Audit Logs)
if (-not $SkipBackupTask) {
  $backupScript = Join-Path $ProjectRoot "ops\backup-qaswa.ps1"
  $bakAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$backupScript`" -ProjectRoot `"$ProjectRoot`" -BackupRoot `"$BackupRoot`" -PgPassword `"$PgPassword`""
  $bakTrigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
  $bakPrincipal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
  $bakSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

  Register-ScheduledTask `
    -TaskName "Qaswa Nightly Backup" `
    -Action $bakAction `
    -Trigger $bakTrigger `
    -Principal $bakPrincipal `
    -Settings $bakSettings `
    -Force | Out-Null

  Write-Output "[OK] Registered Windows nightly backup task: 'Qaswa Nightly Backup' (02:00 AM -> $BackupRoot)"
}

Write-Output ""
Write-Output "Windows Office Server auto-start setup complete!"
