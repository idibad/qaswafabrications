# Start Qaswa Fabrications Production Services on the Reserved Office Server PC
$ErrorActionPreference = "Stop"
$root = "C:\Users\ibads\Desktop\qaswafabrication"

Write-Output "[1/3] Building Backend API..."
Set-Location "$root\backend"
npx prisma generate
npm run build

Write-Output "[2/3] Building CypCut Bridge Agent..."
Set-Location "$root\qaswa-bridge"
npm run build

Write-Output "[3/3] Starting Services..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; npm start"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\qaswa-bridge'; npm start"

Write-Output "Backend API (:4000) and QaswaBridge (127.0.0.1:47821) launched!"
Write-Output "Tip: For automatic recovery after reboot, install PM2 (npm i -g pm2) or NSSM Windows Services."
