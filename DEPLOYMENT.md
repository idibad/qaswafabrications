# Qaswa Fabrications — Production Deployment & Update Guide (100% Windows)

This guide covers the complete **Windows-native** deployment, **AES-256-GCM encrypted & hardware-licensed client installation**, and **one-command remote/local update workflow** for **Qaswa Fabrications**.

---

## 1. Production Architecture Overview

- **Shared Hosting (`public_html/`):** Hosts the mobile-optimized React + PWA frontend (`qaswafabrications.com`) with bilingual English / **قصوۃ** Urdu RTL, Workbox offline Service Worker (`sw.js`), and the signed release feed (`https://qaswafabrications.com/releases/`).
- **Client Local Office Server PC (Windows):** Runs PostgreSQL 18, the **AES-256-GCM encrypted** Fastify 5 API (`runtime/app.qaswa.enc` executed strictly in RAM by `runtime/launcher.cjs`), Local SSD Document Vault (`storage/`), and SHA-256 hash-chained audit logs (`storage/audit-logs/*.jsonl`). **Zero plain-text source code exists on the client PC.**
- **Hardware-Bound Licensing (`license.qaswa`):** Signed with your **Ed25519 private key** and bound to the client PC's Windows Hardware Fingerprint (`QF-XXXX-XXXX-XXXX-XXXX`). Copying the system to another PC or editing any protected file blocks startup immediately.
- **Cloudflare Tunnel (`cloudflared`):** Exposes `https://api.qaswafabrications.com` → `http://localhost:4000` with free SSL and **zero router port forwarding or static public IP**.
- **AORE Fiber Laser PC (Gigabit LAN):** Runs the encrypted `QaswaBridge` (`runtime/bridge.qaswa.enc` via `Start-CypCut-Bridge.bat`) connected to `http://<OFFICE-SERVER-LAN-IP>:4000`. CAD files stay on the Main Office Server; local temp copies auto-delete on job completion or payment hold.

---

## 2. Client Local Server Dependencies

Install these on the **Client Office Server PC** (Windows 10 / 11 / Windows Server):

| # | Dependency | Version | Install Command (Admin PowerShell) |
|---|---|---|---|
| 1 | **Node.js (LTS)** | `v20.x` or `v22.x` | `winget install OpenJS.NodeJS.LTS` |
| 2 | **PostgreSQL** | `v16` or `v18` | `winget install PostgreSQL.PostgreSQL.18` |
| 3 | **Cloudflare Tunnel** | Latest | `winget install Cloudflare.cloudflared` |
| 4 | **VC++ Redistributable** *(if missing)* | 2015–2022 (x64) | `winget install Microsoft.VCRedist.2015+.x64` |

*(On the separate **AORE Fiber Laser PC**, only **Node.js LTS** is required — `bridge.qaswa.enc` has zero npm dependencies.)*

Verify prerequisites in PowerShell:
```powershell
node --version
npm --version
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" --version
cloudflared --version
```

---

## 3. Vendor Setup (One-Time on Your Dev PC)

1. Generate your vendor Ed25519 signing key pair & AES-256 master key (already done if `vendor-keys/` exists):
   ```powershell
   node ops/release/init-keys.mjs
   ```
2. **Back up `vendor-keys/` securely offline** (password manager / encrypted USB).
   - `vendor-keys/` is excluded from git via `.gitignore`.
   - **NEVER copy `vendor-private.pem` or `bundle-master.key` to any client PC.**

---

## 4. Phase 1 — Onboarding & Installing on a Client Office Server PC

> **Hardware Tip:** Connect the Office Server PC to a **UPS battery backup**, assign a **static LAN IP** on the workshop router (e.g., `192.168.100.50`), and set **Control Panel → Power Options → Sleep/Hibernate = Never**.

