import type { FastifyInstance } from 'fastify';
import { verifyAuditChain } from '../auditLogger.js';
import { prisma, requireAuth, requireRole } from '../lib/core.js';

export async function auditRoutes(app: FastifyInstance) {
  app.get('/api/audit-logs', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const q = req.query as {
      category?: string;
      severity?: string;
      search?: string;
      limit?: string;
    };
    const limit = Math.min(500, Math.max(20, Number(q.limit || 200)));
    const where: Record<string, unknown> = {};

    if (user.role === 'ACCOUNTANT') {
      where.category = { in: ['FINANCE', 'INVOICE', 'RATE_CARD'] };
    } else if (q.category && q.category !== 'ALL') {
      where.category = q.category;
    }
    if (q.severity && q.severity !== 'ALL') {
      where.severity = q.severity;
    }
    if (q.search && q.search.trim()) {
      const s = q.search.trim();
      where.OR = [
        { action: { contains: s, mode: 'insensitive' } },
        { target: { contains: s, mode: 'insensitive' } },
        { actor: { contains: s, mode: 'insensitive' } },
        { eventCode: { contains: s, mode: 'insensitive' } },
      ];
    }

    return prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  });

  app.get('/api/audit-logs/verify', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;
    return verifyAuditChain(prisma);
  });

  app.get('/api/audit-logs/export', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const q = req.query as { category?: string };
    const where: Record<string, unknown> = {};
    if (user.role === 'ACCOUNTANT') {
      where.category = { in: ['FINANCE', 'INVOICE', 'RATE_CARD'] };
    } else if (q.category && q.category !== 'ALL') {
      where.category = q.category;
    }

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });

    const csvCell = (val: unknown) => {
      const str =
        val === null || val === undefined
          ? ''
          : typeof val === 'object'
          ? JSON.stringify(val)
          : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const header = [
      'Seq',
      'Timestamp',
      'Category',
      'Event Code',
      'Severity',
      'Actor',
      'Actor Email',
      'Role',
      'Target',
      'Amount (PKR)',
      'Action',
      'IP Address',
      'Before State',
      'After State',
      'SHA-256 Entry Hash',
    ];
    const rows = logs.map((l) =>
      [
        l.seq,
        l.timestamp,
        l.category,
        l.eventCode,
        l.severity,
        l.actor,
        l.actorEmail || '',
        l.role,
        l.target,
        l.amountPkr ?? '',
        l.action,
        l.ipAddress || '',
        l.beforeState ?? '',
        l.afterState ?? '',
        l.entryHash || '',
      ]
        .map(csvCell)
        .join(',')
    );

    const csv = [header.join(','), ...rows].join('\n');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header(
      'Content-Disposition',
      `attachment; filename="qaswa-audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    return reply.send(csv);
  });
}
