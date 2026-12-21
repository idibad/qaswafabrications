#!/usr/bin/env node
/**
 * Qaswa Fabrications — Hardware Machine Fingerprint Utility
 * Computes a deterministic, copy-resistant Windows hardware fingerprint:
 *   QF-XXXX-XXXX-XXXX-XXXX
 *
 * Used by:
 *   1. Clients (via Get-Machine-ID.bat) to send their PC's ID to the vendor.
 *   2. Runtime launcher (launcher.cjs) to verify license.qaswa belongs to THIS PC.
 */
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import os from 'node:os';

function safeExec(cmd) {
  try {
    return execSync(cmd, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
  } catch {
    return '';
  }
}

export function getMachineFingerprint() {
  const parts = [];

  if (process.platform === 'win32') {
    // 1. Windows MachineGuid (unique per OS installation)
    const regOut = safeExec(
      'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid'
    );
    const guidMatch = regOut.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    if (guidMatch?.[1]) parts.push(`guid:${guidMatch[1].trim()}`);

    // 2. Motherboard, BIOS & CPU hardware IDs via PowerShell CIM (works on Win10/11/Server)
    const cimCmd =
      'powershell -NoProfile -Command "$b=(Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty SerialNumber); ' +
      '$s=(Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty SerialNumber); ' +
      '$c=(Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ProcessorId); ' +
      'Write-Output \\"$b|$s|$c\\""';
    const cimOut = safeExec(cimCmd);
    if (cimOut) parts.push(`hw:${cimOut}`);
  } else {
    parts.push(`host:${os.hostname()}`, `arch:${os.arch()}`, `plat:${os.platform()}`);
  }

  if (parts.length === 0) {
    parts.push(`fallback:${os.hostname()}:${os.arch()}:${os.cpus()[0]?.model || ''}`);
  }

  const digest = crypto
    .createHash('sha256')
    .update(`QASWA-HW-FP-v1|${parts.join('|')}`)
    .digest('hex')
    .toUpperCase();

  return `QF-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}`;
}

// CLI execution
if (process.argv[1] && process.argv[1].endsWith('machine-id.mjs')) {
  const id = getMachineFingerprint();
  if (process.argv.includes('--raw')) {
    console.log(id);
  } else {
    console.log('=====================================================');
    console.log(' Qaswa Fabrications — Machine Hardware Fingerprint');
    console.log('=====================================================');
    console.log('');
    console.log(`  Machine ID : ${id}`);
    console.log(`  PC Name    : ${os.hostname()}`);
    console.log('');
    console.log(' Send this Machine ID to Qaswa Fabrications support');
    console.log(' to receive your signed license.qaswa file.');
    console.log('=====================================================');
  }
}
