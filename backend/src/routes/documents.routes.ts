import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  ALLOWED_EXTS,
  STORAGE_DIR,
  computeConfirmedPct,
  nowStamp,
  prisma,
  requireAuth,
  requireRole,
  writeAudit,
} from '../lib/core.js';

export async function documentsRoutes(app: FastifyInstance) {
  app.post('/api/documents', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!requireRole(user, ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT', 'DESIGNER'], reply) || !user) return;

    let title = '';
    let filename = '';
    let extension = 'dxf';
    let category = 'Shop Drawings';
    let linkedInvoiceId: string | undefined;
    let machineId: string | undefined;
    let machineName: string | undefined;
    let pinnedOffline = false;
    let material = 'Mild Steel (Per CAD)';
    let thicknessMm = 3.0;
    let quantity = 1;
    let storagePath: string | undefined;
    let checksum = '';
    let sizeKb = 1;

    if (req.isMultipart()) {
      for await (const part of req.parts()) {
        if (part.type === 'file' && part.filename) {
          const ext = path.extname(part.filename).replace('.', '').toLowerCase() || 'dxf';
          if (!ALLOWED_EXTS.has(ext)) {
            return reply.code(400).send({ error: `Unsupported file extension .${ext}` });
          }
          const safeName = `${Date.now()}_${path.basename(part.filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const destPath = path.join(STORAGE_DIR, safeName);
          const buf = await part.toBuffer();
          fs.writeFileSync(destPath, buf);
          filename = part.filename;
          extension = ext;
          storagePath = destPath;
          checksum = `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`;
          sizeKb = Math.max(1, Math.ceil(buf.length / 1024));
        } else if (part.type === 'field') {
          const val = String(part.value);
          if (part.fieldname === 'title') title = val;
          if (part.fieldname === 'category') category = val;
          if (part.fieldname === 'extension' && !filename) extension = val;
          if (part.fieldname === 'linkedInvoiceId' && val) linkedInvoiceId = val;
          if (part.fieldname === 'machineId' && val) machineId = val;
          if (part.fieldname === 'machineName' && val) machineName = val;
          if (part.fieldname === 'pinnedOffline') pinnedOffline = val === 'true';
          if (part.fieldname === 'material' && val) material = val;
          if (part.fieldname === 'thicknessMm' && Number(val) > 0) thicknessMm = Number(val);
          if (part.fieldname === 'quantity' && Number(val) > 0) quantity = Math.round(Number(val));
        }
      }
    } else {
      const body = (req.body as Record<string, unknown>) || {};
      title = String(body.title || '');
      extension = String(body.extension || 'dxf');
      filename = String(body.filename || `${title.replace(/\s+/g, '_')}.${extension}`);
      category = String(body.category || 'Shop Drawings');
      linkedInvoiceId = body.linkedInvoiceId ? String(body.linkedInvoiceId) : undefined;
      machineId = body.machineId ? String(body.machineId) : undefined;
      machineName = body.machineName ? String(body.machineName) : undefined;
      pinnedOffline = Boolean(body.pinnedOffline);
      if (body.material) material = String(body.material);
      if (Number(body.thicknessMm) > 0) thicknessMm = Number(body.thicknessMm);
      if (Number(body.quantity) > 0) quantity = Math.round(Number(body.quantity));
    }

    if (!title) return reply.code(400).send({ error: 'Title is required' });

    if (!storagePath) {
      const finalName = filename || `${title.replace(/\s+/g, '_')}.${extension}`;
      const safeName = `${Date.now()}_${finalName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const destPath = path.join(STORAGE_DIR, safeName);
      const placeholder = `Qaswa Fabrications Vault Record — ${title}\nUploaded by ${user.fullName} at ${nowStamp()}\n`;
      fs.writeFileSync(destPath, placeholder, 'utf-8');
      storagePath = destPath;
      filename = finalName;
      checksum = `sha256:${crypto.createHash('sha256').update(placeholder).digest('hex')}`;
      sizeKb = Math.max(1, Math.ceil(Buffer.byteLength(placeholder) / 1024));
    }

    const linkedInv = linkedInvoiceId
      ? await prisma.invoice.findUnique({
          where: { id: linkedInvoiceId },
          include: { items: true, payments: true },
        })
      : null;

    const doc = await prisma.document.create({
      data: {
        title,
        filename,
        extension,
        category,
        status: 'Approved',
        storagePath,
        linkedClient: linkedInv?.clientCompany,
        linkedInvoiceId: linkedInv?.id,
        sizeKb,
        checksum,
        uploadedBy: user.fullName,
        uploadedAt: nowStamp(),
        pinnedOffline,
      },
    });

    await writeAudit(
      user.fullName,
      user.role,
      `Uploaded ${doc.filename} (${doc.sizeKb} KB)`,
      doc.filename,
      'info',
      {
        category: 'DOCUMENTS',
        eventCode: 'DOC_UPLOADED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Document',
        entityId: doc.id,
        afterState: { filename: doc.filename, category: doc.category, sizeKb: doc.sizeKb },
        req,
      }
    );

    // Auto-queue CAD Shop Drawings for CypCut (enforcing the 50% Admin-Confirmed Payment Gate)
    let autoQueuedJob = null;
    const isCad = ['dxf', 'lxds', 'nc'].includes(doc.extension.toLowerCase());
    if (isCad && doc.category === 'Shop Drawings' && linkedInv) {
      const pct = computeConfirmedPct(linkedInv);
      const released = pct >= 50;
      const [jobCount, targetMachine] = await Promise.all([
        prisma.cypCutJob.count(),
        machineId
          ? prisma.laserMachine.findUnique({ where: { id: machineId } })
          : machineName
          ? prisma.laserMachine.findFirst({
              where: {
                OR: [
                  { name: { equals: machineName, mode: 'insensitive' } },
                  { code: { equals: machineName, mode: 'insensitive' } },
                ],
              },
            })
          : prisma.laserMachine.findFirst({ where: { isActive: true }, orderBy: { code: 'asc' } }),
      ]);
      const resolvedMachineName =
        targetMachine?.name || machineName || 'AORE Fiber Laser #1 (CypCut)';
      const jobCode = `JOB-${new Date().getFullYear()}-${String(411 + jobCount).padStart(4, '0')}`;

      autoQueuedJob = await prisma.cypCutJob.create({
        data: {
          jobCode,
          machineId: targetMachine?.id,
          machineName: resolvedMachineName,
          documentId: doc.id,
          filename: doc.filename,
          checksum: doc.checksum,
          invoiceId: linkedInv.id,
          clientCompany: linkedInv.clientCompany,
          material,
          thicknessMm,
          quantity,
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
        `Auto-queued ${doc.filename} as ${jobCode} (${released ? 'RELEASED ≥50%' : 'PAYMENT_HOLD <50%'})`,
        jobCode,
        released ? 'success' : 'warning',
        {
          category: 'CYPCUT',
          eventCode: 'CYPCUT_JOB_QUEUED',
          actorId: user.id,
          actorEmail: user.email,
          entityType: 'CypCutJob',
          entityId: autoQueuedJob.id,
          afterState: {
            jobCode,
            filename: doc.filename,
            releaseStatus: autoQueuedJob.releaseStatus,
            confirmedPct: pct,
          },
          req,
        }
      );
    }

    return reply.code(201).send({ ...doc, autoQueuedJob });
  });

  app.get('/api/documents/:id/download', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const doc = await prisma.document.findUnique({
      where: { id },
      include: { cypCutJobs: true },
    });
    if (!doc) return reply.code(404).send({ error: 'Document not found' });

    if (user.role === 'MACHINE_OPERATOR') {
      await writeAudit(
        user.fullName,
        user.role,
        `Blocked file download attempt for ${doc.filename} — Machine Operators may only use Open in CypCut`,
        doc.filename,
        'warning',
        {
          category: 'DOCUMENTS',
          eventCode: 'DOC_DOWNLOAD_BLOCKED',
          actorId: user.id,
          actorEmail: user.email,
          entityType: 'Document',
          entityId: doc.id,
          req,
        }
      );
      return reply
        .code(403)
        .send({ error: 'Machine Operators cannot download files. Use Open in CypCut on the CypCut Queue.' });
    }

    if (!doc.storagePath || !fs.existsSync(doc.storagePath)) {
      return reply.code(404).send({ error: 'File not found on server disk' });
    }

    await writeAudit(
      user.fullName,
      user.role,
      `Downloaded ${doc.filename} (${doc.category})`,
      doc.filename,
      'info',
      {
        category: 'DOCUMENTS',
        eventCode: 'DOC_DOWNLOADED',
        actorId: user.id,
        actorEmail: user.email,
        entityType: 'Document',
        entityId: doc.id,
        req,
      }
    );

    reply.header('Content-Disposition', `attachment; filename="${doc.filename}"`);
    reply.header('X-Checksum-SHA256', doc.checksum);
    return reply.send(fs.createReadStream(doc.storagePath));
  });

  app.patch('/api/documents/:id/pin', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return reply.code(404).send({ error: 'Document not found' });
    return prisma.document.update({ where: { id }, data: { pinnedOffline: !doc.pinnedOffline } });
  });
}
