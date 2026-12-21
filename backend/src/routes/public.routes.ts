import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ALLOWED_EXTS, STORAGE_DIR, nowStamp, prisma, writeAudit } from '../lib/core.js';

export async function publicRoutes(app: FastifyInstance) {
  app.get('/api/health', async () => ({
    ok: true,
    service: 'qaswa-fabrication-backend',
    version: process.env.QASWA_RELEASE_VERSION || 'dev',
    licensedTo: process.env.QASWA_LICENSED_CLIENT || 'Development',
    timestamp: nowStamp(),
  }));

  app.get('/api/public/site', async () => {
    const cmsContent = await prisma.cmsSetting.findUnique({ where: { id: 'main' } });
    const projects = await prisma.cmsProject.findMany({ orderBy: { id: 'asc' } });
    return { cmsContent, projects };
  });

  app.post(
    '/api/public/inquiries',
    { config: { rateLimit: { max: 15, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      let data: Record<string, string> = {};
      let attachmentName: string | undefined;

      if (req.isMultipart()) {
        for await (const part of req.parts()) {
          if (part.type === 'file' && part.filename) {
            const ext = path.extname(part.filename).replace('.', '').toLowerCase();
            if (!ALLOWED_EXTS.has(ext)) {
              return reply.code(400).send({ error: `Unsupported file type: .${ext}` });
            }
            const safeName = `rfq_${Date.now()}_${path.basename(part.filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            const buf = await part.toBuffer();
            fs.writeFileSync(path.join(STORAGE_DIR, safeName), buf);
            attachmentName = safeName;
          } else if (part.type === 'field') {
            data[part.fieldname] = String(part.value);
          }
        }
      } else {
        data = (req.body as Record<string, string>) || {};
        attachmentName = data.attachmentName || undefined;
      }

      const schema = z.object({
        name: z.string().min(1),
        company: z.string().min(1),
        email: z.string().email(),
        phone: z.string().optional().default(''),
        service: z.string().optional().default('Facade CNC'),
        material: z.string().optional().default('Mild Steel'),
        thickness: z.string().optional().default('3.0 mm'),
        quantity: z.string().optional().default('1'),
        notes: z.string().optional().default(''),
      });
      const parsed = schema.safeParse(data);
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

      const inquiry = await prisma.inquiry.create({
        data: {
          ...parsed.data,
          attachmentName,
          status: 'New',
          createdAt: nowStamp(),
        },
      });
      await writeAudit(
        'Public Website',
        'SUPER_ADMIN',
        `New Website RFQ from ${inquiry.company}`,
        inquiry.id,
        'info',
        { category: 'CMS', eventCode: 'PUBLIC_RFQ_RECEIVED', req }
      );
      return reply.code(201).send(inquiry);
    }
  );
}
