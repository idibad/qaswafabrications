# Qaswa Fabrications — Client Secure Updater (Online HTTPS or Offline USB)
# Verifies Ed25519 signature & SHA-256 before applying any update, backs up the
# previous runtime, runs Prisma schema sync, and auto-rolls back if health check fails.

param(
  [string]$InstallRoot = $PSScriptRoot,
  [string]$ReleaseFeedUrl = "https://qaswafabrications.com/releases",
  [string]$LocalZip = "",
  [string]$LocalManifest = "",
  [string]$TaskName = "Qaswa Fabrications API",
  [string]$HealthUrl = "http://localhost:4000/api/health",
  [switch]$Force,
  [switch]$Silent
)

$ErrorActionPreference = "Stop"

function Log([string]$msg) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  $line = "[$ts] $msg"
  Write-Output $line
  $logDir = Join-Path $InstallRoot "logs"
  if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
  Add-Content -Path (Join-Path $logDir "updater.log") -Value $line
}

$runtimeDir = Join-Path $InstallRoot "runtime"
$prevDir = Join-Path $InstallRoot "runtime.prev"
$verifierScript = Join-Path $runtimeDir "verify-update.cjs"
$currentReleaseJson = Join-Path $runtimeDir "release.json"

if (-not (Test-Path $verifierScript)) {
  throw "Security verifier missing ($verifierScript). Reinstall from official Qaswa package."
}

$currentVersion = "0.0.0"
if (Test-Path $currentReleaseJson) {
  $currentVersion = (Get-Content $currentReleaseJson -Raw | ConvertFrom-Json).version
}
Log "Current installed version: v$currentVersion"

# 1. Fetch or load latest.json manifest
$tempWork = Join-Path $env:TEMP ("qaswa-update-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Path $tempWork -Force | Out-Null

try {
  if ($LocalZip) {
    if (-not (Test-Path $LocalZip)) { throw "Local update zip not found: $LocalZip" }
    $manifestFile = if ($LocalManifest) { $LocalManifest } else { Join-Path (Split-Path $LocalZip -Parent) "latest.json" }
    if (-not (Test-Path $manifestFile)) {
      throw "Signed latest.json manifest must sit beside the offline zip ($manifestFile) for signature verification."
    }
    $latest = Get-Content $manifestFile -Raw | ConvertFrom-Json
    $zipFile = $LocalZip
    Log "Using offline update package: $zipFile (v$($latest.version))"
  } else {
    $manifestUrl = "$($ReleaseFeedUrl.TrimEnd('/'))/latest.json?t=$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())"
    Log "Checking for updates at $manifestUrl ..."
    $latest = Invoke-RestMethod -Uri $manifestUrl -TimeoutSec 20
    if (-not $Force -and $latest.version -eq $currentVersion) {
      Log "Already up to date (v$currentVersion). No update needed."
      exit 0
    }
    $zipUrl = "$($ReleaseFeedUrl.TrimEnd('/'))/$($latest.filename)"
    $zipFile = Join-Path $tempWork $latest.filename
    Log "Downloading v$($latest.version) ($($latest.notes))..."
    Invoke-WebRequest -Uri $zipUrl -OutFile $zipFile -TimeoutSec 120
  }

  # 2. Cryptographically verify SHA-256 + Ed25519 signature BEFORE extracting anything
  Log "Verifying Ed25519 cryptographic signature and SHA-256 checksum..."
  node $verifierScript $zipFile $latest.sha256 $latest.signature
  if ($LASTEXITCODE -ne 0) {
    throw "Update signature verification FAILED! Aborting update for security."
  }

  # 3. Extract to temp staging folder
  $extractDir = Join-Path $tempWork "extracted"
  Expand-Archive -Path $zipFile -DestinationPath $extractDir -Force
  $newRuntime = Join-Path $extractDir "runtime"
  if (-not (Test-Path (Join-Path $newRuntime "app.qaswa.enc"))) {
    throw "Extracted archive does not contain a valid encrypted runtime."
  }

  # Preserve existing node_modules if package.json dependencies did not change
  $oldPkgHash = if (Test-Path (Join-Path $runtimeDir "package.json")) { (Get-FileHash (Join-Path $runtimeDir "package.json") -Algorithm SHA256).Hash } else { "" }
  $newPkgHash = (Get-FileHash (Join-Path $newRuntime "package.json") -Algorithm SHA256).Hash

  # 4. Stop running API service
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($task) {
    Log "Stopping Windows service task '$TaskName'..."
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
  }

  # 5. Swap runtime/ with rollback snapshot in runtime.prev/
  if (Test-Path $prevDir) { Remove-Item -Recurse -Force $prevDir }
  if (Test-Path $runtimeDir) { Move-Item -Path $runtimeDir -Destination $prevDir -Force }

  try {
    Move-Item -Path $newRuntime -Destination $runtimeDir -Force

    # Reuse node_modules if dependencies unchanged, otherwise install production deps
    $prevNodeModules = Join-Path $prevDir "node_modules"
    $currNodeModules = Join-Path $runtimeDir "node_modules"
    if ($oldPkgHash -eq $newPkgHash -and (Test-Path $prevNodeModules)) {
      Log "Dependencies unchanged — preserving existing node_modules..."
      Copy-Item -Path $prevNodeModules -Destination $currNodeModules -Recurse -Force
    } else {
      Log "Installing production dependencies..."
      Push-Location $runtimeDir
      npm install --omit=dev --no-audit --no-fund
      if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
      Pop-Location
    }

    # Sync Prisma client & database schema (using client's existing .env)
    $envFile = Join-Path $InstallRoot ".env"
    if (Test-Path $envFile) {
      Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([^#=\s]+)\s*=\s*(.*)\s*$') {
          $k = $matches[1]
          $v = $matches[2].Trim().Trim('"').Trim("'")
          [Environment]::SetEnvironmentVariable($k, $v, "Process")
        }
      }
    }

    Log "Updating Prisma client & database schema..."
    Push-Location $runtimeDir
    npx prisma generate --schema .\prisma\schema.prisma | Out-Null
    npx prisma db push --schema .\prisma\schema.prisma --skip-generate | Out-Null
    Pop-Location

    # Restart API service and verify health
    if ($task) {
      Log "Starting '$TaskName'..."
      Start-ScheduledTask -TaskName $TaskName
      $healthy = $false
      for ($i = 1; $i -le 10; $i++) {
        Start-Sleep -Seconds 2
        try {
          $res = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 3
          if ($res.ok -eq $true) {
            $healthy = $true
            Log "Health check PASSED! Running v$($res.version) (Licensed to: $($res.licensedTo))"
            break
          }
        } catch {}
      }
      if (-not $healthy) {
        throw "Service failed health check after update!"
      }
    } else {
      Log "Update applied to $runtimeDir (no scheduled task '$TaskName' registered — start manually)."
    }

    Log "SUCCESS: Qaswa Fabrications updated from v$currentVersion -> v$($latest.version)!"
  } catch {
    Log "[ERROR] Update failed: $_"
    Log "[ROLLBACK] Restoring previous working runtime v$currentVersion..."
    if ($task) { Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue; Start-Sleep -Seconds 1 }
    if (Test-Path $runtimeDir) { Remove-Item -Recurse -Force $runtimeDir }
    if (Test-Path $prevDir) { Move-Item -Path $prevDir -Destination $runtimeDir -Force }
    if ($task) { Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue }
    Log "[ROLLBACK] Previous version restored."
    throw
  }
} finally {
  Remove-Item -Recurse -Force $tempWork -ErrorAction SilentlyContinue
}
