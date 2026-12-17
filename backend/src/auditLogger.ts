import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { FastifyRequest } from 'fastify';
import type { Prisma, PrismaClient, UserRole } from '@prisma/client';

export type AuditCategory =
  | 'FINANCE'
  | 'INVOICE'
  | 'RATE_CARD'
  | 'CYPCUT'
  | 'AUTH'
  | 'USERS'
  | 'STAFF'
  | 'DOCUMENTS'
  | 'CMS'
  | 'SYNC'
  | 'SYSTEM';

export type AuditSeverity = 'info' | 'success' | 'warning' | 'critical';

export interface AuditInput {
  category: AuditCategory;
  eventCode: string;
  actor: string;
  actorId?: string | null;
  actorEmail?: string | null;
  role: UserRole;
  action: string;
  target: string;
  entityType?: string | null;
  entityId?: string | null;
  amountPkr?: number | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  severity?: AuditSeverity;
  req?: FastifyRequest;
}

const AUDIT_DIR = path.resolve(process.cwd(), 'storage', 'audit-logs');
fs.mkdirSync(AUDIT_DIR, { recursive: true });

// In-process FIFO mutex to guarantee strictly monotonic seq & unbroken prevHash chain
let chainQueue: Promise<unknown> = Promise.resolve();

function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
}

export function computeAuditHash(fields: {
  seq: number;
  timestamp: string;
  category: string;
  eventCode: string;
  actor: string;
  actorId?: string | null;
  actorEmail?: string | null;
  role: string;
  action: string;
  target: string;
  entityType?: string | null;
  entityId?: string | null;
  amountPkr?: number | null;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
  severity: string;
  prevHash: string;
}): string {
  const payload = [
    fields.seq,
    fields.timestamp,
    fields.category,
    fields.eventCode,
    fields.actor,
    fields.actorId || '',
    fields.actorEmail || '',
    fields.role,
    fields.action,
    fields.target,
    fields.entityType || '',
    fields.entityId || '',
    fields.amountPkr !== null && fields.amountPkr !== undefined ? String(fields.amountPkr) : '',
    canonicalize(fields.beforeState ?? null),
    canonicalize(fields.afterState ?? null),
    fields.ipAddress || '',
    fields.severity,
    fields.prevHash,
  ].join('|');

  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function extractReqMeta(req?: FastifyRequest): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!req) return { ipAddress: null, userAgent: null };
  const xff = req.headers['x-forwarded-for'];
  const rawIp =
    typeof xff === 'string'
      ? xff.split(',')[0].trim()
      : Array.isArray(xff)
      ? xff[0]
      : req.ip || null;
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 180) : null;
  return { ipAddress: rawIp, userAgent: ua };
}