### Step 1.1 — Build a Source-Free Client Package (Your Dev PC)
```powershell
.\ops\build-client-package.ps1 -ClientName "Qaswa Lahore" -Version "1.1.0"
```
This creates `client-packages\Qaswa_Lahore\` containing **only** the encrypted `runtime\`, `Get-Machine-ID.bat`, `Update-Qaswa.bat`, `install-qaswa-client.ps1`, `Start-CypCut-Bridge.bat`, and `.env.example` (**zero source code**).

Copy `client-packages\Qaswa_Lahore\` to `C:\QaswaServer\` on the client's Office Server PC.

### Step 1.2 — Bind Hardware License (`license.qaswa`)
1. On the **Client Office Server PC**, double-click `C:\QaswaServer\Get-Machine-ID.bat`. It displays and copies their Hardware ID (e.g., `QF-A743-AF05-6309-37CE`).
2. On **your Dev PC**, issue their signed license:
   ```powershell
   node ops/release/issue-license.mjs --client "Qaswa Lahore" --machine "QF-A743-AF05-6309-37CE" --out ".\license.qaswa"
   ```
   *(Optional: add `--expires "2027-12-31"` for annual/subscription licensing.)*
3. Copy `license.qaswa` into `C:\QaswaServer\license.qaswa` on the client PC.

### Step 1.3 — Configure PostgreSQL & `.env` (Client Office Server PC)
1. Create the database & set a strong PostgreSQL password:
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE qaswa_fabrications;"
   ```
2. Generate two 96-character random hex secrets in PowerShell:
   ```powershell
   # Run twice — #1 for JWT_SECRET, #2 for BRIDGE_TOKEN
   -join ((1..48) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
   ```
3. Copy `C:\QaswaServer\.env.example` to `C:\QaswaServer\.env` and fill in production values:
   ```env
   DATABASE_URL="postgresql://postgres:YOUR_STRONG_PG_PASSWORD@localhost:5432/qaswa_fabrications?schema=public"
   PORT=4000
   HOST=0.0.0.0
   JWT_SECRET="PASTE_96_CHAR_HEX_SECRET_1"
   BRIDGE_TOKEN="PASTE_96_CHAR_HEX_SECRET_2"
   CORS_ORIGIN="https://qaswafabrications.com,https://www.qaswafabrications.com"
   STORAGE_DIR="./storage"
   ```

### Step 1.4 — Run the One-Click Client Installer (Admin PowerShell)
Run in an **Administrator PowerShell** on the Client Office Server PC:
```powershell
powershell -ExecutionPolicy Bypass -File C:\QaswaServer\install-qaswa-client.ps1 -InstallRoot "C:\QaswaServer" -EnableAutoUpdate
```
This automatically:
- Verifies `license.qaswa` (Ed25519 + Hardware ID) and encrypted runtime integrity.
- Installs production-only `node_modules` inside `runtime\` and pushes the Prisma schema to PostgreSQL.
- Opens Windows Firewall TCP `4000` (Private LAN only).
- Registers **`Qaswa Fabrications API`** in Windows Task Scheduler (boots as `SYSTEM` before login, auto-restarts on crash).
- Registers **`Qaswa Auto-Updater`** nightly at **3:00 AM** (omit `-EnableAutoUpdate` if you prefer manual updates via `Update-Qaswa.bat`).

Verify locally:
```powershell
Invoke-RestMethod http://localhost:4000/api/health
```
Expected response includes `"ok": true`, `"version": "1.1.0"`, and `"licensedTo": "Qaswa Lahore"`.

---

## 5. Phase 2 — Remote HTTPS Access via Cloudflare Tunnel

1. On the Client Office Server PC:
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create qaswa-api
   cloudflared tunnel route dns qaswa-api api.qaswafabrications.com
   ```
2. Create `C:\Users\<USER>\.cloudflared\config.yml`:
   ```yaml
   tunnel: <TUNNEL-UUID>
   credentials-file: C:\Users\<USER>\.cloudflared\<TUNNEL-UUID>.json

   ingress:
     - hostname: api.qaswafabrications.com
       service: http://localhost:4000
     - service: http_status:404
   ```
3. Install and start `cloudflared` as a Windows Service:
   ```powershell
   cloudflared service install
   Start-Service cloudflared
   ```
4. Verify `https://api.qaswafabrications.com/api/health` from any phone or external PC.

---

## 6. Phase 3 — AORE Fiber Laser PC (`QaswaBridge`)

1. Copy `C:\QaswaServer\runtime\`, `Start-CypCut-Bridge.bat`, and `Get-Machine-ID.bat` to `C:\QaswaBridge\` on the **AORE Fiber Laser PC**.
2. Run `Get-Machine-ID.bat` on the laser PC and issue a signed `license.qaswa` for the laser PC (place in `C:\QaswaBridge\license.qaswa`).
3. Create `C:\QaswaBridge\config.json`:
   ```json
   {
     "serverUrl": "http://192.168.100.50:4000",
     "bridgeToken": "PASTE_EXACT_BRIDGE_TOKEN_FROM_SERVER_ENV",
     "directSharePath": "",
     "cypCutExePath": "C:\\Program Files\\CypCut\\CypCut.exe",
     "pollIntervalMs": 5000,
     "localPort": 47821
   }
   ```
4. Add a shortcut to `C:\QaswaBridge\Start-CypCut-Bridge.bat` in `shell:startup` (Win+R → `shell:startup`).
5. Verify `http://127.0.0.1:47821/health` returns `{ "ok": true }`.

