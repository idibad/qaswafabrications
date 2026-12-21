# Qaswa Fabrications — GitHub Pull & Server Deployment Guide

Repository: `https://github.com/idibad/qaswafabrications.git` (branch `main`)

This guide covers all **3 deployment targets**:
1. **Live Shared Hosting (`https://qaswafabrications.com`)** — Standalone Frontend PWA + PHP 8.3 SQLite (WAL) API (already live, zero separate server required).
2. **AORE Fiber Laser PC (Windows)** — `QaswaBridge` (`CypCutE.exe` direct file launch + Admin-only remote USB Mass Storage Lock/Unlock).
3. **Optional Local Office Server PC (Windows)** — Node.js 20 + Prisma + PostgreSQL 18 (if you later run an internal office server).

---

## 1. Pull & Deploy to Live Shared Hosting (`qaswafabrications.com`)

### Option A — 1-Command Deploy from Your Windows PC (Recommended)
```powershell
cd C:\Users\ibads\Desktop\qaswafabrication
git pull origin main
powershell -ExecutionPolicy Bypass -File .\ops\deploy-shared-hosting.ps1 -ApiUrl "https://qaswafabrications.com"
```
This builds the React PWA (`frontend/dist/`), uploads `frontend/dist/` + `hostinger-api/` over SSH, preserves your live SQLite database & CAD vault in `~/domains/qaswa_data/`, and verifies every PHP file with `php -l`.

### Option B — Pull API Updates Directly on Hostinger via SSH
*(Note: Hostinger shared hosting has PHP 8.3 and no Node.js runtime, so `hostinger-api/` can be pulled directly on the server; `frontend/dist/` is built locally via `ops/build-shared-hosting.ps1`.)*
```bash
ssh -p 65002 u803228991@195.35.62.121
cd ~/qaswa-repo || git clone https://github.com/idibad/qaswafabrications.git ~/qaswa-repo
cd ~/qaswa-repo && git pull origin main
cp -r hostinger-api/* ~/domains/qaswafabrications.com/public_html/api/
find ~/domains/qaswafabrications.com/public_html/api -name '*.php' -exec php -l {} +
```

### Live Endpoints & Initial Logins
- **Website & Dashboard:** `https://qaswafabrications.com/`
- **API Health:** `https://qaswafabrications.com/api/health`
- **Role Accounts** *(initial password: `Qaswa@2026!` — change in Dashboard → Password)*:
  - `superadmin@qaswafabrications.com` — Super Admin (full access, override release, user management, USB control)
  - `admin@qaswafabrications.com` — Admin (confirm ≥50% payments, manage machines & remote USB lock/unlock)
  - `accountant@qaswafabrications.com` — Accountant (quotations, invoices, basic rates, record payments)
  - `designer@qaswafabrications.com` — Designer (upload DXF/CAD drawings, queue jobs to CypCut)
  - `operator@qaswafabrications.com` — Machine Operator (open released jobs in `CypCutE.exe`, mark Cutting/Completed)

---

## 2. Pull & Setup on the AORE Fiber Laser PC (Windows)

**Prerequisite:** Install **Node.js 20 LTS** (`winget install OpenJS.NodeJS.LTS`) and **Git** (`winget install Git.Git`).

1. Open **PowerShell as Administrator** and clone/pull the repository:
   ```powershell
   git clone https://github.com/idibad/qaswafabrications.git C:\QaswaServer
   cd C:\QaswaServer\qaswa-bridge
   npm install
   npm run build
   ```
   *(For future updates, just run `powershell -ExecutionPolicy Bypass -File C:\QaswaServer\ops\pull-server.ps1 -Target Bridge` as Administrator.)*

2. Verify `C:\QaswaServer\qaswa-bridge\config.json`:
   ```json
   {
     "serverUrl": "https://qaswafabrications.com",
     "bridgeToken": "qaswa-aore-laser-bridge-token-2026",
     "machineCode": "LASER-01",
     "directSharePath": "",
     "cypCutExePath": "C:\\Program Files (x86)\\Friendess\\CypCutE\\CypCutE.exe",
     "localPort": 47821,
     "pollIntervalMs": 5000
   }
   ```

3. Register the **Elevated Auto-Start Task** (run once in **Administrator PowerShell**):
   ```powershell
   cd C:\QaswaServer\qaswa-bridge
   powershell -ExecutionPolicy Bypass -File .\install-bridge-autostart.ps1
   ```
   - Launches `CypCutE.exe` directly when operator clicks **Open in CypCut** on `https://qaswafabrications.com`.
   - Enforces Admin's remote **Enable USB / Disable USB** switch within 5 seconds via Windows `USBSTOR` (blocks USB flash drives only — keyboard, mouse, and Friendess CypCutE USB dongle stay 100% active).

---

## 3. Optional — Pull & Setup on a Local Windows Office Server PC

If you later host the Node.js + PostgreSQL API locally inside your office:
```powershell
git clone https://github.com/idibad/qaswafabrications.git C:\QaswaServer
cd C:\QaswaServer
powershell -ExecutionPolicy Bypass -File .\ops\pull-server.ps1 -Target OfficeServer
```
Then configure `backend\.env` (copy from `backend\.env.example`), verify `http://localhost:4000/api/health`, and register auto-start via `ops\install-windows-autostart.ps1`.
