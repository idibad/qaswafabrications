import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  computeConfirmedPct,
  nowStamp,
  prisma,
  requireAuth,
  requireRole,
  writeAudit,
} from '../lib/core.js';

export async function cypcutRoutes(app: FastifyInstance) {
  app.post('/api/cypcut/jobs', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER'], reply) || !user) return;

    const schema = z.object({
      documentId: z.string(),
      invoiceId: z.string(),
      material: z.string().optional().default('Mild Steel (Per CAD)'),
      thicknessMm: z.number().optional().default(3.0),
      quantity: z.number().int().positive().optional().default(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const [doc, inv, jobCount] = await Promise.all([
      prisma.document.findUnique({ where: { id: parsed.data.documentId } }),
      prisma.invoice.findUnique({
        where: { id: parsed.data.invoiceId },
        include: { items: true, payments: true },
      }),
      prisma.cypCutJob.count(),
    ]);
    if (!doc || !inv) return reply.code(404).send({ error: 'Document or Invoice not found' });

    const existingActive = await prisma.cypCutJob.findFirst({
      where: {
        documentId: doc.id,
        invoiceId: inv.id,
        productionStatus: { not: 'Completed' },
      },
    });
    if (existingActive) {
      return reply.code(200).send(existingActive);
    }

    if (!doc.linkedInvoiceId) {
      await prisma.document.update({
        where: { id: doc.id },
        data: { linkedInvoiceId: inv.id, linkedClient: inv.clientCompany },
      });
    }

    const pct = computeConfirmedPct(inv);
    const released = pct >= 50;
    const jobCode = `JOB-${new Date().getFullYear()}-${String(411 + jobCount).padStart(4, '0')}`;

    const job = await prisma.cypCutJob.create({
      data: {
        jobCode,
        documentId: doc.id,
        filename: doc.filename,
        checksum: doc.checksum,
        invoiceId: inv.id,
        clientCompany: inv.clientCompany,
        material: parsed.data.material,
        thicknessMm: parsed.data.thicknessMm,
        quantity: parsed.data.quantity,
        releaseStatus: released ? 'RELEASED' : 'PAYMENT_HOLD',
        productionStatus: released ? 'Sent to CypCut' : 'Queued',
        folderState: released ? 'Server Vault (Ready for CypCut)' : 'Not Transferred',
        releasedBy: released ? user.fullName : undefined,
        releasedAt: released ? nowStamp() : undefined,
      },
    });

    await writeAudit(
      user.fullName,
      user.role,
      `Queued ${doc.filename} as ${jobCode} (${released ? 'RELEASED ≥50%' : 'PAYMENT_HOLD <50%'})`,
      jobCode,
      released ? 'success' : 'warning',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_JOB_QUEUED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'CypCutJob',
        entityId: job.id,
        afterState: { jobCode, filename: doc.filename, releaseStatus: job.releaseStatus, confirmedPct: pct },
        req,
      }
    );
    return reply.code(201).send(job);
  });

  app.post('/api/cypcut/jobs/:id/override', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({ reason: z.string().min(6) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Reason (min 6 chars) required' });

    const before = await prisma.cypCutJob.findUnique({ where: { id } });
    if (!before) return reply.code(404).send({ error: 'Job not found' });

    const job = await prisma.cypCutJob.update({
      where: { id },
      data: {
        releaseStatus: 'OVERRIDE_RELEASED',
        productionStatus: 'Sent to CypCut',
        folderState: 'Server Vault (Ready for CypCut)',
        releasedBy: user.fullName,
        releasedAt: nowStamp(),
        overrideReason: parsed.data.reason,
      },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `SUPER ADMIN OVERRIDE RELEASE: "${parsed.data.reason}"`,
      job.jobCode,
      'critical',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_OVERRIDE_RELEASED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'CypCutJob',
        entityId: job.id,
        beforeState: { releaseStatus: before.releaseStatus, folderState: before.folderState },
        afterState: { releaseStatus: job.releaseStatus, folderState: job.folderState, overrideReason: parsed.data.reason },
        req,
      }
    );
    return job;
  });

  app.patch('/api/cypcut/jobs/:id/status', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'MACHINE_OPERATOR'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({ productionStatus: z.enum(['Sent to CypCut', 'Cutting', 'Completed']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const existing = await prisma.cypCutJob.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: 'Job not found' });
    if (existing.releaseStatus === 'PAYMENT_HOLD') {
      return reply.code(403).send({ error: 'Blocked by backend 50% Admin-Confirmed Payment Gate' });
    }

    const folderState =
      parsed.data.productionStatus === 'Cutting'
        ? 'Open in CypCut (Temp)'
        : parsed.data.productionStatus === 'Completed'
        ? 'Completed (Local Temp Deleted)'
        : 'Server Vault (Ready for CypCut)';

    const updated = await prisma.cypCutJob.update({
      where: { id },
      data: { productionStatus: parsed.data.productionStatus, folderState },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Updated ${updated.jobCode} status → ${updated.productionStatus}`,
      updated.jobCode,
      'info',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_STATUS_CHANGED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'CypCutJob',
        entityId: updated.id,
        beforeState: { productionStatus: existing.productionStatus, folderState: existing.folderState },
        afterState: { productionStatus: updated.productionStatus, folderState: updated.folderState },
        req,
      }
    );
    return updated;
  });
}