---

## 7. Phase 4 — Automated Nightly 2:00 AM Backups

Schedule `ops/backup-qaswa.ps1` daily at **2:00 AM** (before the 3:00 AM auto-updater) in an Administrator PowerShell:
```powershell
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\QaswaServer\backup-qaswa.ps1" -ProjectRoot "C:\QaswaServer" -BackupRoot "E:\QaswaBackups" -PgPassword "YOUR_STRONG_PG_PASSWORD"'
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
Register-ScheduledTask -TaskName "Qaswa Nightly Backup" -Action $action -Trigger $trigger -RunLevel Highest -Force
```

---

## 8. Publishing & Applying Future Updates

### Vendor Side — Single Command to Update Everything
From your Dev PC, run:
```powershell
.\ops\publish-release.ps1 -Version "1.2.0" -Notes "Summary of changes"
```
This builds, AES-256-GCM encrypts, and Ed25519 signs the backend + bridge, deploys the updated frontend to `https://qaswafabrications.com`, and publishes the signed release archive + `latest.json` to `https://qaswafabrications.com/releases/`.

Optional flags:
- `-SkipFrontend` — publish backend/bridge update only (skip Shared Hosting frontend deploy).
- `-LocalOnly` — build offline USB release (`releases/qaswa-release-X.Y.Z.zip` + `releases/latest.json`) without uploading.

### Client Side — 3 Ways to Apply the Update
1. **Automatic (Zero-Touch):** If installed with `-EnableAutoUpdate`, the client server checks and updates automatically at **3:00 AM** daily.
2. **One Double-Click (Online):** Double-click `C:\QaswaServer\Update-Qaswa.bat` anytime to update immediately.
3. **Offline USB:** Copy `qaswa-release-X.Y.Z.zip` and `latest.json` onto a USB drive, then drag and drop the `.zip` onto `Update-Qaswa.bat`.

**Built-in Safety:** Every update verifies the **Ed25519 signature + SHA-256** before extracting, never touches `.env`, `storage/`, `license.qaswa`, or PostgreSQL data, runs Prisma schema sync, and **automatically rolls back** to `runtime.prev\` if `/api/health` fails after restart.

---

## 9. Production Go-Live Checklist

### A. Security, Licensing & Credentials
- [ ] `vendor-keys/` backed up securely offline on Dev PC (never copied to client PCs).
- [ ] Client Office Server PC running from encrypted `runtime/launcher.cjs` (zero `src/` files on disk).
- [ ] Signed `license.qaswa` bound to client's Hardware ID and verified via `node runtime/launcher.cjs --verify-only`.
- [ ] Rotated PostgreSQL password, `JWT_SECRET` (96-char hex), and `BRIDGE_TOKEN` (96-char hex) in `.env`.
- [ ] Changed default password (`Qaswa@2026!`) on all initial staff accounts via **Change Password**.

### B. Office Server, Remote Tunnel & Updates
- [ ] Static LAN IP assigned, UPS connected, Windows Sleep/Hibernate disabled.
- [ ] `Qaswa Fabrications API` task running and survives PC reboot.
- [ ] `cloudflared` service running and `https://api.qaswafabrications.com/api/health` returns `ok: true` with current `version` and `licensedTo`.
- [ ] Tested `Update-Qaswa.bat` (or confirmed `Qaswa Auto-Updater` 3:00 AM task is registered).

### C. Frontend, Mobile Dashboard & 50% CypCut Gate
- [ ] Verified `https://qaswafabrications.com` on both desktop and mobile (bottom nav bar, mobile cards, EN / اردو RTL).
- [ ] Tested Quotation → Invoice → Accountant Payment → Admin ≥50% Confirmation → CypCut auto-release.
- [ ] Verified Machine Operator cannot download files (`HTTP 403`) and **Open in CypCut** launches `CypCut.exe` cleanly.
- [ ] Clicked **Verify SHA-256 Chain** in **Users, Roles & Audit** → confirmed `0 tampering detected`.
- [ ] Tested nightly 2:00 AM backup task to external drive.
