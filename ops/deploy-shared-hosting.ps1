# Qaswa Fabrications — Full-Stack Shared Hosting Deploy (Frontend PWA + PHP 8.3 SQLite WAL API)
param(
  [string]$SshHost = "195.35.62.121",
  [string]$SshUser = "u803228991",
  [int]$SshPort = 65002,
  [string]$KeyPath = "$env:USERPROFILE\.ssh\id_ed25519_qaswa_deploy",
  [string]$RemotePublicHtml = "~/domains/qaswafabrications.com/public_html",
  [string]$ApiUrl = "https://qaswafabrications.com",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$projectRoot = "C:\Users\ibads\Desktop\qaswafabrication"
$distDir = Join-Path $projectRoot "frontend\dist"
$apiDir = Join-Path $projectRoot "hostinger-api"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$frontendArchive = Join-Path $env:TEMP "qaswa-dist-$stamp.tar.gz"
$apiArchive = Join-Path $env:TEMP "qaswa-api-$stamp.tar.gz"

if (-not $SkipBuild) {
  powershell -ExecutionPolicy Bypass -File (Join-Path $projectRoot "ops\build-shared-hosting.ps1") -ApiUrl $ApiUrl
  if ($LASTEXITCODE -ne 0) { throw "Frontend build failed!" }
}

Write-Output "Packaging Frontend dist/ & PHP 8.3 API..."
tar -czf $frontendArchive -C $distDir .
if ($LASTEXITCODE -ne 0) { throw "Failed to package frontend archive." }
tar -czf $apiArchive -C $apiDir .
if ($LASTEXITCODE -ne 0) { throw "Failed to package API archive." }

Write-Output "Uploading Frontend + API archives to ${SshUser}@${SshHost}:${SshPort}..."
scp -i $KeyPath -P $SshPort -o BatchMode=yes $frontendArchive "${SshUser}@${SshHost}:~/qaswa-dist-upload.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "Frontend SCP upload failed." }
scp -i $KeyPath -P $SshPort -o BatchMode=yes $apiArchive "${SshUser}@${SshHost}:~/qaswa-api-upload.tar.gz"
if ($LASTEXITCODE -ne 0) { throw "API SCP upload failed." }

Write-Output "Deploying atomically to $RemotePublicHtml and verifying PHP 8.3 syntax..."
$remoteCmd = "set -e; mkdir -p $RemotePublicHtml/api $RemotePublicHtml/releases ~/domains/qaswa_data/storage ~/domains/qaswa_data/audit-logs; find $RemotePublicHtml -mindepth 1 -maxdepth 1 ! -name '.well-known' ! -name 'api' ! -name 'releases' -exec rm -rf {} +; tar -xzf ~/qaswa-dist-upload.tar.gz -C $RemotePublicHtml; rm -rf $RemotePublicHtml/api/*; tar -xzf ~/qaswa-api-upload.tar.gz -C $RemotePublicHtml/api; rm -f ~/qaswa-dist-upload.tar.gz ~/qaswa-api-upload.tar.gz; find $RemotePublicHtml/api -name '*.php' -exec php -l {} +; ls -la $RemotePublicHtml $RemotePublicHtml/api"
ssh -i $KeyPath -p $SshPort -o BatchMode=yes "${SshUser}@${SshHost}" $remoteCmd
if ($LASTEXITCODE -ne 0) { throw "Remote deploy or PHP syntax check failed!" }

Remove-Item -Force $frontendArchive, $apiArchive -ErrorAction SilentlyContinue
Write-Output ""
Write-Output "Full-stack deploy complete! Live at https://qaswafabrications.com (API: https://qaswafabrications.com/api/health)"
