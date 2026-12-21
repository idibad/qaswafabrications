import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';

interface BridgeConfig {
  serverUrl: string;
  bridgeToken: string;
  /** Optional CNC Laser machine code or exact name (e.g. "LASER-01" or "AORE Fiber Laser #1 (CypCut)"). If empty, bridge handles jobs for all machines. */
  machineCode?: string;
  /** Optional UNC path to read-only Main Server vault share (e.g. \\\\192.168.100.121\\QaswaVault). If empty or unreachable, falls back to on-demand temp cache + auto-delete. */
  directSharePath?: string;
  /** Optional custom temp directory; defaults to OS temp folder */
  tempDir?: string;
  cypCutExePath: string;
  localPort: number;
  pollIntervalMs: number;
}

const configPath = path.resolve(process.cwd(), 'config.json');
const config: BridgeConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

const TEMP_DIR = config.tempDir
  ? path.resolve(config.tempDir)
  : path.join(os.tmpdir(), 'qaswa-cypcut-temp');

fs.mkdirSync(TEMP_DIR, { recursive: true });

interface BridgeReleasedJob {
  id: string;
  jobCode: string;
  machineId?: string | null;
  machineCode?: string | null;
  machineName?: string;
  filename: string;
  storageFilename?: string | null;
  checksum: string;
  productionStatus: string;
  folderState: string;
  downloadPath: string;
}

interface BridgeCleanupJob {
  id: string;
  jobCode: string;
  filename: string;
  reason: 'PAYMENT_HOLD' | 'COMPLETED' | 'REASSIGNED';
}

interface BridgeUsbPolicy {
  machineId: string;
  machineCode: string;
  machineName: string;
  usbStorageEnabled: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
  reason?: string | null;
}

interface BridgePollResponse {
  released: BridgeReleasedJob[];
  cleanup: BridgeCleanupJob[];
  usbPolicy?: BridgeUsbPolicy | null;
}

type UsbEnforcedState = 'LOCKED' | 'UNLOCKED' | 'NEEDS_ADMIN' | 'UNKNOWN';

let lastUsbAckSignature = '';
let lastUsbAckTime = 0;

function readWindowsUsbStorageState(): 'LOCKED' | 'UNLOCKED' | 'UNKNOWN' {
  if (process.platform !== 'win32') return 'UNKNOWN';
  try {
    const out = execFileSync(
      'reg',
      ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\USBSTOR', '/v', 'Start'],
      { encoding: 'utf8', windowsHide: true }
    );
    if (/0x4\b/i.test(out)) return 'LOCKED';
    if (/0x3\b/i.test(out)) return 'UNLOCKED';
    return 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

function applyWindowsUsbStoragePolicy(enable: boolean): {
  ok: boolean;
  enforcedState: UsbEnforcedState;
  isElevated: boolean;
  error?: string;
} {
  if (process.platform !== 'win32') {
    return {
      ok: false,
      enforcedState: 'UNKNOWN',
      isElevated: false,
      error: 'USBSTOR control is only supported on Windows laser PCs',
    };
  }
  const desiredVal = enable ? '3' : '4';
  const desiredState: UsbEnforcedState = enable ? 'UNLOCKED' : 'LOCKED';
  try {
    // Safety: ONLY toggles USBSTOR (USB Mass Storage flash drives / external HDDs).
    // Keyboard, Mouse, and Friendess CypCutE USB Hardware Dongle remain 100% active.
    execFileSync(
      'reg',
      [
        'add',
        'HKLM\\SYSTEM\\CurrentControlSet\\Services\\USBSTOR',
        '/v',
        'Start',
        '/t',
        'REG_DWORD',
        '/d',
        desiredVal,
        '/f',
      ],
      { encoding: 'utf8', windowsHide: true, stdio: 'pipe' }
    );

    // Also disconnect/reconnect any currently plugged USB Mass Storage (USBSTOR\*) drives immediately
    const psCmd = enable
      ? "Get-PnpDevice -InstanceId 'USBSTOR\\*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' } | Enable-PnpDevice -Confirm:$false -ErrorAction SilentlyContinue"
      : "Get-PnpDevice -InstanceId 'USBSTOR\\*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'OK' } | Disable-PnpDevice -Confirm:$false -ErrorAction SilentlyContinue";
    try {
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: 'pipe',
        timeout: 8000,
      });
    } catch {
      // No active USBSTOR drives plugged in or PnP cmdlet unavailable — registry lock still applies
    }

    return { ok: true, enforcedState: desiredState, isElevated: true };
  } catch (err) {
    const msg = (err as Error).message || 'Access denied';
    const isAccessDenied = /access is denied|denied|privilege|elevation/i.test(msg);
    return {
      ok: false,
      enforcedState: isAccessDenied ? 'NEEDS_ADMIN' : 'UNKNOWN',
      isElevated: false,
      error: isAccessDenied
        ? 'Run QaswaBridge as Windows Administrator (or install auto-start task as Admin) to lock/unlock USB storage.'
        : msg.slice(0, 200),
    };
  }
}

