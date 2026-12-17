# Qaswa Fabrications — Production Full-Stack Platform

Hybrid Shared Hosting + Reserved Office Server PC architecture inside `C:\Users\ibads\Desktop\qaswafabrication`:

- **`frontend/`** — React 18 + Vite 6 + TypeScript + Tailwind CSS v4 + **PWA Service Worker (`vite-plugin-pwa`)** + **Persistent Offline IndexedDB (`Dexie`)** + **Bilingual English / Urdu (`EN` | `اردو`) with automatic RTL/LTR switching**
- **`backend/`** — Node.js 20 + TypeScript + Fastify 5 + Prisma 6 + PostgreSQL 18 (`@fastify/helmet`, `@fastify/rate-limit`, JWT Auth, 5 RBAC Roles, User Management, Change Password, Real Multipart Uploads & RBAC Downloads, Basic Rate Setup, Quotations/Invoices with `+/-` adjustments & optional GST, Hard 50% Admin-Confirmed CypCut Gate, Local SSD Document Vault, Staff, CMS & Audit Trail)
- **`qaswa-bridge/`** — Windows CypCut Machine Bridge Agent for the AORE Fiber Laser PC (keeps CAD files on the Main Office Server; opens released ≥50%-paid `.dxf`/`.lxds`/`.nc` files directly in `CypCut.exe` via `http://127.0.0.1:47821/open` either over an optional read-only Main Server SMB share or via an on-demand read-only temp cache that auto-deletes when the job is completed or held)
- **`ops/`** — Production PowerShell scripts for Shared Hosting builds, Office Server startup, and nightly PostgreSQL + SSD vault backups.

---

## Quick Start (Office Server PC)

### 1. Start the Production Office Server API
```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\ibads\Desktop\qaswafabrication\ops\start-office-server.ps1
```
Backend API listens on `http://0.0.0.0:4000` (check `http://localhost:4000/api/health`).

### 2. Run the Frontend Locally (Dev / LAN Preview)
```powershell
cd C:\Users\ibads\Desktop\qaswafabrication\frontend
npm run dev
```
Frontend runs at `http://localhost:5173` with full **EN | اردو** language toggle across the Corporate Website, Login Screen, and Operations Dashboard.

### 3. Run the Windows CypCut Machine Bridge (on AORE Laser PC)
1. Edit `qaswa-bridge\config.json` (`serverUrl` = Office Server LAN IP, e.g., `http://192.168.100.121:4000`, `bridgeToken` matching `backend\.env`, optional `directSharePath` for direct read-only Main Server SMB share, and verify `cypCutExePath`).
2. Start the bridge:
```powershell
cd C:\Users\ibads\Desktop\qaswafabrication\qaswa-bridge
npm start
```
CAD files stay on the Main Office Server (`backend/storage/`). Machine Operators have **no file download option** — clicking **Open in CypCut** on a released (≥50% Admin-confirmed) job opens the file directly from the Main Server share (if `directSharePath` is configured) or fetches a verified read-only temp copy into `%TEMP%\qaswa-cypcut-temp` and launches `CypCut.exe` (operator verifies sheet placement and starts cutting manually). Local temp copies are **automatically deleted** when the job is marked Completed or put back on Payment Hold.

---

## Production Workflow Summary
1. **Admin / Accountant:** Creates Quotations, converts them to Invoices, and logs payments (Admin confirms ≥50% deposit).
2. **Designer:** Uploads CAD Shop Drawings (`.dxf`/`.lxds`/`.nc`) linked to an order/invoice (without seeing financial amounts). Uploading **automatically queues** the job in the CypCut Queue (`RELEASED` if ≥50% confirmed, otherwise `PAYMENT_HOLD`).
3. **Machine Operator:** Sees only the **CypCut Queue** (no Documents tab and no download permission — `GET /api/documents/:id/download` is blocked with HTTP 403). Clicks **Open in CypCut** on released jobs and **Mark Completed** when finished (which triggers automatic local temp cleanup).

---

## Initial Seeded Accounts (Change Passwords Before Go-Live!)
Default initial password: `Qaswa@2026!`
- **Super Admin:** `superadmin@qaswafabrications.com` (can add, edit, disable, or delete accounts in **Users, Roles & Audit**)
- **Admin:** `admin@qaswafabrications.com`
- **Accountant:** `accountant@qaswafabrications.com`
- **Designer:** `designer@qaswafabrications.com`
- **Machine Operator:** `operator@qaswafabrications.com`

Every user can change their own password via the key button in the top bar (full-page form, zero popups).

---

## Production Go-Live Checklist
1. **Rotate secrets in `backend/.env`:** Set strong random values for `JWT_SECRET` and `BRIDGE_TOKEN` (sync `BRIDGE_TOKEN` to `qaswa-bridge/config.json`), and restrict `CORS_ORIGIN` to `https://qaswafabrications.com,https://www.qaswafabrications.com`.
2. **Change seeded account passwords** immediately after first sign-in.
3. **Build for Shared Hosting (`public_html/`):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Users\ibads\Desktop\qaswafabrication\ops\build-shared-hosting.ps1 -ApiUrl "https://api.qaswafabrications.com"
   ```
   Upload the generated `frontend\dist\` (includes `.htaccess` + PWA service worker) to your Shared Hosting `public_html/`.
4. **Expose Office Server securely via Cloudflare Tunnel (free SSL, zero router port forwarding):**
   Point `api.qaswafabrications.com` → `http://localhost:4000`.
5. **Schedule Nightly Backups (Windows Task Scheduler):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Users\ibads\Desktop\qaswafabrication\ops\backup-qaswa.ps1 -BackupRoot "D:\QaswaBackups"
   ```
