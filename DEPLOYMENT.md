# Qaswa Fabrications — Production Deployment Guide & Go-Live Checklist (100% Windows)

This document provides the complete step-by-step **100% Windows-native** deployment process (Windows 10 / Windows 11 / Windows Server — **no Linux machine required anywhere**) and sign-off checklist for launching **Qaswa Fabrications** (`qaswafabrications.com`) on your **Hybrid Shared Hosting + Reserved Windows Office Server PC + Windows AORE Fiber Laser PC** infrastructure.

---

## 1. Production Architecture Overview

- **Shared Hosting (`public_html/`):** Hosts the static React + PWA frontend (`qaswafabrications.com`) with bilingual English / **قصوۃ** Urdu RTL and Workbox offline Service Worker (`sw.js`).
- **Reserved Always-On Office Server PC (Windows):** Runs PostgreSQL 18, Fastify 5 API (`0.0.0.0:4000`), Local SSD Document Vault (`backend/storage/`), and dual-layer tamper-evident SHA-256 audit logs (`backend/storage/audit-logs/*.jsonl`).
- **Cloudflare Tunnel (`cloudflared`):** Exposes `https://api.qaswafabrications.com` → `http://localhost:4000` with free SSL and **zero router port forwarding or static public IP**.
- **AORE Fiber Laser PC (Gigabit LAN):** Runs `QaswaBridge` connected to `http://<OFFICE-SERVER-LAN-IP>:4000`. All CAD files remain on the Main Office Server (`backend/storage/`). Machine Operators have **no download access** — clicking **Open in CypCut** (`http://127.0.0.1:47821/open`) verifies the ≥50% payment gate and launches `CypCut.exe` either directly from an optional read-only Main Server SMB share (`directSharePath`) or via an on-demand read-only temp cache (`%TEMP%\qaswa-cypcut-temp`) that is **automatically deleted** on job completion (`POST /cleanup`) or payment reversal (`PAYMENT_HOLD`). Physical safety interlock — operator always starts cutting manually at the console.

---

## 2. Phase 1 — Reserved Office Server PC Setup

> **Important:** Connect the Office Server PC to a **UPS battery backup** and a **wired Gigabit Ethernet cable** on the same workshop router/switch as the AORE Fiber Laser PC.

### Step 1.1 — OS & Power Hardening (Windows)
1. Assign a **static LAN IP** on the workshop router (DHCP reservation) — e.g., `192.168.100.50` (note this exact IP for Phase 4).
2. Open **Control Panel → Power Options** and set **Turn off display / Put the computer to sleep → Never** (High Performance plan).
3. Verify prerequisites in PowerShell:
   ```powershell
   node --version        # Must be v20.x or newer
   npm --version         # v10.x
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" --version
   ```

### Step 1.2 — Rotate Production Secrets & Configure `backend/.env`
1. Generate two cryptographically strong random secrets in PowerShell:
   ```powershell
   # Run twice — use #1 for JWT_SECRET, #2 for BRIDGE_TOKEN
   -join ((1..48) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
   ```
2. Change the PostgreSQL `postgres` user password from the dev password (`1234`) to a strong production password:
   ```powershell
   $env:PGPASSWORD="1234"
   "ALTER USER postgres WITH PASSWORD 'YOUR_STRONG_PG_PASSWORD';" | & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d postgres
   ```
3. Update `C:\Users\ibads\Desktop\qaswafabrication\backend\.env`:
   ```env
   DATABASE_URL="postgresql://postgres:YOUR_STRONG_PG_PASSWORD@localhost:5432/qaswa_fabrications?schema=public"
   PORT=4000
   HOST=0.0.0.0
   JWT_SECRET="PASTE_96_CHAR_HEX_SECRET_1"
   BRIDGE_TOKEN="PASTE_96_CHAR_HEX_SECRET_2"
   CORS_ORIGIN="https://qaswafabrications.com,https://www.qaswafabrications.com"
   STORAGE_DIR="./storage"
   ```

### Step 1.3 — Push Schema, Seed Initial Accounts & Build Backend
```powershell
Set-Location "C:\Users\ibads\Desktop\qaswafabrication\backend"
npm install
npx prisma db push
npx prisma generate
npm run db:seed    # Only on a brand-new empty database; skip if DB already has live data
npm run build
```

