import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

interface BridgeConfig {
  serverUrl: string;
  bridgeToken: string;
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
  reason: 'PAYMENT_HOLD' | 'COMPLETED';
}

interface BridgePollResponse {
  released: BridgeReleasedJob[];
  cleanup: BridgeCleanupJob[];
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
    const res = await fetch(`${config.serverUrl}/api/bridge/jobs`, {
      headers: { 'X-Bridge-Token': config.bridgeToken },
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

async function cleanupCompletedAndHeldFiles() {
  const data = await fetchBridgeJobs();
  if (!data) return;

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
}

function launchInCypCut(filePath: string): { launched: boolean; method: string } {
  // Safety Interlock: Only opens the verified CAD file. Never triggers machine motion/laser fire.
  if (config.cypCutExePath && fs.existsSync(config.cypCutExePath)) {
    const child = spawn(config.cypCutExePath, [filePath], { detached: true, stdio: 'ignore' });
    child.unref();
    return { launched: true, method: `CypCut.exe (${config.cypCutExePath})` };
  }

  // Fallback on Windows PCs without CypCut installed: open via Windows default CAD handler
  const child = spawn('cmd', ['/c', 'start', '', filePath], { detached: true, stdio: 'ignore' });
  child.unref();
  return { launched: true, method: 'Windows default CAD handler (CypCut.exe not found at configured path)' };
}

// Local Loopback Launcher (strictly 127.0.0.1) so Dashboard "Open in CypCut" works directly on AORE PC
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Bridge-Token');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'qaswa-cypcut-bridge',
        mode: config.directSharePath ? 'direct-server-share-with-temp-fallback' : 'on-demand-temp-auto-delete',
        tempDir: TEMP_DIR,
        cypCutConfigured: fs.existsSync(config.cypCutExePath),
      })
    );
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
              error: 'Blocked by 50% Payment Gate or job is not released on the Main Server.',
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
  console.log('============================================================');
  console.log(' Qaswa Fabrications — CypCut Machine Bridge Agent');
  console.log(` Office Server : ${config.serverUrl}`);
  console.log(` Direct Share  : ${config.directSharePath || '(Disabled — using on-demand temp + auto-delete)'}`);
  console.log(` Temp Cache    : ${TEMP_DIR}`);
  console.log(` Local Launcher: http://127.0.0.1:${config.localPort}`);
  console.log('============================================================');
  cleanupCompletedAndHeldFiles();
  setInterval(cleanupCompletedAndHeldFiles, config.pollIntervalMs);
});
