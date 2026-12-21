# Qaswa Fabrications — One-Command Full System Release & Remote Update Publisher
# Run from your developer PC to build, encrypt, sign, and publish a new version.
#
# Examples:
#   .\ops\publish-release.ps1 -Version "1.1.0" -Notes "Mobile dashboard + performance improvements"
#   .\ops\publish-release.ps1 -Version "1.1.1" -SkipFrontend
#   .\ops\publish-release.ps1 -Version "1.1.2" -LocalOnly   (creates offline USB package only)

param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [string]$Notes = "Production update",
  [string]$SshHost = "195.35.62.121",
  [string]$SshUser = "u803228991",
  [int]$SshPort = 65002,
  [string]$KeyPath = "$env:USERPROFILE\.ssh\id_ed25519_qaswa_deploy",
  [string]$RemotePublicHtml = "~/domains/qaswafabrications.com/public_html",
  [string]$ApiUrl = "https://api.qaswafabrications.com",
  [switch]$SkipFrontend,
  [switch]$LocalOnly
)

$ErrorActionPreference = "Stop"
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$keysDir = Join-Path $projectRoot "vendor-keys"
$releasesDir = Join-Path $projectRoot "releases"

Write-Output "=================================================================="
Write-Output " QASWA FABRICATIONS — ONE-COMMAND RELEASE PUBLISHER (v$Version)"
Write-Output "=================================================================="

# 1. Ensure Vendor Ed25519 Keys & Encryption Master Key exist
if (-not (Test-Path (Join-Path $keysDir "vendor-private.pem"))) {
  Write-Output "[Init] Generating vendor signing & encryption keys for the first time..."
  node (Join-Path $projectRoot "ops\release\init-keys.mjs")
  if ($LASTEXITCODE -ne 0) { throw "Key generation failed!" }
}

# 2. Build, Encrypt & Sign Backend + CypCut Bridge Release Archive
Write-Output ""
Write-Output "[Step 1/3] Packaging encrypted & signed backend + bridge release..."
node (Join-Path $projectRoot "ops\release\build-release.mjs") --version $Version --notes $Notes
if ($LASTEXITCODE -ne 0) { throw "Release packaging failed!" }

$zipPath = Join-Path $releasesDir "qaswa-release-$Version.zip"
$latestJsonPath = Join-Path $releasesDir "latest.json"

if ($LocalOnly) {
  Write-Output ""
  Write-Output "[LocalOnly] Offline release ready:"
  Write-Output "  Archive : $zipPath"
  Write-Output "  Manifest: $latestJsonPath"
  exit 0
}

# 3. Build & Deploy Frontend to Shared Hosting (preserves /releases/)
if (-not $SkipFrontend) {
  Write-Output ""
  Write-Output "[Step 2/3] Building & deploying Frontend to https://qaswafabrications.com ..."
  powershell -ExecutionPolicy Bypass -File (Join-Path $projectRoot "ops\deploy-shared-hosting.ps1") `
    -SshHost $SshHost -SshUser $SshUser -SshPort $SshPort -KeyPath $KeyPath `
    -RemotePublicHtml $RemotePublicHtml -ApiUrl $ApiUrl
  if ($LASTEXITCODE -ne 0) { throw "Frontend deployment failed!" }
} else {
  Write-Output "[Step 2/3] Skipping Frontend deploy (-SkipFrontend)."
}

# 4. Upload Signed Encrypted Release Archive & latest.json to HTTPS Release Endpoint
Write-Output ""
Write-Output "[Step 3/3] Publishing signed release to https://qaswafabrications.com/releases/ ..."
$remoteReleasesDir = "$RemotePublicHtml/releases"
ssh -i $KeyPath -p $SshPort -o BatchMode=yes "${SshUser}@${SshHost}" "mkdir -p $remoteReleasesDir"
if ($LASTEXITCODE -ne 0) { throw "Failed to create remote releases directory." }

scp -i $KeyPath -P $SshPort -o BatchMode=yes $zipPath "${SshUser}@${SshHost}:${remoteReleasesDir}/qaswa-release-${Version}.zip"
if ($LASTEXITCODE -ne 0) { throw "Failed to upload release zip." }

scp -i $KeyPath -P $SshPort -o BatchMode=yes $latestJsonPath "${SshUser}@${SshHost}:${remoteReleasesDir}/latest.json"
if ($LASTEXITCODE -ne 0) { throw "Failed to upload latest.json." }

Write-Output ""
Write-Output "=================================================================="
Write-Output " RELEASE v$Version PUBLISHED SUCCESSFULLY!"
Write-Output "=================================================================="
Write-Output " Release Feed : https://qaswafabrications.com/releases/latest.json"
Write-Output " Archive URL  : https://qaswafabrications.com/releases/qaswa-release-$Version.zip"
Write-Output " Client Action: Double-click Update-Qaswa.bat (or wait for nightly auto-update)."
Write-Output "=================================================================="
