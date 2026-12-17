import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma, verifyBridgeToken } from '../lib/core.js';

export async function bridgeRoutes(app: FastifyInstance) {
  app.get('/api/bridge/jobs', async (req, reply) => {
    if (!verifyBridgeToken(req, reply)) return;
    const jobs = await prisma.cypCutJob.findMany({
      include: { document: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      released: jobs
        .filter(
          (j) =>
            (j.releaseStatus === 'RELEASED' || j.releaseStatus === 'OVERRIDE_RELEASED') &&
            j.productionStatus !== 'Completed'
        )
        .map((j) => ({
          id: j.id,
          jobCode: j.jobCode,
          filename: j.filename,
          storageFilename: j.document.storagePath ? path.basename(j.document.storagePath) : null,
          checksum: j.checksum,
          productionStatus: j.productionStatus,
          folderState: j.folderState,
          downloadPath: `/api/bridge/files/${j.id}`,
        })),
      cleanup: jobs
        .filter((j) => j.releaseStatus === 'PAYMENT_HOLD' || j.productionStatus === 'Completed')
        .map((j) => ({
          id: j.id,
          jobCode: j.jobCode,
          filename: j.filename,
          reason: j.releaseStatus === 'PAYMENT_HOLD' ? 'PAYMENT_HOLD' : 'COMPLETED',
        })),
    };
  });

  app.get('/api/bridge/files/:jobId', async (req, reply) => {
    if (!verifyBridgeToken(req, reply)) return;
    const { jobId } = req.params as { jobId: string };
    const job = await prisma.cypCutJob.findUnique({
      where: { id: jobId },
      include: { document: true },
    });
    if (!job) return reply.code(404).send({ error: 'Job not found' });
    if (job.releaseStatus === 'PAYMENT_HOLD') {
      return reply.code(403).send({ error: 'PAYMENT_HOLD: >=50% Admin-confirmed deposit required' });
    }

    const filePath = job.document.storagePath;
    if (!filePath || !fs.existsSync(filePath)) {
      return reply.code(404).send({ error: 'CAD file missing in local server vault' });
    }

    reply.header('Content-Disposition', `attachment; filename="${job.filename}"`);
    reply.header('X-Checksum-SHA256', job.checksum);
    return reply.send(fs.createReadStream(filePath));
  });

  app.post('/api/bridge/jobs/:id/ack', async (req, reply) => {
    if (!verifyBridgeToken(req, reply)) return;
    const { id } = req.params as { id: string };
    const schema = z.object({
      folderState: z.string(),
      productionStatus: z.enum(['Queued', 'Sent to CypCut', 'Cutting', 'Completed']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    return prisma.cypCutJob.update({
      where: { id },
      data: {
        folderState: parsed.data.folderState,
        ...(parsed.data.productionStatus ? { productionStatus: parsed.data.productionStatus } : {}),
      },
    });
  });
}
