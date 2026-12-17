import fs from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { PrismaClient, UserRole } from '@prisma/client';
import { AuditCategory, AuditSeverity, recordAudit } from '../auditLogger.js';

export const prisma = new PrismaClient();

export const PORT = Number(process.env.PORT || 4000);
export const HOST = process.env.HOST || '0.0.0.0';
export const JWT_SECRET = process.env.JWT_SECRET || 'qaswa-dev-secret-2026';
export const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || 'qaswa-aore-laser-bridge-token-2026';
export const STORAGE_DIR = path.resolve(process.cwd(), process.env.STORAGE_DIR || './storage');
export const ALLOWED_EXTS = new Set([
  'dxf',
  'lxds',
  'nc',
  'dwg',
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'step',
  'stp',
]);

fs.mkdirSync(STORAGE_DIR, { recursive: true });

export interface JwtUser {
  id: string;
  email: string;
  fullName: string;
  title?: string;
  role: UserRole;
}

export const nowStamp = () => {
  const d = new Date();
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
};

export function computeInvoiceTotal(inv: {
  items: { qty: number; unitPrice: number }[];
  adjustmentAmount: number;
  taxRatePct: number;
}) {
  const subtotal = inv.items.reduce((s, item) => s + item.qty * item.unitPrice, 0);
  const adjusted = Math.max(0, subtotal + (inv.adjustmentAmount || 0));
  return Math.round(adjusted * (1 + (inv.taxRatePct || 0) / 100));
}

export function computeConfirmedPct(inv: {
  items: { qty: number; unitPrice: number }[];
  payments: { amount: number; confirmationStatus: string }[];
  adjustmentAmount: number;
  taxRatePct: number;
}) {
  const total = computeInvoiceTotal(inv);
  if (total <= 0) return 0;
  const confirmed = inv.payments
    .filter((p) => p.confirmationStatus === 'CONFIRMED')
    .reduce((s, p) => s + p.amount, 0);
  return Math.min(100, Math.round((confirmed / total) * 100));
}

export function summarizeInvoiceForAudit(inv: {
  id: string;
  docType: string;
  invoiceNumber: string;
  clientCompany: string;
  clientName: string;
  adjustmentAmount: number;
  adjustmentNote?: string | null;
  taxRatePct: number;
  items: {
    description: string;
    material: string;
    gauge: string;
    process: string;
    qty: number;
    unitPrice: number;
  }[];
  payments?: {
    id: string;
    amount: number;
    method: string;
    reference: string;
    confirmationStatus: string;
  }[];
}): Record<string, unknown> {
  const subtotal = inv.items.reduce((s, it) => s + it.qty * it.unitPrice, 0);
  const total = computeInvoiceTotal(inv);
  const totalRft = inv.items.reduce((s, it) => s + it.qty, 0);
  const confirmedPaid = (inv.payments || [])
    .filter((p) => p.confirmationStatus === 'CONFIRMED')
    .reduce((s, p) => s + p.amount, 0);
  const confirmedPct = total > 0 ? Math.min(100, Math.round((confirmedPaid / total) * 100)) : 0;
  return {
    invoiceNumber: inv.invoiceNumber,
    docType: inv.docType,
    clientCompany: inv.clientCompany,
    itemCount: inv.items.length,
    totalRft,
    subtotal,
    adjustmentAmount: inv.adjustmentAmount,
    adjustmentNote: inv.adjustmentNote || null,
    taxRatePct: inv.taxRatePct,
    totalPkr: total,
    confirmedPaidPkr: confirmedPaid,
    confirmedPct,
    balancePkr: Math.max(0, total - confirmedPaid),
    items: inv.items.map((it) => ({
      description: it.description,
      material: it.material,
      gauge: it.gauge,
      process: it.process,
      qty: it.qty,
      unitPrice: it.unitPrice,
      lineTotal: it.qty * it.unitPrice,
    })),
  };
}

function inferCategoryFromTarget(
  target: string,
  action: string
): { category: AuditCategory; eventCode: string } {
  const t = target.toUpperCase();
  const a = action.toUpperCase();
  if (t.startsWith('QF-') || t.startsWith('QT-') || a.includes('PAYMENT') || a.includes('INVOICE')) {
    return { category: a.includes('PAYMENT') ? 'FINANCE' : 'INVOICE', eventCode: 'FINANCE_EVENT' };
  }
  if (t === 'RATE-CARD') return { category: 'RATE_CARD', eventCode: 'RATE_EVENT' };
  if (t.startsWith('JOB-') || a.includes('CYPCUT')) return { category: 'CYPCUT', eventCode: 'CYPCUT_EVENT' };
  if (t === 'AUTH-SESSION' || a.includes('SIGNED IN') || a.includes('PASSWORD')) {
    return { category: 'AUTH', eventCode: 'AUTH_EVENT' };
  }
  if (t.includes('@') || a.includes('USER ACCOUNT')) return { category: 'USERS', eventCode: 'USER_EVENT' };
  if (t.startsWith('QF-0') || a.includes('EMPLOYEE')) return { category: 'STAFF', eventCode: 'STAFF_EVENT' };
  if (t === 'WEBSITE-CMS' || a.includes('RFQ') || a.includes('WEBSITE')) {
    return { category: 'CMS', eventCode: 'CMS_EVENT' };
  }
  if (t === 'SYNC-ENGINE') return { category: 'SYNC', eventCode: 'OFFLINE_SYNC' };
  if (t.endsWith('.DXF') || t.endsWith('.PDF') || a.includes('UPLOADED')) {
    return { category: 'DOCUMENTS', eventCode: 'DOCUMENT_EVENT' };
  }
  return { category: 'SYSTEM', eventCode: 'GENERAL' };
}

