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

async function resolveLaserMachine(machineId?: string, machineName?: string) {
  if (machineId) {
    const byId = await prisma.laserMachine.findUnique({ where: { id: machineId } });
    if (byId) return byId;
  }
  if (machineName) {
    const byName = await prisma.laserMachine.findFirst({
      where: {
        OR: [
          { name: { equals: machineName, mode: 'insensitive' } },
          { code: { equals: machineName, mode: 'insensitive' } },
        ],
      },
    });
    if (byName) return byName;
  }
  return prisma.laserMachine.findFirst({
    where: { isActive: true },
    orderBy: { code: 'asc' },
  });
}

export async function cypcutRoutes(app: FastifyInstance) {
  // CNC Laser Machine Registry CRUD
  app.get('/api/cypcut/machines', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    return prisma.laserMachine.findMany({ orderBy: { code: 'asc' } });
  });

  app.post('/api/cypcut/machines', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const schema = z.object({
      code: z.string().trim().min(2).max(24),
      name: z.string().trim().min(2).max(80),
      powerKw: z.string().trim().min(1).max(30).optional().default('3 kW'),
      bedSize: z.string().trim().min(1).max(40).optional().default('3000 × 1500 mm'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const code = parsed.data.code.toUpperCase();
    const existing = await prisma.laserMachine.findFirst({
      where: {
        OR: [
          { code: { equals: code, mode: 'insensitive' } },
          { name: { equals: parsed.data.name, mode: 'insensitive' } },
        ],
      },
    });
    if (existing) {
      return reply.code(409).send({ error: 'A CNC laser machine with this code or name already exists.' });
    }

    const machine = await prisma.laserMachine.create({
      data: {
        code,
        name: parsed.data.name,
        powerKw: parsed.data.powerKw,
        bedSize: parsed.data.bedSize,
        isActive: true,
      },
    });

    await writeAudit(
      user.fullName,
      user.role,
      `Added CNC Laser Machine ${machine.code} — ${machine.name} (${machine.powerKw})`,
      machine.code,
      'success',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_MACHINE_CREATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'LaserMachine',
        entityId: machine.id,
        afterState: machine,
        req,
      }
    );
    return reply.code(201).send(machine);
  });

  app.patch('/api/cypcut/machines/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      code: z.string().trim().min(2).max(24).optional(),
      name: z.string().trim().min(2).max(80).optional(),
      powerKw: z.string().trim().min(1).max(30).optional(),
      bedSize: z.string().trim().min(1).max(40).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const before = await prisma.laserMachine.findUnique({ where: { id } });
    if (!before) return reply.code(404).send({ error: 'Laser machine not found' });

    const updated = await prisma.laserMachine.update({
      where: { id },
      data: {
        ...(parsed.data.code ? { code: parsed.data.code.toUpperCase() } : {}),
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.powerKw ? { powerKw: parsed.data.powerKw } : {}),
        ...(parsed.data.bedSize ? { bedSize: parsed.data.bedSize } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      },
    });

    if (parsed.data.name && parsed.data.name !== before.name) {
      await prisma.cypCutJob.updateMany({
        where: { machineId: id },
        data: { machineName: updated.name },
      });
    }

    await writeAudit(
      user.fullName,
      user.role,
      `Updated CNC Laser Machine ${updated.code} (${updated.isActive ? 'Active' : 'Inactive'})`,
      updated.code,
      'info',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_MACHINE_UPDATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'LaserMachine',
        entityId: updated.id,
        beforeState: before,
        afterState: updated,
        req,
      }
    );
    return updated;
  });

  app.patch('/api/cypcut/machines/:id/usb', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      enabled: z.boolean(),
      reason: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const before = await prisma.laserMachine.findUnique({ where: { id } });
    if (!before) return reply.code(404).send({ error: 'Laser machine not found' });

    const reason =
      parsed.data.reason ||
      (parsed.data.enabled
        ? 'Temporarily unlocked by Admin'
        : 'Locked by Admin — USB flash drives blocked on machine PC');

    const updated = await prisma.laserMachine.update({
      where: { id },
      data: {
        usbStorageEnabled: parsed.data.enabled,
        usbUpdatedBy: user.fullName,
        usbUpdatedAt: nowStamp(),
        usbReason: reason,
      },
    });

    await writeAudit(
      user.fullName,
      user.role,
      `${parsed.data.enabled ? 'ENABLED' : 'DISABLED'} USB Mass Storage ports on ${updated.code} (${updated.name}) — "${reason}"`,
      updated.code,
      parsed.data.enabled ? 'warning' : 'success',
      {
        category: 'CYPCUT',
        eventCode: parsed.data.enabled ? 'USB_PORT_ENABLED' : 'USB_PORT_DISABLED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'LaserMachine',
        entityId: updated.id,
        beforeState: { usbStorageEnabled: before.usbStorageEnabled, usbEnforcedState: before.usbEnforcedState },
        afterState: { usbStorageEnabled: updated.usbStorageEnabled, usbReason: reason },
        req,
      }
    );
    return updated;
  });

  app.delete('/api/cypcut/machines/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const machine = await prisma.laserMachine.findUnique({ where: { id } });
    if (!machine) return reply.code(404).send({ error: 'Laser machine not found' });

    const activeJobs = await prisma.cypCutJob.count({
      where: { machineId: id, productionStatus: { not: 'Completed' } },
    });
    if (activeJobs > 0) {
      return reply
        .code(409)
        .send({ error: `Cannot delete ${machine.name} while ${activeJobs} active job(s) are assigned to it. Reassign them first.` });
    }

    await prisma.laserMachine.delete({ where: { id } });
    await writeAudit(
      user.fullName,
      user.role,
      `Removed CNC Laser Machine ${machine.code} — ${machine.name}`,
      machine.code,
      'warning',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_MACHINE_DELETED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'LaserMachine',
        entityId: machine.id,
        beforeState: machine,
        req,
      }
    );
    return { deleted: true, id };
  });

  app.post('/api/cypcut/jobs', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER'], reply) || !user) return;

    const schema = z.object({
      documentId: z.string(),
      invoiceId: z.string(),
      machineId: z.string().optional(),
      machineName: z.string().optional(),
      material: z.string().optional().default('Mild Steel (Per CAD)'),
      thicknessMm: z.number().optional().default(3.0),
      quantity: z.number().int().positive().optional().default(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const [doc, inv, jobCount, targetMachine] = await Promise.all([
      prisma.document.findUnique({ where: { id: parsed.data.documentId } }),
      prisma.invoice.findUnique({
        where: { id: parsed.data.invoiceId },
        include: { items: true, payments: true },
      }),
      prisma.cypCutJob.count(),
      resolveLaserMachine(parsed.data.machineId, parsed.data.machineName),
    ]);
    if (!doc || !inv) return reply.code(404).send({ error: 'Document or Invoice not found' });

    const resolvedMachineName =
      targetMachine?.name || parsed.data.machineName || 'AORE Fiber Laser #1 (CypCut)';

    const existingActive = await prisma.cypCutJob.findFirst({
      where: {
        documentId: doc.id,
        invoiceId: inv.id,
        machineName: resolvedMachineName,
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
        machineId: targetMachine?.id,
        machineName: resolvedMachineName,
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
      `Queued ${doc.filename} as ${jobCode} on ${resolvedMachineName} (${released ? 'RELEASED ≥50%' : 'PAYMENT_HOLD <50%'})`,
      jobCode,
      released ? 'success' : 'warning',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_JOB_QUEUED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'CypCutJob',
        entityId: job.id,
        afterState: {
          jobCode,
          machineId: job.machineId,
          machineName: job.machineName,
          filename: doc.filename,
          releaseStatus: job.releaseStatus,
          confirmedPct: pct,
        },
        req,
      }
    );
    return reply.code(201).send(job);
  });

  app.patch('/api/cypcut/jobs/:id/machine', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER', 'MACHINE_OPERATOR'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      machineId: z.string().optional(),
      machineName: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.machineId && !parsed.data.machineName)) {
      return reply.code(400).send({ error: 'machineId or machineName is required' });
    }

    const existing = await prisma.cypCutJob.findUnique({ where: { id } });
    if (!existing) return reply.code(404).send({ error: 'Job not found' });
    if (existing.productionStatus === 'Completed') {
      return reply.code(409).send({ error: 'Cannot reassign a completed job.' });
    }

    const targetMachine = await resolveLaserMachine(parsed.data.machineId, parsed.data.machineName);
    if (!targetMachine) {
      return reply.code(404).send({ error: 'Target CNC laser machine not found' });
    }
    if (!targetMachine.isActive) {
      return reply.code(400).send({ error: `${targetMachine.name} is currently inactive.` });
    }

    const updated = await prisma.cypCutJob.update({
      where: { id },
      data: {
        machineId: targetMachine.id,
        machineName: targetMachine.name,
      },
    });

    await writeAudit(
      user.fullName,
      user.role,
      `Reassigned ${updated.jobCode} from ${existing.machineName} → ${targetMachine.name}`,
      updated.jobCode,
      'info',
      {
        category: 'CYPCUT',
        eventCode: 'CYPCUT_MACHINE_ASSIGNED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'CypCutJob',
        entityId: updated.id,
        beforeState: { machineId: existing.machineId, machineName: existing.machineName },
        afterState: { machineId: updated.machineId, machineName: updated.machineName },
        req,
      }
    );
    return updated;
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
