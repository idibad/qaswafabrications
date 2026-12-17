import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, requireAuth, requireRole, writeAudit } from '../lib/core.js';

export async function staffRoutes(app: FastifyInstance) {
  app.post('/api/staff', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const schema = z.object({
      name: z.string().min(1),
      designation: z.string().default('Operator'),
      department: z.string().default('Bending Bay'),
      shift: z.string().default('Day Shift'),
      phone: z.string().default(''),
      skills: z.array(z.string()).default([]),
      monthlySalary: z.number().nonnegative().optional().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const existingStaff = await prisma.staff.findMany({ select: { code: true } });
    const maxNum = existingStaff.reduce((max, s) => {
      const n = parseInt(s.code.replace(/\D+/g, ''), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    const code = `QF-${String(maxNum + 1).padStart(3, '0')}`;
    const member = await prisma.staff.create({
      data: { ...parsed.data, code, status: 'Active', attendanceToday: 'Present' },
    });
    await writeAudit(user.fullName, user.role, `Registered employee ${member.name}`, code, 'info', {
      category: 'STAFF',
      eventCode: 'STAFF_CREATED',
      actorId: user.id,
      actorEmail: user.email,
      entityType: 'Staff',
      entityId: member.id,
      afterState: { code, name: member.name, department: member.department, shift: member.shift },
      req,
    });
    return reply.code(201).send(member);
  });

  app.patch('/api/staff/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      name: z.string().min(1),
      designation: z.string().min(1),
      department: z.string().min(1),
      shift: z.string().min(1),
      phone: z.string().default(''),
      skills: z.array(z.string()).default([]),
      status: z.enum(['Active', 'On Leave']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const target = await prisma.staff.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: 'Employee not found' });

    const updated = await prisma.staff.update({ where: { id }, data: parsed.data });
    await writeAudit(
      user.fullName,
      user.role,
      `Updated employee ${updated.name}`,
      updated.code,
      'info',
      {
        category: 'STAFF',
        eventCode: 'STAFF_UPDATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Staff',
        entityId: updated.id,
        beforeState: { name: target.name, department: target.department, shift: target.shift, status: target.status },
        afterState: { name: updated.name, department: updated.department, shift: updated.shift, status: updated.status },
        req,
      }
    );
    return updated;
  });

  app.delete('/api/staff/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const target = await prisma.staff.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: 'Employee not found' });

    await prisma.staff.delete({ where: { id } });
    await writeAudit(
      user.fullName,
      user.role,
      `Deleted employee ${target.name}`,
      target.code,
      'warning',
      {
        category: 'STAFF',
        eventCode: 'STAFF_DELETED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Staff',
        entityId: target.id,
        beforeState: { code: target.code, name: target.name, department: target.department },
        req,
      }
    );
    return { ok: true, id };
  });
}
