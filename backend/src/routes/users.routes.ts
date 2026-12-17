import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma, requireAuth, requireRole, writeAudit } from '../lib/core.js';

export async function usersRoutes(app: FastifyInstance) {
  app.get('/api/users', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;
    return prisma.user.findMany({
      select: { id: true, email: true, fullName: true, title: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  });

  app.post('/api/users', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN'], reply) || !user) return;

    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(8),
      fullName: z.string().min(2),
      title: z.string().min(1).default('Staff'),
      role: z.enum(['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid user data' });
    }

    const exists = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (exists) return reply.code(409).send({ error: 'An account with this email already exists' });

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const created = await prisma.user.create({
      data: {
        email: parsed.data.email.toLowerCase(),
        passwordHash,
        fullName: parsed.data.fullName,
        title: parsed.data.title,
        role: parsed.data.role,
      },
      select: { id: true, email: true, fullName: true, title: true, role: true, isActive: true, createdAt: true },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Created user account ${created.email} (${created.role})`,
      created.email,
      'success',
      {
        category: 'USERS',
        eventCode: 'USER_CREATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: created.id,
        afterState: { email: created.email, fullName: created.fullName, role: created.role },
        req,
      }
    );
    return reply.code(201).send(created);
  });

  app.patch('/api/users/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN'], reply) || !user) return;
    const { id } = req.params as { id: string };

    const schema = z.object({
      email: z.string().email().optional(),
      fullName: z.string().min(2).optional(),
      title: z.string().min(1).optional(),
      role: z.enum(['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER', 'MACHINE_OPERATOR']).optional(),
      isActive: z.boolean().optional(),
      password: z.string().min(8).optional().or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid user data' });
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: 'User not found' });

    if (id === user.id && parsed.data.role && parsed.data.role !== 'SUPER_ADMIN') {
      return reply.code(400).send({ error: 'Cannot change your own Super Admin role' });
    }
    if (id === user.id && parsed.data.isActive === false) {
      return reply.code(400).send({ error: 'Cannot disable your own Super Admin account' });
    }

    const nextEmail = parsed.data.email ? parsed.data.email.toLowerCase() : target.email;
    if (nextEmail !== target.email) {
      const dup = await prisma.user.findUnique({ where: { email: nextEmail } });
      if (dup) return reply.code(409).send({ error: 'An account with this email already exists' });
    }

    const data: {
      email: string;
      fullName: string;
      title: string;
      role: UserRole;
      isActive: boolean;
      passwordHash?: string;
    } = {
      email: nextEmail,
      fullName: parsed.data.fullName ?? target.fullName,
      title: parsed.data.title ?? target.title,
      role: (parsed.data.role as UserRole | undefined) ?? target.role,
      isActive: parsed.data.isActive ?? target.isActive,
    };
    if (parsed.data.password && parsed.data.password.length >= 8) {
      data.passwordHash = await bcrypt.hash(parsed.data.password, 10);
    }

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, email: true, fullName: true, title: true, role: true, isActive: true },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Updated user account ${updated.email} (${updated.role})`,
      updated.email,
      'info',
      {
        category: 'USERS',
        eventCode: 'USER_UPDATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: updated.id,
        beforeState: { email: target.email, fullName: target.fullName, role: target.role, isActive: target.isActive },
        afterState: { email: updated.email, fullName: updated.fullName, role: updated.role, isActive: updated.isActive },
        req,
      }
    );
    return updated;
  });

  app.delete('/api/users/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN'], reply) || !user) return;
    const { id } = req.params as { id: string };
    if (id === user.id) return reply.code(400).send({ error: 'Cannot delete your own Super Admin account' });

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: 'User not found' });

    await prisma.user.delete({ where: { id } });
    await writeAudit(
      user.fullName,
      user.role,
      `Deleted user account ${target.email} (${target.role})`,
      target.email,
      'warning',
      {
        category: 'USERS',
        eventCode: 'USER_DELETED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: target.id,
        beforeState: { email: target.email, fullName: target.fullName, role: target.role },
        req,
      }
    );
    return { ok: true, id };
  });

  app.patch('/api/users/:id/toggle', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN'], reply) || !user) return;
    const { id } = req.params as { id: string };
    if (id === user.id) return reply.code(400).send({ error: 'Cannot disable your own Super Admin account' });

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const updated = await prisma.user.update({
      where: { id },
      data: { isActive: !target.isActive },
      select: { id: true, email: true, fullName: true, title: true, role: true, isActive: true },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `${updated.isActive ? 'Activated' : 'Disabled'} user account ${updated.email}`,
      updated.email,
      'warning',
      {
        category: 'USERS',
        eventCode: 'USER_TOGGLED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: updated.id,
        beforeState: { isActive: target.isActive },
        afterState: { isActive: updated.isActive },
        req,
      }
    );
    return updated;
  });
}
