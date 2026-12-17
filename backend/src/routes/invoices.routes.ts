import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  computeConfirmedPct,
  computeInvoiceTotal,
  evaluateCypCutGateForInvoice,
  nowStamp,
  prisma,
  requireAuth,
  requireRole,
  summarizeInvoiceForAudit,
  writeAudit,
} from '../lib/core.js';

export async function invoicesRoutes(app: FastifyInstance) {
  app.post('/api/invoices', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const schema = z.object({
      docType: z.enum(['Quotation', 'Invoice']).default('Quotation'),
      clientCompany: z.string().min(1),
      clientName: z.string().optional().default('Procurement Desk'),
      clientTaxId: z.string().optional().default(''),
      adjustmentAmount: z.number().optional().default(0),
      adjustmentNote: z.string().optional(),
      taxRatePct: z.number().min(0).max(100).optional().default(0),
      provisionalNumber: z.string().optional(),
      items: z
        .array(
          z.object({
            description: z.string().min(1),
            material: z.string().min(1),
            gauge: z.string().min(1),
            process: z.enum(['CNC Cutting', 'CNC Bending']),
            qty: z.number().positive(),
            unit: z.string().default('rft'),
            unitPrice: z.number().positive(),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const existingInvs = await prisma.invoice.findMany({ select: { invoiceNumber: true } });
    const maxNum = existingInvs.reduce((max, i) => {
      const parts = i.invoiceNumber.split('-');
      const n = parseInt(parts[parts.length - 1] || '0', 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 148);
    const prefix = parsed.data.docType === 'Quotation' ? 'QT' : 'QF';
    const invoiceNumber = `${prefix}-${new Date().getFullYear()}-${String(maxNum + 1).padStart(4, '0')}`;

    const created = await prisma.invoice.create({
      data: {
        docType: parsed.data.docType,
        invoiceNumber,
        provisionalNumber: parsed.data.provisionalNumber,
        clientCompany: parsed.data.clientCompany,
        clientName: parsed.data.clientName,
        clientTaxId: parsed.data.clientTaxId,
        issueDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        adjustmentAmount: parsed.data.adjustmentAmount,
        adjustmentNote: parsed.data.adjustmentNote,
        taxRatePct: parsed.data.taxRatePct,
        items: { create: parsed.data.items },
      },
      include: { items: true, payments: true },
    });

    const createdTotal = computeInvoiceTotal(created);
    await writeAudit(
      user.fullName,
      user.role,
      `Created ${created.docType} ${created.invoiceNumber} for ${created.clientCompany} — Total PKR ${createdTotal.toLocaleString()}${created.adjustmentAmount ? ` (Adj ${created.adjustmentAmount > 0 ? '+' : ''}${created.adjustmentAmount.toLocaleString()})` : ''}${created.taxRatePct > 0 ? ` · GST ${created.taxRatePct}%` : ' · No GST'}`,
      created.invoiceNumber,
      'info',
      {
        category: 'INVOICE',
        eventCode: created.docType === 'Quotation' ? 'QUOTATION_CREATED' : 'INVOICE_CREATED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Invoice',
        entityId: created.id,
        amountPkr: createdTotal,
        afterState: summarizeInvoiceForAudit(created),
        req,
      }
    );
    return reply.code(201).send(created);
  });

  app.patch('/api/invoices/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      clientCompany: z.string().min(1),
      clientName: z.string().optional().default('Procurement Desk'),
      clientTaxId: z.string().optional().default(''),
      adjustmentAmount: z.number().optional().default(0),
      adjustmentNote: z.string().optional(),
      taxRatePct: z.number().min(0).max(100).optional().default(0),
      items: z
        .array(
          z.object({
            description: z.string().min(1),
            material: z.string().min(1),
            gauge: z.string().min(1),
            process: z.enum(['CNC Cutting', 'CNC Bending']),
            qty: z.number().positive(),
            unit: z.string().default('rft'),
            unitPrice: z.number().positive(),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const existing = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!existing) return reply.code(404).send({ error: 'Document not found' });

    const beforeSummary = summarizeInvoiceForAudit(existing);
    const oldTotal = computeInvoiceTotal(existing);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      return tx.invoice.update({
        where: { id },
        data: {
          clientCompany: parsed.data.clientCompany,
          clientName: parsed.data.clientName,
          clientTaxId: parsed.data.clientTaxId,
          adjustmentAmount: parsed.data.adjustmentAmount,
          adjustmentNote: parsed.data.adjustmentNote ?? null,
          taxRatePct: parsed.data.taxRatePct,
          version: { increment: 1 },
          items: { create: parsed.data.items },
        },
        include: { items: true, payments: true },
      });
    });

    if (updated.docType === 'Invoice') {
      await evaluateCypCutGateForInvoice(updated.id, user, req);
    }
    const newTotal = computeInvoiceTotal(updated);
    const delta = newTotal - oldTotal;
    await writeAudit(
      user.fullName,
      user.role,
      `Edited ${updated.docType} ${updated.invoiceNumber} (${updated.clientCompany}): PKR ${oldTotal.toLocaleString()} → PKR ${newTotal.toLocaleString()} (${delta >= 0 ? '+' : '−'}PKR ${Math.abs(delta).toLocaleString()})`,
      updated.invoiceNumber,
      delta !== 0 ? 'warning' : 'info',
      {
        category: 'INVOICE',
        eventCode: updated.docType === 'Quotation' ? 'QUOTATION_EDITED' : 'INVOICE_EDITED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Invoice',
        entityId: updated.id,
        amountPkr: newTotal,
        beforeState: beforeSummary,
        afterState: { ...summarizeInvoiceForAudit(updated), deltaPkr: delta },
        req,
      }
    );
    return updated;
  });

  app.delete('/api/invoices/:id', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const target = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true, cypCutJobs: true },
    });
    if (!target) return reply.code(404).send({ error: 'Document not found' });

    const hasConfirmed = target.payments.some((p) => p.confirmationStatus === 'CONFIRMED');
    if (hasConfirmed) {
      return reply
        .code(400)
        .send({ error: 'Cannot delete an invoice with confirmed payments. Reverse payments first.' });
    }
    if (target.cypCutJobs.length > 0) {
      return reply
        .code(400)
        .send({ error: 'Cannot delete an invoice linked to active CypCut machine jobs.' });
    }

    const deletedSummary = summarizeInvoiceForAudit(target);
    const deletedTotal = computeInvoiceTotal(target);
    await prisma.invoice.delete({ where: { id } });
    await writeAudit(
      user.fullName,
      user.role,
      `Deleted ${target.docType} ${target.invoiceNumber} (${target.clientCompany}) — PKR ${deletedTotal.toLocaleString()}`,
      target.invoiceNumber,
      'critical',
      {
        category: 'INVOICE',
        eventCode: target.docType === 'Quotation' ? 'QUOTATION_DELETED' : 'INVOICE_DELETED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Invoice',
        entityId: target.id,
        amountPkr: deletedTotal,
        beforeState: deletedSummary,
        req,
      }
    );
    return { ok: true, id };
  });

  app.post('/api/invoices/:id/convert', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const target = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!target) return reply.code(404).send({ error: 'Quotation not found' });

    const officialNum = target.invoiceNumber.replace(/^QT-/, 'QF-');
    const updated = await prisma.invoice.update({
      where: { id },
      data: { docType: 'Invoice', invoiceNumber: officialNum, version: { increment: 1 } },
      include: { items: true, payments: true },
    });
    const totalPkr = computeInvoiceTotal(updated);
    await writeAudit(
      user.fullName,
      user.role,
      `Converted Quotation ${target.invoiceNumber} → Invoice ${officialNum} (PKR ${totalPkr.toLocaleString()})`,
      officialNum,
      'success',
      {
        category: 'INVOICE',
        eventCode: 'QUOTATION_CONVERTED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Invoice',
        entityId: updated.id,
        amountPkr: totalPkr,
        beforeState: { docType: target.docType, invoiceNumber: target.invoiceNumber },
        afterState: { docType: updated.docType, invoiceNumber: updated.invoiceNumber, totalPkr },
        req,
      }
    );
    return updated;
  });

  app.post('/api/invoices/:id/payments', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const schema = z.object({
      amount: z.number().positive(),
      method: z.string().min(1),
      reference: z.string().optional().default(''),
      date: z.string().optional(),
      idempotencyKey: z.string().optional(),
      confirmImmediately: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const invBefore = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!invBefore) return reply.code(404).send({ error: 'Invoice not found' });

    const beforePct = computeConfirmedPct(invBefore);
    const totalPkr = computeInvoiceTotal(invBefore);
    const beforePaid = invBefore.payments
      .filter((p) => p.confirmationStatus === 'CONFIRMED')
      .reduce((s, p) => s + p.amount, 0);

    const canDirectConfirm =
      parsed.data.confirmImmediately && (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN');

    const payment = await prisma.payment.create({
      data: {
        invoiceId: id,
        amount: parsed.data.amount,
        method: parsed.data.method,
        reference: parsed.data.reference || `REF-${Math.floor(100000 + Math.random() * 900000)}`,
        date: parsed.data.date || new Date().toISOString().slice(0, 10),
        recordedBy: user.fullName,
        confirmationStatus: canDirectConfirm ? 'CONFIRMED' : 'PENDING',
        confirmedBy: canDirectConfirm ? user.fullName : undefined,
        confirmedAt: canDirectConfirm ? nowStamp() : undefined,
        idempotencyKey: parsed.data.idempotencyKey,
      },
    });

    let unlockedJobs: string[] = [];
    if (canDirectConfirm) {
      unlockedJobs = await evaluateCypCutGateForInvoice(id, user, req);
    }

    const afterPaid = canDirectConfirm ? beforePaid + payment.amount : beforePaid;
    const afterPct = totalPkr > 0 ? Math.min(100, Math.round((afterPaid / totalPkr) * 100)) : 0;

    await writeAudit(
      user.fullName,
      user.role,
      canDirectConfirm
        ? `Admin recorded & confirmed payment PKR ${payment.amount.toLocaleString()} (${payment.method} · ${payment.reference}) on ${invBefore.invoiceNumber} — ${beforePct}% → ${afterPct}%`
        : `Recorded pending payment PKR ${payment.amount.toLocaleString()} (${payment.method} · ${payment.reference}) on ${invBefore.invoiceNumber} — Awaiting Admin Confirmation`,
      invBefore.invoiceNumber,
      canDirectConfirm ? 'success' : 'info',
      {
        category: 'FINANCE',
        eventCode: canDirectConfirm ? 'PAYMENT_RECORDED_AND_CONFIRMED' : 'PAYMENT_RECORDED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Payment',
        entityId: payment.id,
        amountPkr: payment.amount,
        beforeState: {
          invoiceNumber: invBefore.invoiceNumber,
          clientCompany: invBefore.clientCompany,
          invoiceTotalPkr: totalPkr,
          confirmedPaidPkr: beforePaid,
          confirmedPct: beforePct,
        },
        afterState: {
          paymentId: payment.id,
          amountPkr: payment.amount,
          method: payment.method,
          reference: payment.reference,
          date: payment.date,
          confirmationStatus: payment.confirmationStatus,
          confirmedPaidPkr: afterPaid,
          confirmedPct: afterPct,
          balancePkr: Math.max(0, totalPkr - afterPaid),
          unlockedJobs,
        },
        req,
      }
    );
    return reply.code(201).send({ payment, unlockedJobs });
  });

  app.post('/api/payments/:id/confirm', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const existingPay = await prisma.payment.findUnique({
      where: { id },
      include: { invoice: { include: { items: true, payments: true } } },
    });
    if (!existingPay) return reply.code(404).send({ error: 'Payment not found' });

    const invTotal = computeInvoiceTotal(existingPay.invoice);
    const beforePaid = existingPay.invoice.payments
      .filter((p) => p.confirmationStatus === 'CONFIRMED')
      .reduce((s, p) => s + p.amount, 0);
    const beforePct = computeConfirmedPct(existingPay.invoice);

    const pay = await prisma.payment.update({
      where: { id },
      data: {
        confirmationStatus: 'CONFIRMED',
        confirmedBy: user.fullName,
        confirmedAt: nowStamp(),
      },
      include: { invoice: true },
    });

    const unlockedJobs = await evaluateCypCutGateForInvoice(pay.invoiceId, user, req);
    const afterPaid =
      existingPay.confirmationStatus === 'CONFIRMED' ? beforePaid : beforePaid + pay.amount;
    const afterPct = invTotal > 0 ? Math.min(100, Math.round((afterPaid / invTotal) * 100)) : 0;

    await writeAudit(
      user.fullName,
      user.role,
      `Admin confirmed bill payment PKR ${pay.amount.toLocaleString()} (${pay.method} · ${pay.reference}) on ${pay.invoice.invoiceNumber} — ${beforePct}% → ${afterPct}%`,
      pay.invoice.invoiceNumber,
      'success',
      {
        category: 'FINANCE',
        eventCode: 'PAYMENT_CONFIRMED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Payment',
        entityId: pay.id,
        amountPkr: pay.amount,
        beforeState: {
          confirmationStatus: existingPay.confirmationStatus,
          confirmedPaidPkr: beforePaid,
          confirmedPct: beforePct,
        },
        afterState: {
          confirmationStatus: 'CONFIRMED',
          method: pay.method,
          reference: pay.reference,
          recordedBy: pay.recordedBy,
          confirmedBy: user.fullName,
          confirmedPaidPkr: afterPaid,
          confirmedPct: afterPct,
          balancePkr: Math.max(0, invTotal - afterPaid),
          unlockedJobs,
        },
        req,
      }
    );
    return { payment: pay, unlockedJobs };
  });

  app.post('/api/payments/:id/reverse', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN'], reply) || !user) return;

    const { id } = req.params as { id: string };
    const existingPay = await prisma.payment.findUnique({
      where: { id },
      include: { invoice: { include: { items: true, payments: true } } },
    });
    if (!existingPay) return reply.code(404).send({ error: 'Payment not found' });

    const invTotal = computeInvoiceTotal(existingPay.invoice);
    const beforePaid = existingPay.invoice.payments
      .filter((p) => p.confirmationStatus === 'CONFIRMED')
      .reduce((s, p) => s + p.amount, 0);
    const beforePct = computeConfirmedPct(existingPay.invoice);

    const pay = await prisma.payment.update({
      where: { id },
      data: { confirmationStatus: 'REVERSED' },
      include: { invoice: true },
    });

    const affectedJobs = await evaluateCypCutGateForInvoice(pay.invoiceId, user, req);
    const afterPaid =
      existingPay.confirmationStatus === 'CONFIRMED'
        ? Math.max(0, beforePaid - pay.amount)
        : beforePaid;
    const afterPct = invTotal > 0 ? Math.min(100, Math.round((afterPaid / invTotal) * 100)) : 0;

    await writeAudit(
      user.fullName,
      user.role,
      `Reversed bill payment PKR ${pay.amount.toLocaleString()} (${pay.method} · ${pay.reference}) on ${pay.invoice.invoiceNumber} — ${beforePct}% → ${afterPct}%`,
      pay.invoice.invoiceNumber,
      'critical',
      {
        category: 'FINANCE',
        eventCode: 'PAYMENT_REVERSED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Payment',
        entityId: pay.id,
        amountPkr: pay.amount,
        beforeState: {
          confirmationStatus: existingPay.confirmationStatus,
          confirmedPaidPkr: beforePaid,
          confirmedPct: beforePct,
        },
        afterState: {
          confirmationStatus: 'REVERSED',
          method: pay.method,
          reference: pay.reference,
          confirmedPaidPkr: afterPaid,
          confirmedPct: afterPct,
          balancePkr: Math.max(0, invTotal - afterPaid),
          affectedJobs,
        },
        req,
      }
    );
    return { payment: pay, affectedJobs };
  });
}
