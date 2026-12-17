import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, requireAuth, requireRole, writeAudit } from '../lib/core.js';

export async function ratesRoutes(app: FastifyInstance) {
  app.post('/api/rates', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const schema = z.object({
      material: z.string().min(1),
      gauge: z.string().min(1),
      machineWork: z.enum(['CNC Cutting', 'CNC Bending']),
      ratePerFoot: z.number().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const rate = await prisma.basicRate.create({
      data: { ...parsed.data, updatedAt: new Date().toISOString().slice(0, 10) },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Added basic rate: ${rate.material} ${rate.gauge} ${rate.machineWork} @ PKR ${rate.ratePerFoot}/rft`,
      'RATE-CARD',
      'info',
      {
        category: 'RATE_CARD',
        eventCode: 'RATE_ADDED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'BasicRate',
        entityId: rate.id,
        amountPkr: rate.ratePerFoot,
        afterState: {
          material: rate.material,
          gauge: rate.gauge,
          machineWork: rate.machineWork,
          ratePerFoot: rate.ratePerFoot,
        },
        req,
      }
    );
    return reply.code(201).send(rate);
  });

  app.patch('/api/rates/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({ ratePerFoot: z.number().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const prevRate = await prisma.basicRate.findUnique({ where: { id } });
    if (!prevRate) return reply.code(404).send({ error: 'Rate not found' });

    const updated = await prisma.basicRate.update({
      where: { id },
      data: {
        ratePerFoot: parsed.data.ratePerFoot,
        updatedAt: new Date().toISOString().slice(0, 10),
        version: { increment: 1 },
      },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Updated basic rate ${updated.material} ${updated.gauge} (${updated.machineWork}): PKR ${prevRate.ratePerFoot} → PKR ${updated.ratePerFoot}/rft`,
      'RATE-CARD',
      'warning',
      {
        category: 'RATE_CARD',
        eventCode: 'RATE_UPDATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'BasicRate',
        entityId: updated.id,
        amountPkr: updated.ratePerFoot,
        beforeState: {
          material: prevRate.material,
          gauge: prevRate.gauge,
          machineWork: prevRate.machineWork,
          ratePerFoot: prevRate.ratePerFoot,
        },
        afterState: {
          material: updated.material,
          gauge: updated.gauge,
          machineWork: updated.machineWork,
          ratePerFoot: updated.ratePerFoot,
          deltaPkr: updated.ratePerFoot - prevRate.ratePerFoot,
        },
        req,
      }
    );
    return updated;
  });

  app.delete('/api/rates/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const deleted = await prisma.basicRate.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Removed basic rate: ${deleted.material} ${deleted.gauge} (${deleted.machineWork} @ PKR ${deleted.ratePerFoot}/rft)`,
      'RATE-CARD',
      'warning',
      {
        category: 'RATE_CARD',
        eventCode: 'RATE_DELETED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'BasicRate',
        entityId: deleted.id,
        amountPkr: deleted.ratePerFoot,
        beforeState: {
          material: deleted.material,
          gauge: deleted.gauge,
          machineWork: deleted.machineWork,
          ratePerFoot: deleted.ratePerFoot,
        },
        req,
      }
    );
    return { ok: true };
  });
}
