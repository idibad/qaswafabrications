# Qaswa Fabrications — Nightly 3-2-1 Backup Script (Windows Task Scheduler)
# Schedule daily at 02:00 AM via Windows Task Scheduler.

param(
  [string]$ProjectRoot = "C:\Users\ibads\Desktop\qaswafabrication",
  [string]$BackupRoot = "E:\QaswaBackups",
  [string]$PgPassword = "1234",
  [string]$DbName = "qaswa_fabrications",
  [string]$RcloneRemote = "", # e.g. "gdrive-crypt:qaswa-backups"
  [int]$RetentionDays = 30
)

$ErrorActionPreference = "Stop"
$stamp = Get-Date -Format "yyyy-MM-dd_HH-mm"
$dayDir = Join-Path $BackupRoot $stamp
New-Item -ItemType Directory -Force -Path $dayDir | Out-Null

# 1. PostgreSQL Dump
$pgDump = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
if (-not $pgDump) { throw "pg_dump.exe not found!" }

$env:PGPASSWORD = $PgPassword
$dumpFile = Join-Path $dayDir "$DbName-$stamp.dump"
& $pgDump -U postgres -h localhost -p 5432 -F c -Z 9 -f $dumpFile $DbName
Write-Output "[Backup] PostgreSQL dump saved: $dumpFile"

# 2. Mirror Document Vault (CAD, POs, HR, PDFs)
$vaultSrc = Join-Path $ProjectRoot "backend\storage"
$vaultDst = Join-Path $BackupRoot "vault-mirror"
if (Test-Path $vaultSrc) {
  robocopy $vaultSrc $vaultDst /MIR /R:2 /W:3 /NFL /NDL /NJH /NJS | Out-Null
  Write-Output "[Backup] Document vault mirrored to: $vaultDst"
}

# 3. Prune local DB snapshots older than RetentionDays
Get-ChildItem $BackupRoot -Directory | Where-Object {
  $_.Name -match "^\d{4}-\d{2}-\d{2}_" -and $_.CreationTime -lt (Get-Date).AddDays(-$RetentionDays)
} | Remove-Item -Recurse -Force

# 4. Optional Off-Site Encrypted Cloud Sync (rclone)
if ($RcloneRemote -ne "") {
  $rclone = Get-Command rclone -ErrorAction SilentlyContinue
  if ($rclone) {
    & rclone sync $BackupRoot $RcloneRemote --transfers 4
    Write-Output "[Backup] Off-site cloud sync complete: $RcloneRemote"
  } else {
    Write-Warning "rclone not installed; skipped off-site sync."
  }
}

Write-Output "[Backup] Qaswa Fabrications backup completed cleanly at $(Get-Date)."
