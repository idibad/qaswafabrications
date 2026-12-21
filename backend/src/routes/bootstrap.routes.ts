import type { FastifyInstance } from 'fastify';
import { prisma, requireAuth } from '../lib/core.js';

export async function bootstrapRoutes(app: FastifyInstance) {
  app.get('/api/bootstrap', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;

    const canSeeFinancials = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(user.role);
    const canSeeAudit = ['SUPER_ADMIN', 'ADMIN'].includes(user.role);

    const [
      cmsContent,
      projects,
      inquiries,
      staffRaw,
      documentsRaw,
      basicRates,
      invoices,
      jobs,
      machines,
      auditLogs,
      users,
    ] = await Promise.all([
      prisma.cmsSetting.findUnique({ where: { id: 'main' } }),
      prisma.cmsProject.findMany({ orderBy: { id: 'asc' } }),
      prisma.inquiry.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.staff.findMany({ orderBy: { code: 'asc' } }),
      prisma.document.findMany({ orderBy: { createdAt: 'desc' } }),
      canSeeFinancials
        ? prisma.basicRate.findMany({ where: { deletedAt: null }, orderBy: { material: 'asc' } })
        : Promise.resolve([]),
      canSeeFinancials
        ? prisma.invoice.findMany({
            include: { items: true, payments: { orderBy: { createdAt: 'asc' } } },
            orderBy: { createdAt: 'desc' },
          })
        : user.role === 'DESIGNER'
        ? prisma.invoice
            .findMany({
              select: {
                id: true,
                docType: true,
                invoiceNumber: true,
                clientCompany: true,
                clientName: true,
                issueDate: true,
                dueDate: true,
              },
              orderBy: { createdAt: 'desc' },
            })
            .then((rows) =>
              rows.map((r) => ({
                ...r,
                clientTaxId: '',
                adjustmentAmount: 0,
                taxRatePct: 0,
                items: [],
                payments: [],
              }))
            )
        : Promise.resolve([]),
      prisma.cypCutJob.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.laserMachine.findMany({ orderBy: { code: 'asc' } }),
      canSeeAudit
        ? prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
        : canSeeFinancials
        ? prisma.auditLog.findMany({
            where: { category: { in: ['FINANCE', 'INVOICE', 'RATE_CARD'] } },
            orderBy: { createdAt: 'desc' },
            take: 150,
          })
        : Promise.resolve([]),
      canSeeAudit
        ? prisma.user.findMany({
            select: { id: true, email: true, fullName: true, title: true, role: true, isActive: true },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const staff = staffRaw.map((s) => ({
      ...s,
      monthlySalary: 0,
    }));

    const documents =
      user.role === 'MACHINE_OPERATOR'
        ? []
        : user.role === 'DESIGNER'
        ? documentsRaw.filter((d) => d.category === 'Shop Drawings' || d.category === 'Client POs')
        : documentsRaw;

    return {
      cmsContent,
      projects,
      inquiries: user.role === 'MACHINE_OPERATOR' ? [] : inquiries,
      staff,
      documents,
      basicRates,
      invoices,
      jobs,
      machines,
      auditLogs,
      users,
    };
  });
}