async function ackUsbPolicy(
  policy: BridgeUsbPolicy,
  enforcedState: UsbEnforcedState,
  isElevated: boolean,
  error?: string,
  force = false
) {
  const sig = `${policy.machineId}|${enforcedState}|${error || ''}`;
  const now = Date.now();
  if (!force && sig === lastUsbAckSignature && now - lastUsbAckTime < 60_000) {
    return;
  }
  lastUsbAckSignature = sig;
  lastUsbAckTime = now;
  await fetch(`${config.serverUrl}/api/bridge/usb/ack`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Bridge-Token': config.bridgeToken,
    },
    body: JSON.stringify({
      machineId: policy.machineId,
      machineCode: policy.machineCode,
      enforcedState,
      isElevated,
      error: error || null,
    }),
  }).catch((err) => console.error('[Bridge] USB ACK failed:', (err as Error).message));
}

async function enforceUsbPolicy(policy: BridgeUsbPolicy | null | undefined, forceAck = false) {
  if (!policy) return null;
  const desiredState: 'LOCKED' | 'UNLOCKED' = policy.usbStorageEnabled ? 'UNLOCKED' : 'LOCKED';
  const currentState = readWindowsUsbStorageState();

  if (currentState === desiredState) {
    await ackUsbPolicy(policy, currentState, true, undefined, forceAck);
    return { ok: true, enforcedState: currentState, changed: false };
  }

  const applied = applyWindowsUsbStoragePolicy(policy.usbStorageEnabled);
  if (applied.ok) {
    console.log(
      `[Bridge] USB Mass Storage ${applied.enforcedState} on ${policy.machineCode} (Policy by ${policy.updatedBy || 'Admin'})`
    );
  } else {
    console.warn(`[Bridge] USB policy (${desiredState}) could not be enforced: ${applied.error}`);
  }
  await ackUsbPolicy(policy, applied.enforcedState, applied.isElevated, applied.error, true);
  return { ...applied, changed: applied.ok };
}

function sha256OfBuffer(buf: Buffer): string {
  return `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`;
}

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[<>:"/\\|?*]/g, '_');
}

function tempFilePathFor(jobId: string, filename: string): string {
  return path.join(TEMP_DIR, `${jobId}_${sanitizeFilename(filename)}`);
}

function deleteTempFile(filePath: string, label: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    // Ensure writable before unlinking if read-only attribute was set
    fs.chmodSync(filePath, 0o666);
    fs.unlinkSync(filePath);
    console.log(`[Bridge] Deleted local temp file (${label}): ${filePath}`);
    return true;
  } catch (err) {
    console.warn(`[Bridge] Could not delete ${filePath} (may still be open in CypCut):`, (err as Error).message);
    return false;
  }
}

