# Qaswa Fabrications — Source-Free Client Installation Package Builder (Vendor Only)
# Produces a clean, ready-to-deliver client folder in client-packages/<ClientName>/
# containing ZERO source code (only AES-256-GCM encrypted runtime, signed license, and updater).
#
# Usage:
#   .\ops\build-client-package.ps1 -ClientName "Al-Noor Steel" -Version "1.1.0" -MachineId "QF-XXXX-XXXX-XXXX-XXXX"

param(
  [Parameter(Mandatory = $true)]
  [string]$ClientName,
  [string]$Version = "1.0.0",
  [string]$MachineId = "",
  [string]$Expires = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$safeName = $ClientName -replace '[^a-zA-Z0-9_-]+', '_'
$outDir = Join-Path $projectRoot "client-packages\$safeName"
$stagingRuntime = Join-Path $projectRoot "releases\staging\v$Version\runtime"

if (-not (Test-Path $stagingRuntime)) {
  Write-Output "Building encrypted release v$Version first..."
  node (Join-Path $projectRoot "ops\release\build-release.mjs") --version $Version
  if ($LASTEXITCODE -ne 0) { throw "Release build failed!" }
}

if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

# Copy ONLY encrypted runtime + client helper scripts (ZERO src/ files!)
Copy-Item -Path $stagingRuntime -Destination (Join-Path $outDir "runtime") -Recurse -Force
Copy-Item -Path (Join-Path $projectRoot "ops\client\*") -Destination $outDir -Force
Copy-Item -Path (Join-Path $projectRoot "backend\.env.example") -Destination (Join-Path $outDir ".env.example") -Force

if ($MachineId) {
  $licArgs = @(
    (Join-Path $projectRoot "ops\release\issue-license.mjs"),
    "--client", $ClientName,
    "--machine", $MachineId,
    "--out", (Join-Path $outDir "license.qaswa")
  )
  if ($Expires) { $licArgs += @("--expires", $Expires) }
  node @licArgs
  if ($LASTEXITCODE -ne 0) { throw "License generation failed!" }
}

Write-Output ""
Write-Output "=================================================================="
Write-Output " SOURCE-FREE CLIENT PACKAGE READY"
Write-Output "=================================================================="
Write-Output " Folder : $outDir"
Write-Output " Files  : runtime\ (AES-256-GCM encrypted), Update-Qaswa.bat, Get-Machine-ID.bat, install-qaswa-client.ps1"
if (-not $MachineId) {
  Write-Output " Note   : No -MachineId provided. Have the client run Get-Machine-ID.bat, then issue license.qaswa."
}
Write-Output "=================================================================="
