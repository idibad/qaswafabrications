#!/usr/bin/env node
/**
 * Qaswa Fabrications — Encrypted & Cryptographically Signed Release Packager
 *
 * Usage:
 *   node ops/release/build-release.mjs --version 1.1.0 --notes "Mobile dashboard optimization"
 *
 * What it produces in releases/:
 *   - staging/v<version>/runtime/  (encrypted runtime files, zero plain-text source)
 *   - qaswa-release-<version>.zip  (signed update archive for remote or USB updates)
 *   - latest.json                  (Ed25519-signed release manifest for client auto-updaters)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const backendDir = path.join(rootDir, 'backend');
const bridgeDir = path.join(rootDir, 'qaswa-bridge');
const keysDir = path.join(rootDir, 'vendor-keys');
const releasesDir = path.join(rootDir, 'releases');

// Load esbuild from backend/node_modules (already installed via tsx/vite)
const requireFromBackend = createRequire(path.join(backendDir, 'package.json'));
const esbuild = requireFromBackend('esbuild');

function getArg(name, fallback = null) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const privPath = path.join(keysDir, 'vendor-private.pem');
const pubPath = path.join(keysDir, 'vendor-public.pem');
const masterPath = path.join(keysDir, 'bundle-master.key');

if (!fs.existsSync(privPath) || !fs.existsSync(pubPath) || !fs.existsSync(masterPath)) {
  console.error('[ERROR] Vendor keys missing! Run first: node ops/release/init-keys.mjs');
  process.exit(1);
}

const backendPkg = JSON.parse(fs.readFileSync(path.join(backendDir, 'package.json'), 'utf8'));
const version = getArg('version', backendPkg.version || '1.0.0');
const notes = getArg('notes', `Qaswa Fabrications release v${version}`);
const privateKey = fs.readFileSync(privPath, 'utf8');
const publicKey = fs.readFileSync(pubPath, 'utf8');
const masterSecretHex = fs.readFileSync(masterPath, 'utf8').trim();

const stagingRoot = path.join(releasesDir, 'staging', `v${version}`);
const runtimeDir = path.join(stagingRoot, 'runtime');
fs.rmSync(stagingRoot, { recursive: true, force: true });
fs.mkdirSync(path.join(runtimeDir, 'prisma'), { recursive: true });

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function deriveReleaseKey(masterHex, relVersion, saltHex) {
  return crypto
    .createHash('sha256')
    .update(Buffer.from(masterHex, 'hex'))
    .update(`|QASWA-AES256-v1|${relVersion}|${saltHex}`)
    .digest();
}

function encryptBundle(plainTextBuffer, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainTextBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Binary format: [4B magic "QENC"][1B ver=1][12B IV][16B authTag][ciphertext]
  const magic = Buffer.from('QENC', 'ascii');
  const ver = Buffer.from([1]);
  return Buffer.concat([magic, ver, iv, authTag, encrypted]);
}

console.log(`[1/5] Bundling & minifying Backend API (v${version})...`);
const externalDeps = Object.keys(backendPkg.dependencies || {});
const backendBuild = await esbuild.build({
  entryPoints: [path.join(backendDir, 'src', 'server.ts')],
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  write: false,
  legalComments: 'none',
  external: externalDeps,
});
const backendPlainBuf = Buffer.from(backendBuild.outputFiles[0].contents);

console.log(`[2/5] Bundling & minifying CypCut Bridge (v${version})...`);
const bridgeBuild = await esbuild.build({
  entryPoints: [path.join(bridgeDir, 'src', 'index.ts')],
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  write: false,
  legalComments: 'none',
});
const bridgePlainBuf = Buffer.from(bridgeBuild.outputFiles[0].contents);

console.log('[3/5] Encrypting bundles with AES-256-GCM & signing release manifest (Ed25519)...');
const saltHex = crypto.randomBytes(16).toString('hex');
const releaseKey = deriveReleaseKey(masterSecretHex, version, saltHex);

const appEncBuf = encryptBundle(backendPlainBuf, releaseKey);
const bridgeEncBuf = encryptBundle(bridgePlainBuf, releaseKey);

fs.writeFileSync(path.join(runtimeDir, 'app.qaswa.enc'), appEncBuf);
fs.writeFileSync(path.join(runtimeDir, 'bridge.qaswa.enc'), bridgeEncBuf);

// Copy Prisma schema & production-only package.json
const schemaSrc = fs.readFileSync(path.join(backendDir, 'prisma', 'schema.prisma'));
fs.writeFileSync(path.join(runtimeDir, 'prisma', 'schema.prisma'), schemaSrc);

const prodPkg = {
  name: 'qaswa-fabrication-runtime',
  version,
  private: true,
  dependencies: {
    ...backendPkg.dependencies,
    prisma: backendPkg.devDependencies?.prisma || '^6.3.1',
  },
};
const prodPkgBuf = Buffer.from(JSON.stringify(prodPkg, null, 2), 'utf8');
fs.writeFileSync(path.join(runtimeDir, 'package.json'), prodPkgBuf);

const releaseManifest = {
  schema: 'qaswa-release-v1',
  version,
  releasedAt: new Date().toISOString(),
  notes,
  salt: saltHex,
  files: {
    'app.qaswa.enc': sha256Buf(appEncBuf),
    'bridge.qaswa.enc': sha256Buf(bridgeEncBuf),
    'prisma/schema.prisma': sha256Buf(schemaSrc),
    'package.json': sha256Buf(prodPkgBuf),
  },
};

const manifestJson = JSON.stringify(releaseManifest, null, 2);
const manifestSig = crypto
  .sign(null, Buffer.from(manifestJson, 'utf8'), privateKey)
  .toString('base64');

fs.writeFileSync(path.join(runtimeDir, 'release.json'), manifestJson, 'utf8');
fs.writeFileSync(path.join(runtimeDir, 'release.sig'), manifestSig, 'utf8');

console.log('[4/5] Building minified RAM-only secure launcher (launcher.cjs)...');
// XOR-mask master secret so it does not appear as a literal hex string in launcher.cjs
const maskBytes = crypto.randomBytes(32);
const secretBytes = Buffer.from(masterSecretHex, 'hex');
const maskedBytes = Buffer.alloc(32);
for (let i = 0; i < 32; i++) {
  maskedBytes[i] = secretBytes[i] ^ maskBytes[i];
}

const launcherSource = `
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const { execSync } = require('node:child_process');

const VENDOR_PUB_KEY = ${JSON.stringify(publicKey)};
const K_MASK = Buffer.from(${JSON.stringify(maskBytes.toString('base64'))}, 'base64');
const K_DATA = Buffer.from(${JSON.stringify(maskedBytes.toString('base64'))}, 'base64');

function unmaskKey() {
  const out = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) out[i] = K_DATA[i] ^ K_MASK[i];
  return out;
}

function safeExec(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
  } catch {
    return '';
  }
}

function computeMachineId() {
  const parts = [];
  if (process.platform === 'win32') {
    const regOut = safeExec('reg query "HKLM\\\\SOFTWARE\\\\Microsoft\\\\Cryptography" /v MachineGuid');
    const m = regOut.match(/MachineGuid\\s+REG_SZ\\s+([^\\r\\n]+)/i);
    if (m && m[1]) parts.push('guid:' + m[1].trim());
    const cimCmd =
      'powershell -NoProfile -Command "$b=(Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty SerialNumber); ' +
      '$s=(Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty SerialNumber); ' +
      '$c=(Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ProcessorId); ' +
      'Write-Output \\"$b|$s|$c\\""';
    const cimOut = safeExec(cimCmd);
    if (cimOut) parts.push('hw:' + cimOut);
  } else {
    parts.push('host:' + os.hostname(), 'arch:' + os.arch(), 'plat:' + os.platform());
  }
  if (parts.length === 0) {
    parts.push('fallback:' + os.hostname() + ':' + os.arch() + ':' + (os.cpus()[0]?.model || ''));
  }
  const digest = crypto.createHash('sha256').update('QASWA-HW-FP-v1|' + parts.join('|')).digest('hex').toUpperCase();
  return 'QF-' + digest.slice(0, 4) + '-' + digest.slice(4, 8) + '-' + digest.slice(8, 12) + '-' + digest.slice(12, 16);
}

function fail(msg) {
  console.error('');
  console.error('====================================================================');
  console.error(' [QASWA SECURITY GUARD] STARTUP BLOCKED');
  console.error(' ' + msg);
  console.error('====================================================================');
  process.exit(78);
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--machine-id')) {
    console.log(computeMachineId());
    return;
  }

  const targetArg = args.find((a) => a.startsWith('--target='));
  const target = targetArg ? targetArg.split('=')[1] : 'api';
  const verifyOnly = args.includes('--verify-only');

  const runtimeDir = __dirname;
  const installRoot = path.resolve(runtimeDir, '..');

  // 1. Locate & Verify Hardware-Bound License
  const licenseCandidates = [
    process.env.QASWA_LICENSE_PATH,
    path.join(installRoot, 'license.qaswa'),
    path.join(process.cwd(), 'license.qaswa'),
  ].filter(Boolean);
  const licensePath = licenseCandidates.find((p) => fs.existsSync(p));
  if (!licensePath) {
    fail('Missing license.qaswa file. Run Get-Machine-ID.bat and request a signed license.');
  }

  let licDoc;
  try {
    licDoc = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
  } catch {
    fail('license.qaswa is corrupted or unreadable.');
  }
  if (!licDoc || !licDoc.payload || !licDoc.signature) {
    fail('Invalid license.qaswa format.');
  }
  const canonicalLic = JSON.stringify(licDoc.payload);
  const licValid = crypto.verify(
    null,
    Buffer.from(canonicalLic, 'utf8'),
    VENDOR_PUB_KEY,
    Buffer.from(licDoc.signature, 'base64')
  );
  if (!licValid) {
    fail('Invalid license signature — unauthorized edit detected in license.qaswa.');
  }

  const currentMachineId = computeMachineId();
  if (licDoc.payload.machineId !== currentMachineId) {
    fail(
      'Hardware mismatch! This license is bound to ' +
        licDoc.payload.machineId +
        ' but this PC is ' +
        currentMachineId +
        '. Copying to unauthorized machines is blocked.'
    );
  }

  if (licDoc.payload.expiresAt) {
    const exp = new Date(licDoc.payload.expiresAt + 'T23:59:59Z');
    if (Date.now() > exp.getTime()) {
      fail('License expired on ' + licDoc.payload.expiresAt + '. Contact Qaswa Fabrications to renew.');
    }
  }

  // 2. Verify Ed25519 Signed Release Manifest & File Integrity
  const manifestPath = path.join(runtimeDir, 'release.json');
  const sigPath = path.join(runtimeDir, 'release.sig');
  if (!fs.existsSync(manifestPath) || !fs.existsSync(sigPath)) {
    fail('Missing release.json or release.sig — runtime integrity cannot be verified.');
  }
  const manifestRaw = fs.readFileSync(manifestPath, 'utf8');
  const sigB64 = fs.readFileSync(sigPath, 'utf8').trim();
  const sigValid = crypto.verify(
    null,
    Buffer.from(manifestRaw, 'utf8'),
    VENDOR_PUB_KEY,
    Buffer.from(sigB64, 'base64')
  );
  if (!sigValid) {
    fail('Release signature invalid — unauthorized modification detected.');
  }

  const manifest = JSON.parse(manifestRaw);
  for (const [relFile, expectedHash] of Object.entries(manifest.files || {})) {
    const absFile = path.join(runtimeDir, relFile);
    if (!fs.existsSync(absFile)) {
      fail('Protected runtime file missing: ' + relFile);
    }
    const actualHash = sha256File(absFile);
    if (actualHash !== expectedHash) {
      fail('Tamper detected in protected file: ' + relFile);
    }
  }

  // 3. Decrypt Target Bundle Strictly in RAM (Never Written to Disk)
  const encFile = target === 'bridge' ? 'bridge.qaswa.enc' : 'app.qaswa.enc';
  const encBuf = fs.readFileSync(path.join(runtimeDir, encFile));
  if (encBuf.length < 34 || encBuf.subarray(0, 4).toString('ascii') !== 'QENC') {
    fail('Corrupted encrypted bundle header: ' + encFile);
  }
  const iv = encBuf.subarray(5, 17);
  const authTag = encBuf.subarray(17, 33);
  const ciphertext = encBuf.subarray(33);

  const key = crypto
    .createHash('sha256')
    .update(unmaskKey())
    .update('|QASWA-AES256-v1|' + manifest.version + '|' + manifest.salt)
    .digest();

  let decryptedCode;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    decryptedCode = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    fail('Failed to decrypt ' + encFile + ' — authentication tag mismatch.');
  }

  process.env.QASWA_RELEASE_VERSION = manifest.version;
  process.env.QASWA_LICENSED_CLIENT = licDoc.payload.clientName;

  if (verifyOnly) {
    console.log(
      '[OK] Security verification passed | v' +
        manifest.version +
        ' | Client: ' +
        licDoc.payload.clientName +
        ' | Machine: ' +
        currentMachineId +
        ' | Target: ' +
        target +
        ' (' +
        decryptedCode.length +
        ' bytes decrypted in RAM)'
    );
    return;
  }

  // 4. Execute Decrypted Bundle In-Memory inside a Real CJS Module Context
  const virtualFilename = path.join(installRoot, target === 'bridge' ? 'bridge.cjs' : 'server.cjs');
  const mod = new Module(virtualFilename, module);
  mod.filename = virtualFilename;
  mod.paths = Array.from(
    new Set([
      path.join(installRoot, 'node_modules'),
      path.join(runtimeDir, 'node_modules'),
      path.join(installRoot, 'backend', 'node_modules'),
      ...Module._nodeModulePaths(installRoot),
    ])
  );
  mod._compile(decryptedCode, virtualFilename);
}

main();
`;

const launcherBuild = await esbuild.build({
  stdin: {
    contents: launcherSource,
    resolveDir: rootDir,
    loader: 'js',
  },
  bundle: false,
  minify: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  write: false,
  legalComments: 'none',
});
fs.writeFileSync(path.join(runtimeDir, 'launcher.cjs'), launcherBuild.outputFiles[0].contents);

// Also write a standalone verifier helper that client updater uses (with embedded vendor public key)
const verifierSource = `
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');

const VENDOR_PUB_KEY = ${JSON.stringify(publicKey)};
const [,, zipPath, expectedSha, sigB64] = process.argv;
if (!zipPath || !expectedSha || !sigB64) {
  console.error('Usage: node verify-update.cjs <zipPath> <expectedSha256> <ed25519SigBase64>');
  process.exit(2);
}
const actualSha = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
if (actualSha.toLowerCase() !== expectedSha.toLowerCase()) {
  console.error('[SECURITY] SHA-256 checksum mismatch! Expected ' + expectedSha + ', got ' + actualSha);
  process.exit(1);
}
const ok = crypto.verify(null, Buffer.from(actualSha, 'utf8'), VENDOR_PUB_KEY, Buffer.from(sigB64, 'base64'));
if (!ok) {
  console.error('[SECURITY] Ed25519 signature verification FAILED! Rejecting untrusted update.');
  process.exit(1);
}
console.log('[OK] Update archive cryptographically verified (SHA-256 + Ed25519).');
`;
const verifierBuild = await esbuild.build({
  stdin: { contents: verifierSource, resolveDir: rootDir, loader: 'js' },
  bundle: false,
  minify: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  write: false,
});
fs.writeFileSync(path.join(runtimeDir, 'verify-update.cjs'), verifierBuild.outputFiles[0].contents);

console.log(`[5/5] Creating signed release archive qaswa-release-${version}.zip...`);
fs.mkdirSync(releasesDir, { recursive: true });
const zipName = `qaswa-release-${version}.zip`;
const zipPath = path.join(releasesDir, zipName);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

execSync(
  `powershell -NoProfile -Command "Compress-Archive -Path '${runtimeDir}' -DestinationPath '${zipPath}' -Force"`,
  { stdio: 'inherit' }
);

const zipSha256 = sha256Buf(fs.readFileSync(zipPath));
const zipSig = crypto.sign(null, Buffer.from(zipSha256, 'utf8'), privateKey).toString('base64');

const latestManifest = {
  version,
  releasedAt: releaseManifest.releasedAt,
  notes,
  filename: zipName,
  sha256: zipSha256,
  signature: zipSig,
};

fs.writeFileSync(path.join(releasesDir, 'latest.json'), JSON.stringify(latestManifest, null, 2), 'utf8');

console.log('');
console.log('==================================================================');
console.log(` RELEASE v${version} BUILT, ENCRYPTED & SIGNED`);
console.log('==================================================================');
console.log(' Encrypted Runtime :', runtimeDir);
console.log(' Update Archive    :', zipPath);
console.log(' Release Manifest  :', path.join(releasesDir, 'latest.json'));
console.log(' Archive SHA-256   :', zipSha256);
console.log('==================================================================');