async function fetchBridgeJobs(): Promise<BridgePollResponse | null> {
  try {
    const machineParam = config.machineCode?.trim();
    const qs = machineParam ? `?machine=${encodeURIComponent(machineParam)}` : '';
    const headers: Record<string, string> = { 'X-Bridge-Token': config.bridgeToken };
    if (machineParam) headers['X-Bridge-Machine'] = machineParam;
    const res = await fetch(`${config.serverUrl}/api/bridge/jobs${qs}`, {
      headers,
    });
    if (!res.ok) {
      console.warn(`[Bridge] Poll HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as BridgePollResponse;
  } catch (err) {
    console.warn(`[Bridge] Waiting for Office Server (${config.serverUrl})...`, (err as Error).message);
    return null;
  }
}

async function ackBackend(jobId: string, folderState: string, productionStatus?: string) {
  await fetch(`${config.serverUrl}/api/bridge/jobs/${jobId}/ack`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Bridge-Token': config.bridgeToken,
    },
    body: JSON.stringify({ folderState, productionStatus }),
  }).catch((err) => console.error(`[Bridge] ACK failed for ${jobId}:`, err.message));
}

async function cleanupCompletedAndHeldFiles(forceUsbAck = false) {
  const data = await fetchBridgeJobs();
  if (!data) return null;

  // Enforce Admin-controlled USB Mass Storage policy on this Laser PC
  const usbResult = await enforceUsbPolicy(data.usbPolicy, forceUsbAck);

  // Delete local temp files for any job that is Completed or back on PAYMENT_HOLD
  for (const item of data.cleanup || []) {
    const target = tempFilePathFor(item.id, item.filename);
    deleteTempFile(target, `${item.jobCode} ${item.reason}`);
  }

  // Also sweep any orphaned temp files not in the active released list
  const activeIds = new Set((data.released || []).map((j) => j.id));
  try {
    for (const entry of fs.readdirSync(TEMP_DIR)) {
      const jobId = entry.split('_')[0];
      if (jobId && !activeIds.has(jobId)) {
        deleteTempFile(path.join(TEMP_DIR, entry), 'orphan cleanup');
      }
    }
  } catch {
    // ignore read errors
  }
  return usbResult;
}

function resolveCypCutExePath(): string | null {
  const candidates = [
    config.cypCutExePath?.trim(),
    'C:\\Program Files (x86)\\Friendess\\CypCutE\\CypCutE.exe',
    'C:\\Program Files\\Friendess\\CypCutE\\CypCutE.exe',
    'C:\\Program Files (x86)\\Friendess\\CypCut\\CypCut.exe',
    'C:\\Program Files (x86)\\CypCut\\CypCut.exe',
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function launchInCypCut(filePath: string): { launched: boolean; method: string } {
  // Safety Interlock: Only opens the verified CAD file. Never triggers machine motion/laser fire.
  const exePath = resolveCypCutExePath();
  if (exePath) {
    const child = spawn(exePath, [filePath], {
      cwd: path.dirname(exePath),
      detached: true,
      windowsHide: false,
      stdio: 'ignore',
    });
    child.unref();
    return { launched: true, method: `${path.basename(exePath)} (${exePath})` };
  }

  // Fallback on Windows PCs without CypCutE installed: open via Windows default CAD handler
  const child = spawn('cmd', ['/c', 'start', '', filePath], { detached: true, stdio: 'ignore' });
  child.unref();
  return { launched: true, method: `Windows default CAD handler (CypCutE.exe not found at ${config.cypCutExePath})` };
}

// Local Loopback Launcher (strictly 127.0.0.1) so Dashboard "Open in CypCut" works directly on AORE PC
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Token');
  // Required by Chrome/Edge Private Network Access (PNA) when https://qaswafabrications.com calls http://127.0.0.1:47821
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    const detectedExe = resolveCypCutExePath();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'qaswa-cypcut-bridge',
        serverUrl: config.serverUrl,
        machineCode: config.machineCode || 'ALL',
        mode: config.directSharePath ? 'direct-server-share-with-temp-fallback' : 'on-demand-temp-auto-delete',
        tempDir: TEMP_DIR,
        cypCutExePath: detectedExe || config.cypCutExePath,
        cypCutConfigured: Boolean(detectedExe),
        usbStorageState: readWindowsUsbStorageState(),
      })
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/usb/sync') {
    cleanupCompletedAndHeldFiles(true)
      .then((usbResult) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            usbStorageState: readWindowsUsbStorageState(),
            result: usbResult,
          })
        );
      })
      .catch((err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: (err as Error).message }));
      });
    return;
  }

  if (req.method === 'POST' && req.url === '/open') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', async () => {
      try {
        const { jobId, filename } = JSON.parse(body) as { jobId: string; filename: string };
        if (!jobId) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'jobId is required' }));
          return;
        }

        // Verify job is currently RELEASED on the Main Server
        const poll = await fetchBridgeJobs();
        const job = poll?.released.find((j) => j.id === jobId);
        if (!job) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: config.machineCode
                ? `Job is either on 50% Payment Hold or not assigned to this laser PC (${config.machineCode}).`
                : 'Blocked by 50% Payment Gate or job is not released on the Main Server.',
            })
          );
          return;
        }

        let targetPath = '';
        let storageMode = 'Temp Local (Auto-Delete)';

        // 1. Prefer Direct Main Server Share if configured & reachable (zero local copy)
        if (config.directSharePath && job.storageFilename) {
          const shareCandidate = path.join(config.directSharePath, job.storageFilename);
          if (fs.existsSync(shareCandidate)) {
            targetPath = shareCandidate;
            storageMode = 'Main Server Share (Direct)';
          }
        }

        // 2. Otherwise fetch on-demand into hidden temp folder (auto-deleted on Complete/Hold)
        if (!targetPath) {
          const fileRes = await fetch(`${config.serverUrl}${job.downloadPath}`, {
            headers: { 'X-Bridge-Token': config.bridgeToken },
          });
          if (!fileRes.ok) {
            res.writeHead(fileRes.status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Main Server refused file transfer (HTTP ${fileRes.status})` }));
            return;
          }

          const buf = Buffer.from(await fileRes.arrayBuffer());
          const actualHash = sha256OfBuffer(buf);
          if (job.checksum && job.checksum.startsWith('sha256:') && !job.checksum.includes('...')) {
            if (actualHash !== job.checksum) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'SHA-256 integrity mismatch — aborted launch.' }));
              return;
            }
          }

          targetPath = tempFilePathFor(job.id, job.filename || filename);
          if (fs.existsSync(targetPath)) {
            try {
              fs.chmodSync(targetPath, 0o666);
            } catch {
              // ignore
            }
          }
          fs.writeFileSync(targetPath, buf);
          try {
            fs.chmodSync(targetPath, 0o444); // Read-only while open in CypCut
          } catch {
            // ignore
          }
        }

        const result = launchInCypCut(targetPath);
        await ackBackend(
          job.id,
          storageMode === 'Main Server Share (Direct)'
            ? 'Open in CypCut (Main Server)'
            : 'Open in CypCut (Temp)',
          'Cutting'
        );

        console.log(`[Bridge] Opened ${job.jobCode} (${storageMode}) via ${result.method}`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            mode: storageMode,
            method: `${result.method} [${storageMode}]`,
          })
        );
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: (err as Error).message }));
      }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/cleanup') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const { jobId, filename } = JSON.parse(body) as { jobId: string; filename: string };
        const deleted = jobId && filename ? deleteTempFile(tempFilePathFor(jobId, filename), 'manual complete') : false;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, deleted }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: (err as Error).message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(config.localPort, '127.0.0.1', () => {
  const detectedExe = resolveCypCutExePath();
  console.log('============================================================');
  console.log(' Qaswa Fabrications — CypCutE Machine Bridge Agent');
  console.log(` Server URL    : ${config.serverUrl}`);
  console.log(` CypCutE Exe   : ${detectedExe ? `${detectedExe} [FOUND]` : `${config.cypCutExePath} [NOT FOUND ON THIS PC]`}`);
  console.log(` Laser Machine : ${config.machineCode || '(All CNC Lasers — set machineCode for per-machine isolation)'}`);
  console.log(` Direct Share  : ${config.directSharePath || '(Disabled — using on-demand temp + auto-delete)'}`);
  console.log(` Temp Cache    : ${TEMP_DIR}`);
  console.log(` USB Storage   : ${readWindowsUsbStorageState()} (USBSTOR — Keyboard/Mouse/CypCutE Dongle Safe)`);
  console.log(` Local Launcher: http://127.0.0.1:${config.localPort}`);
  console.log('============================================================');
  cleanupCompletedAndHeldFiles(true);
  setInterval(() => cleanupCompletedAndHeldFiles(false), config.pollIntervalMs);
});