### Step 1.4 & 1.5 — Native Windows Firewall + Auto-Start at Boot (No Linux, No PM2 Needed)
Run our built-in **100% native Windows Task Scheduler installer** once in an **Administrator PowerShell** (opens Windows Firewall TCP `4000` for your workshop LAN, registers the Fastify API to boot automatically as a Windows `SYSTEM` task with auto-restart on crash, and schedules the 2:00 AM nightly backup):
```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\ibads\Desktop\qaswafabrication\ops\install-windows-autostart.ps1 -BackupRoot "E:\QaswaBackups" -PgPassword "YOUR_STRONG_PG_PASSWORD"
Start-ScheduledTask -TaskName "Qaswa Fabrications API"
```
Verify health locally in PowerShell:
```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

---

## 3. Phase 2 — Remote HTTPS Access via Cloudflare Tunnel

1. Ensure your domain DNS (`qaswafabrications.com`) is managed on a free Cloudflare account (keeping your existing `A` record pointed to your Shared Hosting IP for the main website).
2. On the Office Server PC, install `cloudflared`:
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
3. Authenticate and create the tunnel:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create qaswa-api
   cloudflared tunnel route dns qaswa-api api.qaswafabrications.com
   ```
4. Create `C:\Users\<USER>\.cloudflared\config.yml`:
   ```yaml
   tunnel: <TUNNEL-UUID>
   credentials-file: C:\Users\<USER>\.cloudflared\<TUNNEL-UUID>.json

   ingress:
     - hostname: api.qaswafabrications.com
       service: http://localhost:4000
     - service: http_status:404
   ```
5. Install and start `cloudflared` as a Windows Service:
   ```powershell
   cloudflared service install
   Start-Service cloudflared
   ```
6. Verify `https://api.qaswafabrications.com/api/health` from an external device.

---

## 4. Phase 3 — Shared Hosting Frontend Deployment (`qaswafabrications.com`)

1. Run the Shared Hosting production build script:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Users\ibads\Desktop\qaswafabrication\ops\build-shared-hosting.ps1 -ApiUrl "https://api.qaswafabrications.com"
   ```
2. Open cPanel **File Manager → `public_html/`** (or SFTP) and upload **all contents inside** `C:\Users\ibads\Desktop\qaswafabrication\frontend\dist\` (including the hidden `.htaccess` file, `sw.js`, and `manifest.webmanifest`).
3. Confirm **AutoSSL / Let's Encrypt** is active and **Force HTTPS Redirect** is enabled in cPanel.

---

## 5. Phase 4 — AORE Fiber Laser PC (`QaswaBridge`) Deployment

> **Safety Interlock & File Protection:** `QaswaBridge` never stores permanent copies on the laser PC and never fires the laser. CAD files stay in the Main Office Server vault; `QaswaBridge` either opens them directly from a read-only server SMB share (`directSharePath`) or fetches a verified read-only temp copy on demand and deletes it automatically when the job is completed or held. The operator always starts cutting physically at the AORE console.

1. Copy `C:\Users\ibads\Desktop\qaswafabrication\qaswa-bridge\` to `C:\QaswaBridge\` on the **AORE Fiber Laser PC**.
2. Install Node.js 20 LTS on the AORE PC, then build:
   ```powershell
   Set-Location "C:\QaswaBridge"
   npm install
   npm run build
   ```
3. Edit `C:\QaswaBridge\config.json` with the Office Server's static LAN IP, exact `BRIDGE_TOKEN`, optional `directSharePath` (leave `""` to use automatic on-demand temp + auto-delete), and verified `cypCutExePath`:
   ```json
   {
     "serverUrl": "http://192.168.100.50:4000",
     "bridgeToken": "PASTE_EXACT_BRIDGE_TOKEN_FROM_BACKEND_ENV",
     "directSharePath": "",
     "cypCutExePath": "C:\\Program Files\\CypCut\\CypCut.exe",
     "pollIntervalMs": 5000,
     "localPort": 47821
   }
   ```
   *(Optional)* To open files directly from the Main Office Server with zero local temp copy, share `C:\Users\ibads\Desktop\qaswafabrication\backend\storage` on the Office Server as a **Read-Only** Windows network share (e.g., `QaswaVault`) and set `"directSharePath": "\\\\192.168.100.50\\QaswaVault"`.
4. Add auto-start shortcut in `shell:startup`:
   ```text
   powershell.exe -WindowStyle Minimized -Command "Set-Location 'C:\QaswaBridge'; npm start"
   ```
5. Verify `http://127.0.0.1:47821/health` returns `{ "ok": true }`.

---

## 6. Phase 5 — Automated Nightly 3-2-1 Backups