function nowStamp(): string {
  const d = new Date();
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 8)}`;
}

function appendToImmutableJsonl(record: Record<string, unknown>) {
  try {
    const month = new Date().toISOString().slice(0, 7);
    const filePath = path.join(AUDIT_DIR, `qaswa-audit-${month}.jsonl`);
    fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, { encoding: 'utf-8' });
  } catch {
    // Do not block primary PostgreSQL commit if disk log append fails
  }
}

export function recordAudit(prisma: PrismaClient, input: AuditInput): Promise<void> {
  const task = chainQueue.then(async () => {
    const timestamp = nowStamp();
    const severity = input.severity || 'info';
    const { ipAddress, userAgent } = extractReqMeta(input.req);

    const lastChained = await prisma.auditLog.findFirst({
      where: { seq: { gt: 0 } },
      orderBy: { seq: 'desc' },
      select: { seq: true, entryHash: true },
    });

    const seq = (lastChained?.seq || 0) + 1;
    const prevHash = lastChained?.entryHash || 'GENESIS';
    const amountPkr =
      typeof input.amountPkr === 'number' && Number.isFinite(input.amountPkr)
        ? Math.round(input.amountPkr * 100) / 100
        : null;

    const entryHash = computeAuditHash({
      seq,
      timestamp,
      category: input.category,
      eventCode: input.eventCode,
      actor: input.actor,
      actorId: input.actorId || null,
      actorEmail: input.actorEmail || null,
      role: input.role,
      action: input.action,
      target: input.target,
      entityType: input.entityType || null,
      entityId: input.entityId || null,
      amountPkr,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      ipAddress,
      severity,
      prevHash,
    });

    const created = await prisma.auditLog.create({
      data: {
        seq,
        timestamp,
        category: input.category,
        eventCode: input.eventCode,
        actor: input.actor,
        actorId: input.actorId || null,
        actorEmail: input.actorEmail || null,
        role: input.role,
        action: input.action,
        target: input.target,
        entityType: input.entityType || null,
        entityId: input.entityId || null,
        amountPkr,
        beforeState: (input.beforeState ?? undefined) as Prisma.InputJsonValue | undefined,
        afterState: (input.afterState ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress,
        userAgent,
        severity,
        prevHash,
        entryHash,
      },
    });

    appendToImmutableJsonl({
      id: created.id,
      seq: created.seq,
      timestamp: created.timestamp,
      category: created.category,
      eventCode: created.eventCode,
      actor: created.actor,
      actorEmail: created.actorEmail,
      role: created.role,
      action: created.action,
      target: created.target,
      entityType: created.entityType,
      entityId: created.entityId,
      amountPkr: created.amountPkr,
      beforeState: created.beforeState,
      afterState: created.afterState,
      ipAddress: created.ipAddress,
      severity: created.severity,
      prevHash: created.prevHash,
      entryHash: created.entryHash,
    });
  });

  chainQueue = task.catch(() => {});
  return task;
}

export async function verifyAuditChain(prisma: PrismaClient) {
  const [totalEntries, chainedRows] = await Promise.all([
    prisma.auditLog.count(),
    prisma.auditLog.findMany({
      where: { seq: { gt: 0 } },
      orderBy: { seq: 'asc' },
    }),
  ]);

  let expectedPrevHash = 'GENESIS';
  let expectedSeq = 1;

  for (const row of chainedRows) {
    if (row.seq !== expectedSeq) {
      return {
        valid: false,
        totalEntries,
        chainedEntries: chainedRows.length,
        legacyUnchainedEntries: totalEntries - chainedRows.length,
        brokenAtSeq: row.seq,
        brokenAtId: row.id,
        reason: `Missing sequence gap: expected #${expectedSeq}, found #${row.seq}`,
      };
    }
    if ((row.prevHash || '') !== expectedPrevHash) {
      return {
        valid: false,
        totalEntries,
        chainedEntries: chainedRows.length,
        legacyUnchainedEntries: totalEntries - chainedRows.length,
        brokenAtSeq: row.seq,
        brokenAtId: row.id,
        reason: `Previous hash mismatch at #${row.seq}`,
      };
    }

    const recomputed = computeAuditHash({
      seq: row.seq,
      timestamp: row.timestamp,
      category: row.category,
      eventCode: row.eventCode,
      actor: row.actor,
      actorId: row.actorId,
      actorEmail: row.actorEmail,
      role: row.role,
      action: row.action,
      target: row.target,
      entityType: row.entityType,
      entityId: row.entityId,
      amountPkr: row.amountPkr,
      beforeState: row.beforeState,
      afterState: row.afterState,
      ipAddress: row.ipAddress,
      severity: row.severity,
      prevHash: row.prevHash || 'GENESIS',
    });

    if (recomputed !== row.entryHash) {
      return {
        valid: false,
        totalEntries,
        chainedEntries: chainedRows.length,
        legacyUnchainedEntries: totalEntries - chainedRows.length,
        brokenAtSeq: row.seq,
        brokenAtId: row.id,
        reason: `Entry hash tampered at #${row.seq} (${row.eventCode} on ${row.target})`,
      };
    }

    expectedPrevHash = row.entryHash || '';
    expectedSeq++;
  }

  const last = chainedRows[chainedRows.length - 1];
  return {
    valid: true,
    totalEntries,
    chainedEntries: chainedRows.length,
    legacyUnchainedEntries: totalEntries - chainedRows.length,
    lastSeq: last?.seq || 0,
    lastHash: last?.entryHash || null,
  };
}
