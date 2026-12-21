# Qaswa Fabrications — Client First-Time Installer (Runs on Client's Windows Office Server PC)
# Registers the encrypted launcher.cjs as a Windows SYSTEM boot service + nightly backup + nightly auto-update.

param(
  [string]$InstallRoot = $PSScriptRoot,
  [string]$BackupRoot = "D:\QaswaBackups",
  [string]$PgPassword = "",
  [switch]$EnableAutoUpdate
)

$ErrorActionPreference = "Stop"

$nodeExe = (Get-Command node -ErrorAction Stop).Source
$runtimeDir = Join-Path $InstallRoot "runtime"
$launcher = Join-Path $runtimeDir "launcher.cjs"
$licenseFile = Join-Path $InstallRoot "license.qaswa"
$envFile = Join-Path $InstallRoot ".env"

if (-not (Test-Path $launcher)) { throw "Encrypted runtime not found at $launcher" }
if (-not (Test-Path $licenseFile)) {
  Write-Output "[ACTION REQUIRED] license.qaswa not found in $InstallRoot"
  Write-Output "Run Get-Machine-ID.bat and send the ID to Qaswa Fabrications to receive license.qaswa."
  exit 1
}
if (-not (Test-Path $envFile)) {
  Copy-Item (Join-Path $InstallRoot ".env.example") $envFile
  Write-Output "[ACTION REQUIRED] Created .env from .env.example — edit .env with your PostgreSQL password & secrets, then re-run this installer."
  exit 1
}

Write-Output "[1/4] Verifying hardware license & encrypted runtime integrity..."
node $launcher --verify-only
if ($LASTEXITCODE -ne 0) { throw "Security verification failed!" }

Write-Output "[2/4] Installing production runtime dependencies..."
Push-Location $runtimeDir
if (-not (Test-Path (Join-Path $runtimeDir "node_modules"))) {
  npm install --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
}
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([^#=\s]+)\s*=\s*(.*)\s*$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2].Trim().Trim('"').Trim("'"), "Process")
  }
}
npx prisma generate --schema .\prisma\schema.prisma
npx prisma db push --schema .\prisma\schema.prisma --skip-generate
Pop-Location

Write-Output "[3/4] Configuring Windows Firewall & Auto-Start Service..."
$fwRule = Get-NetFirewallRule -DisplayName "Qaswa API (LAN 4000)" -ErrorAction SilentlyContinue
if (-not $fwRule) {
  New-NetFirewallRule -DisplayName "Qaswa API (LAN 4000)" -Direction Inbound -Protocol TCP -LocalPort 4000 -Profile Private -Action Allow | Out-Null
}

$apiAction = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$launcher`"" -WorkingDirectory $InstallRoot
$apiTrigger = New-ScheduledTaskTrigger -AtStartup
$apiPrincipal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$apiSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName "Qaswa Fabrications API" -Action $apiAction -Trigger $apiTrigger -Principal $apiPrincipal -Settings $apiSettings -Force | Out-Null

if ($EnableAutoUpdate) {
  Write-Output "[4/4] Enabling nightly 3:00 AM automatic signed updates..."
  $updScript = Join-Path $InstallRoot "update-qaswa.ps1"
  $updAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$updScript`" -InstallRoot `"$InstallRoot`" -Silent"
  $updTrigger = New-ScheduledTaskTrigger -Daily -At 3:00AM
  Register-ScheduledTask -TaskName "Qaswa Auto-Updater" -Action $updAction -Trigger $updTrigger -Principal $apiPrincipal -Settings $apiSettings -Force | Out-Null
} else {
  Write-Output "[4/4] Manual updates enabled (double-click Update-Qaswa.bat anytime)."
}

Start-ScheduledTask -TaskName "Qaswa Fabrications API"
Write-Output ""
Write-Output "[DONE] Qaswa Fabrications encrypted Office Server is installed and running!"