Schedule `ops/backup-qaswa.ps1` daily at **2:00 AM** in an Administrator PowerShell (backs up PostgreSQL dump + `backend/storage/` CAD vault + `backend/storage/audit-logs/*.jsonl`):
```powershell
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\Users\ibads\Desktop\qaswafabrication\ops\backup-qaswa.ps1" -BackupRoot "E:\QaswaBackups" -PgPassword "YOUR_STRONG_PG_PASSWORD"'
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
Register-ScheduledTask -TaskName "Qaswa Nightly Backup" -Action $action -Trigger $trigger -RunLevel Highest -Force
```

---

## 7. Production Go-Live Checklist

### A. Security & Credentials
- [ ] Changed PostgreSQL `postgres` password from `1234` and updated `backend/.env` + backup task.
- [ ] Rotated `JWT_SECRET` (96-char hex) in `backend/.env`.
- [ ] Rotated `BRIDGE_TOKEN` (96-char hex) in `backend/.env` and mirrored it in `qaswa-bridge/config.json`.
- [ ] Restricted `CORS_ORIGIN` in `backend/.env` to `https://qaswafabrications.com,https://www.qaswafabrications.com`.
- [ ] Changed the default password (`Qaswa@2026!`) on all 5 initial staff accounts via **Change Password**.
- [ ] Verified failed login attempts log `LOGIN_FAILED` with IP address in **Immutable Audit Trail**.

### B. Office Server & Remote Tunnel
- [ ] Reserved static LAN IP for Office Server PC and connected UPS battery backup.
- [ ] Disabled Windows Sleep/Hibernate (`Never`).
- [ ] `Qaswa Fabrications API` registered via `ops/install-windows-autostart.ps1` in Windows Task Scheduler and verified auto-start after rebooting the Windows PC.
- [ ] `cloudflared` service running and `https://api.qaswafabrications.com/api/health` returns `{"ok":true}`.
- [ ] Windows Firewall allows TCP `4000` on Private LAN only; zero router ports exposed publicly.

### C. Shared Hosting Website & Bilingual PWA
- [ ] Built `frontend/dist/` using `ops/build-shared-hosting.ps1` and uploaded all contents (including `.htaccess`) to `public_html/`.
- [ ] `https://qaswafabrications.com` loads over valid HTTPS with zero console or CORS errors.
- [ ] Verified **EN | اردو** toggle renders English (`IBM Plex Sans`) and Urdu RTL (`IBM Plex Sans Arabic`, **قصوۃ فیبریکیشنز**) cleanly on Website, Login, and Dashboard.
- [ ] Tested live RFQ submission with file attachment and confirmed receipt in **Website CMS & RFQs**.
- [ ] Verified PWA offline mode & IndexedDB sync recovery on reconnect.

### D. Finance, Master Rates & 50% CypCut Gate
- [ ] Super Admin / Admin populated real workshop pricing in **Basic Rate Setup** (`Material`, `Gauge`, `CNC Cutting / CNC Bending`, `PKR / rft`).
- [ ] Tested Quotation Create → Edit → Convert to Invoice → A4 PDF Print.
- [ ] Uploaded a CAD Shop Drawing as Designer linked to an invoice (without seeing prices) → verified it auto-queues in **CypCut Queue** under `PAYMENT_HOLD`.
- [ ] Logged a payment as Accountant → verified it queues in **Bill Confirmations** as `Pending` and keeps CypCut locked.
- [ ] Confirmed ≥50% deposit as Admin → verified CypCut auto-releases the job on the Main Server Vault.
- [ ] Signed in as Machine Operator → verified **Documents** tab and file downloads are completely blocked, and **Open in CypCut** opens the file safely in `CypCut.exe` (via direct server share or read-only temp copy).
- [ ] Clicked **Mark Completed** (or reversed payment below 50%) → verified any local temp file is automatically deleted from the AORE PC.

### E. Tamper-Evident Audit Logs & Backups
- [ ] Clicked **Verify SHA-256 Chain** in **Users, Roles & Audit** → confirmed `Cryptographic chain verified (0 tampering detected)`.
- [ ] Verified **Before State / After State** JSON diffs, PKR amounts, and **Export CSV** on both **Immutable Audit Trail** and **Bill Confirmations**.
- [ ] Confirmed monthly `.jsonl` audit log files write to `backend/storage/audit-logs/`.
- [ ] Ran `ops/backup-qaswa.ps1` once manually and verified `.dump` + `vault-mirror` on external backup drive; scheduled nightly 2:00 AM task.

### F. Staff Onboarding & Handover
- [ ] Created individual accounts in **Users, Roles & Audit** (no shared Super Admin logins).
- [ ] Verified RBAC module isolation across all 5 roles (`SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `DESIGNER`, `MACHINE_OPERATOR`).
- [ ] Removed all test quotations/invoices before live Day-1 launch.
