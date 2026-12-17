import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, requireAuth, writeAudit } from '../lib/core.js';

export async function syncRoutes(app: FastifyInstance) {
  app.post('/api/sync/push', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;

    const schema = z.object({
      mutations: z.array(
        z.object({
          id: z.string(),
          entity: z.string(),
          action: z.string(),
          payload: z.record(z.unknown()),
        })
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    let applied = 0;
    const idMappings: Record<string, string> = {};

    for (const m of parsed.data.mutations) {
      try {
        if (m.entity === 'Staff' && ['SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
          const existingStaff = await prisma.staff.findMany({ select: { code: true } });
          const maxNum = existingStaff.reduce((max, s) => {
            const n = parseInt(s.code.replace(/\D+/g, ''), 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 0);
          const code = `QF-${String(maxNum + 1).padStart(3, '0')}`;
          await prisma.staff.create({
            data: {
              code,
              name: String(m.payload.name || 'Staff'),
              designation: String(m.payload.designation || 'Operator'),
              department: String(m.payload.department || 'Bending Bay'),
              shift: String(m.payload.shift || 'Day Shift'),
              phone: String(m.payload.phone || ''),
              skills: Array.isArray(m.payload.skills) ? m.payload.skills.map(String) : [],
              monthlySalary: 0,
              status: 'Active',
              attendanceToday: 'Present',
            },
          });
          applied++;
        } else if (m.entity === 'BasicRate' && ['SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
          if (m.action === 'CREATE') {
            await prisma.basicRate.create({
              data: {
                material: String(m.payload.material),
                gauge: String(m.payload.gauge),
                machineWork: String(m.payload.machineWork),
                ratePerFoot: Number(m.payload.ratePerFoot),
                updatedAt: new Date().toISOString().slice(0, 10),
              },
            });
            applied++;
          } else if (m.action === 'UPDATE' && m.payload.rateId) {
            await prisma.basicRate.update({
              where: { id: String(m.payload.rateId) },
              data: {
                ratePerFoot: Number(m.payload.ratePerFoot),
                updatedAt: new Date().toISOString().slice(0, 10),
              },
            });
            applied++;
          }
        } else if (
          (m.entity === 'Invoice' || m.entity === 'Quotation') &&
          ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(user.role)
        ) {
          const existingInvs = await prisma.invoice.findMany({ select: { invoiceNumber: true } });
          const maxNum = existingInvs.reduce((max, i) => {
            const parts = i.invoiceNumber.split('-');
            const n = parseInt(parts[parts.length - 1] || '0', 10);
            return Number.isFinite(n) && n > max ? n : max;
          }, 148);
          const docType = m.payload.docType === 'Quotation' ? 'Quotation' : 'Invoice';
          const prefix = docType === 'Quotation' ? 'QT' : 'QF';
          const officialNum = `${prefix}-${new Date().getFullYear()}-${String(maxNum + 1).padStart(4, '0')}`;
          const rawItems = Array.isArray(m.payload.items)
            ? (m.payload.items as Record<string, unknown>[])
            : [];
          if (rawItems.length > 0) {
            const created = await prisma.invoice.create({
              data: {
                docType,
                invoiceNumber: officialNum,
                provisionalNumber: m.payload.provisionalNumber
                  ? String(m.payload.provisionalNumber)
                  : undefined,
                clientCompany: String(m.payload.clientCompany || 'Offline Client'),
                clientName: String(m.payload.clientName || 'Procurement Desk'),
                clientTaxId: String(m.payload.clientTaxId || ''),
                issueDate: new Date().toISOString().slice(0, 10),
                dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                adjustmentAmount: Number(m.payload.adjustmentAmount || 0),
                adjustmentNote: m.payload.adjustmentNote ? String(m.payload.adjustmentNote) : undefined,
                taxRatePct: Number(m.payload.taxRatePct || 0),
                items: {
                  create: rawItems.map((it) => ({
                    description: String(it.description || 'Fabrication'),
                    material: String(it.material || 'Mild Steel (MS)'),
                    gauge: String(it.gauge || '10G (3.0 mm)'),
                    process: String(it.process || 'CNC Cutting'),
                    qty: Number(it.qty || 1),
                    unit: String(it.unit || 'rft'),
                    unitPrice: Number(it.unitPrice || 1),
                  })),
                },
              },
            });
            if (m.payload.provisionalNumber) {
              idMappings[String(m.payload.provisionalNumber)] = created.invoiceNumber;
            }
            applied++;
          }
        } else if (m.entity === 'Payment' && ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'].includes(user.role)) {
          const invoiceId = String(m.payload.invoiceId || '');
          if (invoiceId) {
            await prisma.payment.create({
              data: {
                invoiceId,
                amount: Number(m.payload.amount),
                method: String(m.payload.method || 'Cash'),
                reference: String(m.payload.reference || `OFF-${Date.now()}`),
                date: String(m.payload.date || new Date().toISOString().slice(0, 10)),
                recordedBy: user.fullName,
                confirmationStatus: 'PENDING',
                idempotencyKey: m.id,
              },
            });
            applied++;
          }
        }
      } catch {
        // Skip duplicate/invalid offline mutations cleanly
      }
    }

    await writeAudit(
      user.fullName,
      user.role,
      `Synced ${parsed.data.mutations.length} offline mutations (${applied} applied)`,
      'SYNC-ENGINE',
      'success',
      { category: 'SYNC', eventCode: 'OFFLINE_SYNC_PUSH', actorId: user.id, actorEmail: user.email, req }
    );
    return { ok: true, applied, idMappings };
  });
}
