import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, requireAuth, requireRole, writeAudit } from '../lib/core.js';

export async function cmsRoutes(app: FastifyInstance) {
  app.patch('/api/cms/content', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER'], reply) || !user) return;

    const schema = z.object({
      heroTitle: z.string().min(1),
      heroSubtitle: z.string().min(1),
      laserSpec: z.string().min(1),
      brakeSpec: z.string().min(1),
      phone: z.string().min(1),
      email: z.string().email(),
      address: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const updated = await prisma.cmsSetting.upsert({
      where: { id: 'main' },
      update: parsed.data,
      create: { id: 'main', ...parsed.data },
    });
    await writeAudit(
      user.fullName,
      user.role,
      'Published Corporate Website CMS updates',
      'WEBSITE-CMS',
      'success',
      { category: 'CMS', eventCode: 'CMS_UPDATED', actorId: user.id, actorEmail: user.email, req }
    );
    return updated;
  });

  app.patch('/api/cms/projects/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'DESIGNER'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const proj = await prisma.cmsProject.findUnique({ where: { id } });
    if (!proj) return reply.code(404).send({ error: 'Project not found' });
    return prisma.cmsProject.update({ where: { id }, data: { published: !proj.published } });
  });

  app.post('/api/cms/inquiries/:id/convert', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const inq = await prisma.inquiry.findUnique({ where: { id } });
    if (!inq) return reply.code(404).send({ error: 'Inquiry not found' });

    await prisma.inquiry.update({ where: { id }, data: { status: 'Converted' } });
    const defaultRate =
      (await prisma.basicRate.findFirst({
        where: {
          deletedAt: null,
          machineWork: inq.service.includes('Bending') ? 'CNC Bending' : 'CNC Cutting',
        },
      })) || (await prisma.basicRate.findFirst({ where: { deletedAt: null } }));

    const existingInvs = await prisma.invoice.findMany({ select: { invoiceNumber: true } });
    const maxNum = existingInvs.reduce((max, i) => {
      const parts = i.invoiceNumber.split('-');
      const n = parseInt(parts[parts.length - 1] || '0', 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 148);
    const invoiceNumber = `QT-${new Date().getFullYear()}-${String(maxNum + 1).padStart(4, '0')}`;

    const quotation = await prisma.invoice.create({
      data: {
        docType: 'Quotation',
        invoiceNumber,
        clientCompany: inq.company,
        clientName: inq.name,
        clientTaxId: 'NTN-PENDING',
        issueDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        taxRatePct: 0,
        items: {
          create: [
            {
              description: `${inq.service} (${inq.quantity})`,
              material: defaultRate?.material || 'Mild Steel (MS)',
              gauge: defaultRate?.gauge || '10G (3.0 mm)',
              process: defaultRate?.machineWork || 'CNC Cutting',
              qty: 200,
              unit: 'rft',
              unitPrice: defaultRate?.ratePerFoot || 350,
            },
          ],
        },
      },
      include: { items: true, payments: true },
    });
    await writeAudit(
      user.fullName,
      user.role,
      `Converted Inquiry ${inq.id} → Quotation ${invoiceNumber}`,
      invoiceNumber,
      'success',
      { category: 'INVOICE', eventCode: 'INQUIRY_CONVERTED', actorId: user.id, actorEmail: user.email, req }
    );
    return quotation;
  });
}
