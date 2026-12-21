# Qaswa Fabrications — Pull Latest Version from GitHub & Update Local Server / Laser PC
# Usage (Windows PowerShell):
#   On AORE Fiber Laser PC (Run as Admin):
#     powershell -ExecutionPolicy Bypass -File .\ops\pull-server.ps1 -Target Bridge
#   On Local Office Server PC:
#     powershell -ExecutionPolicy Bypass -File .\ops\pull-server.ps1 -Target OfficeServer
#   Push latest build to Live Hostinger Shared Hosting:
#     powershell -ExecutionPolicy Bypass -File .\ops\pull-server.ps1 -Target Hostinger

param(
  [ValidateSet("Bridge", "OfficeServer", "Hostinger")]
  [string]$Target = "Bridge"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

Write-Output "=== Pulling latest Qaswa Fabrications from GitHub (origin/main) ==="
git pull origin main
if ($LASTEXITCODE -ne 0) { throw "git pull failed!" }

if ($Target -eq "Bridge") {
  Write-Output "=== Building QaswaBridge (CypCutE + Admin USBSTOR Control) ==="
  Set-Location (Join-Path $repoRoot "qaswa-bridge")
  npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install failed!" }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed!" }

  $task = Get-ScheduledTask -TaskName "QaswaCypCutBridge" -ErrorAction SilentlyContinue
  if ($task) {
    Write-Output "Restarting QaswaCypCutBridge scheduled task..."
    Stop-ScheduledTask -TaskName "QaswaCypCutBridge" -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
    Start-ScheduledTask -TaskName "QaswaCypCutBridge"
    Start-Sleep -Seconds 2
    $h = Invoke-RestMethod -Uri "http://127.0.0.1:47821/health" -TimeoutSec 5
    Write-Output ("Bridge healthy -> Server=" + $h.serverUrl + " | CypCutEFound=" + $h.cypCutConfigured + " | USB=" + $h.usbStorageState)
  } else {
    Write-Output "Run install-bridge-autostart.ps1 in an Administrator PowerShell to register auto-start."
  }
}
elseif ($Target -eq "OfficeServer") {
  Write-Output "=== Updating Node.js + Prisma Office Server ==="
  Set-Location (Join-Path $repoRoot "backend")
  npm install
  if ($LASTEXITCODE -ne 0) { throw "backend npm install failed!" }
  npx prisma generate
  if ($LASTEXITCODE -ne 0) { throw "prisma generate failed!" }
  npx prisma db push
  if ($LASTEXITCODE -ne 0) { throw "prisma db push failed!" }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "backend build failed!" }
  Write-Output "Office Server updated! Restart the Qaswa API task or run ops\start-office-server.ps1."
}
elseif ($Target -eq "Hostinger") {
  Write-Output "=== Building & Deploying to Live Hostinger Shared Hosting ==="
  powershell -ExecutionPolicy Bypass -File (Join-Path $repoRoot "ops\deploy-shared-hosting.ps1") -ApiUrl "https://qaswafabrications.com"
}
