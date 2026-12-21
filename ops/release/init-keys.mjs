#!/usr/bin/env node
/**
 * Qaswa Fabrications — Vendor Key Pair & Master Encryption Secret Initializer
 * Run ONCE on your developer PC (NEVER ship vendor-keys/ to any client!).
 *
 * Generates:
 *   vendor-keys/vendor-private.pem  (Ed25519 private key — signs licenses & releases)
 *   vendor-keys/vendor-public.pem   (Ed25519 public key — embedded in client launcher/updater)
 *   vendor-keys/bundle-master.key   (32-byte hex secret — encrypts release bundles)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const keysDir = path.join(rootDir, 'vendor-keys');
const force = process.argv.includes('--force');

fs.mkdirSync(keysDir, { recursive: true });

const privPath = path.join(keysDir, 'vendor-private.pem');
const pubPath = path.join(keysDir, 'vendor-public.pem');
const masterPath = path.join(keysDir, 'bundle-master.key');

if (!force && (fs.existsSync(privPath) || fs.existsSync(masterPath))) {
  console.log('[OK] Vendor keys already exist in:', keysDir);
  console.log('     Pass --force ONLY if you intentionally want to rotate keys (invalidates old licenses!).');
  process.exit(0);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const masterSecret = crypto.randomBytes(32).toString('hex');

fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
fs.writeFileSync(pubPath, publicKey, { mode: 0o644 });
fs.writeFileSync(masterPath, masterSecret, { mode: 0o600 });

console.log('==================================================================');
console.log(' QASWA VENDOR SIGNING & ENCRYPTION KEYS GENERATED');
console.log('==================================================================');
console.log(' Private Signing Key :', privPath);
console.log(' Public Verify Key   :', pubPath);
console.log(' Bundle Master Key   :', masterPath);
console.log('');
console.log(' IMPORTANT: Back up vendor-keys/ securely offline.');
console.log(' NEVER copy vendor-private.pem or bundle-master.key to a client PC.');
console.log('==================================================================');
