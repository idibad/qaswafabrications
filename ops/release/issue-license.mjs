#!/usr/bin/env node
/**
 * Qaswa Fabrications — Ed25519 Hardware-Bound License Issuer (Vendor Only)
 *
 * Usage:
 *   node ops/release/issue-license.mjs --client "Qaswa Lahore" --machine "QF-XXXX-XXXX-XXXX-XXXX" [--expires "2027-12-31"] [--out "./license.qaswa"]
 *
 * Signs the license with vendor-keys/vendor-private.pem.
 * If the client edits ANY field or copies the app to another PC, the signature or hardware check fails.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMachineFingerprint } from './machine-id.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const privPath = path.join(rootDir, 'vendor-keys', 'vendor-private.pem');

function getArg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

if (!fs.existsSync(privPath)) {
  console.error('[ERROR] Vendor private key not found. Run: node ops/release/init-keys.mjs');
  process.exit(1);
}

const clientName = getArg('client') || 'Licensed Client';
let machineId = getArg('machine');
if (!machineId || machineId.toLowerCase() === 'this-pc') {
  machineId = getMachineFingerprint();
}
const expiresAt = getArg('expires') || null; // YYYY-MM-DD or null for perpetual
const outPath = path.resolve(
  process.cwd(),
  getArg('out') || path.join(rootDir, 'releases', `license-${clientName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.qaswa`)
);

const payload = {
  schema: 'qaswa-license-v1',
  clientName,
  machineId: machineId.trim().toUpperCase(),
  issuedAt: new Date().toISOString().slice(0, 10),
  expiresAt,
  features: ['api', 'cypcut-bridge', 'auto-update'],
};

const canonicalPayload = JSON.stringify(payload);
const privateKey = fs.readFileSync(privPath, 'utf8');
const signature = crypto.sign(null, Buffer.from(canonicalPayload, 'utf8'), privateKey).toString('base64');

const licenseDoc = {
  payload,
  signature,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(licenseDoc, null, 2), 'utf8');

console.log('=====================================================');
console.log(' SIGNED HARDWARE LICENSE ISSUED');
console.log('=====================================================');
console.log(' Client     :', payload.clientName);
console.log(' Machine ID :', payload.machineId);
console.log(' Expires    :', payload.expiresAt || 'Perpetual (No expiry)');
console.log(' Saved To   :', outPath);
console.log('=====================================================');
