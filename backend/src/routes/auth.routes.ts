import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma, requireAuth, writeAudit } from '../lib/core.js';

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 20, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Valid email and password required' });

      const attemptedEmail = parsed.data.email.toLowerCase();
      const user = await prisma.user.findUnique({ where: { email: attemptedEmail } });
      if (!user || !user.isActive) {
        await writeAudit(
          user?.fullName || 'Unknown',
          user?.role || 'MACHINE_OPERATOR',
          !user
            ? `Failed login attempt for unknown email (${attemptedEmail})`
            : `Blocked login attempt on disabled account (${attemptedEmail})`,
          attemptedEmail,
          'warning',
          { category: 'AUTH', eventCode: 'LOGIN_FAILED', actorEmail: attemptedEmail, req }
        );
        return reply.code(401).send({ error: 'Invalid credentials or account disabled' });
      }

      const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!ok) {
        await writeAudit(
          user.fullName,
          user.role,
          `Failed login attempt (wrong password) for ${user.email}`,
          user.email,
          'warning',
          {
            category: 'AUTH',
            eventCode: 'LOGIN_FAILED',
            actorId: user.id,
            actorEmail: user.email,
            req,
          }
        );
        return reply.code(401).send({ error: 'Invalid credentials' });
      }

      const token = app.jwt.sign(
        { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
        { expiresIn: '12h' }
      );

      await writeAudit(user.fullName, user.role, `Signed in (${user.email})`, 'AUTH-SESSION', 'info', {
        category: 'AUTH',
        eventCode: 'LOGIN_SUCCESS',
        actorId: user.id,
        actorEmail: user.email,
        req,
      });

      return {
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          title: user.title,
          role: user.role,
        },
      };
    }
  );

  app.get('/api/auth/me', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    return { user };
  });

  app.post('/api/auth/change-password', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message || 'Invalid password' });
    }

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) return reply.code(404).send({ error: 'User not found' });

    const ok = await bcrypt.compare(parsed.data.currentPassword, dbUser.passwordHash);
    if (!ok) return reply.code(400).send({ error: 'Current password is incorrect' });

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await writeAudit(user.fullName, user.role, 'Changed own account password', user.email, 'info', {
      category: 'AUTH',
      eventCode: 'PASSWORD_CHANGED',
      actorId: user.id,
      actorEmail: user.email,
      req,
    });
    return { ok: true };
  });
}