export async function writeAudit(
  actor: string,
  role: UserRole,
  action: string,
  target: string,
  severity: AuditSeverity = 'info',
  extra?: {
    category?: AuditCategory;
    eventCode?: string;
    actorId?: string | null;
    actorEmail?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    amountPkr?: number | null;
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
    req?: FastifyRequest;
  }
) {
  const inferred = inferCategoryFromTarget(target, action);
  await recordAudit(prisma, {
    category: extra?.category || inferred.category,
    eventCode: extra?.eventCode || inferred.eventCode,
    actor,
    actorId: extra?.actorId ?? null,
    actorEmail: extra?.actorEmail ?? null,
    role,
    action,
    target,
    entityType: extra?.entityType ?? null,
    entityId: extra?.entityId ?? null,
    amountPkr: extra?.amountPkr ?? null,
    beforeState: extra?.beforeState ?? null,
    afterState: extra?.afterState ?? null,
    severity,
    req: extra?.req,
  });
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<JwtUser | null> {
  try {
    await req.jwtVerify();
    const payload = req.user as JwtUser;
    const dbUser = await prisma.user.findUnique({ where: { id: payload.id } });
    if (!dbUser || !dbUser.isActive) {
      reply.code(401).send({ error: 'Account disabled or revoked' });
      return null;
    }
    return {
      id: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.fullName,
      title: dbUser.title,
      role: dbUser.role,
    };
  } catch {
    reply.code(401).send({ error: 'Unauthorized' });
    return null;
  }
}

export function requireRole(user: JwtUser | null, allowed: UserRole[], reply: FastifyReply): boolean {
  if (!user) return false;
  if (!allowed.includes(user.role)) {
    reply.code(403).send({ error: `Forbidden for role ${user.role}` });
    return false;
  }
  return true;
}

export function verifyBridgeToken(req: FastifyRequest, reply: FastifyReply): boolean {
  const token = req.headers['x-bridge-token'];
  if (token !== BRIDGE_TOKEN) {
    reply.code(401).send({ error: 'Invalid bridge token' });
    return false;
  }
  return true;
}

export async function evaluateCypCutGateForInvoice(
  invoiceId: string,
  actor: JwtUser,
  req?: FastifyRequest
) {
  const inv = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { items: true, payments: true, cypCutJobs: true },
  });
  if (!inv) return [];
  const totalPkr = computeInvoiceTotal(inv);
  const confirmedPaid = inv.payments
    .filter((p) => p.confirmationStatus === 'CONFIRMED')
    .reduce((s, p) => s + p.amount, 0);
  const pct = computeConfirmedPct(inv);
  const changedJobs: string[] = [];

  for (const job of inv.cypCutJobs) {
    if (pct >= 50 && job.releaseStatus === 'PAYMENT_HOLD') {
      const before = {
        releaseStatus: job.releaseStatus,
        productionStatus: job.productionStatus,
        folderState: job.folderState,
      };
      await prisma.cypCutJob.update({
        where: { id: job.id },
        data: {
          releaseStatus: 'RELEASED',
          productionStatus: 'Sent to CypCut',
          folderState: 'Server Vault (Ready for CypCut)',
          releasedBy: actor.fullName,
          releasedAt: nowStamp(),
        },
      });
      await writeAudit(
        actor.fullName,
        actor.role,
        `Confirmed deposit reached ${pct}% (PKR ${confirmedPaid.toLocaleString()} / PKR ${totalPkr.toLocaleString()}) → Auto-Released ${job.jobCode} to CypCut Bridge`,
        job.jobCode,
        'success',
        {
          category: 'CYPCUT',
          eventCode: 'CYPCUT_AUTO_RELEASED',
          actorId: actor.id,
          actorEmail: actor.email,
          entityType: 'CypCutJob',
          entityId: job.id,
          amountPkr: confirmedPaid,
          beforeState: before,
          afterState: {
            releaseStatus: 'RELEASED',
            productionStatus: 'Sent to CypCut',
            folderState: 'Server Vault (Ready for CypCut)',
            invoiceNumber: inv.invoiceNumber,
            confirmedPct: pct,
          },
          req,
        }
      );
      changedJobs.push(`${job.jobCode}:RELEASED`);
    } else if (
      pct < 50 &&
      job.releaseStatus === 'RELEASED' &&
      (job.productionStatus === 'Queued' || job.productionStatus === 'Sent to CypCut')
    ) {
      const before = {
        releaseStatus: job.releaseStatus,
        productionStatus: job.productionStatus,
        folderState: job.folderState,
      };
      await prisma.cypCutJob.update({
        where: { id: job.id },
        data: {
          releaseStatus: 'PAYMENT_HOLD',
          productionStatus: 'Queued',
          folderState: 'Held (Local Temp Deleted)',
        },
      });
      await writeAudit(
        actor.fullName,
        actor.role,
        `Confirmed deposit dropped to ${pct}% → Auto-Held ${job.jobCode} (local temp file queued for deletion)`,
        job.jobCode,
        'critical',
        {
          category: 'CYPCUT',
          eventCode: 'CYPCUT_AUTO_QUARANTINED',
          actorId: actor.id,
          actorEmail: actor.email,
          entityType: 'CypCutJob',
          entityId: job.id,
          amountPkr: confirmedPaid,
          beforeState: before,
          afterState: {
            releaseStatus: 'PAYMENT_HOLD',
            productionStatus: 'Queued',
            folderState: 'Held (Local Temp Deleted)',
            invoiceNumber: inv.invoiceNumber,
            confirmedPct: pct,
          },
          req,
        }
      );
      changedJobs.push(`${job.jobCode}:HELD`);
    }
  }
  return changedJobs;
}
