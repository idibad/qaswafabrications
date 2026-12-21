import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { nowStamp, prisma, verifyBridgeToken } from '../lib/core.js';

export async function bridgeRoutes(app: FastifyInstance) {
  app.get('/api/bridge/jobs', async (req, reply) => {
    if (!verifyBridgeToken(req, reply)) return;
    const query = req.query as { machine?: string };
    const machineFilter = String(
      query.machine || req.headers['x-bridge-machine'] || ''
    ).trim();

    const [allJobs, allMachines] = await Promise.all([
      prisma.cypCutJob.findMany({
        include: { document: true, machine: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.laserMachine.findMany({ orderBy: { code: 'asc' } }),
    ]);

    const matchedMachine =
      (machineFilter
        ? allMachines.find((m) => {
            const needle = machineFilter.toLowerCase();
            return (
              m.id.toLowerCase() === needle ||
              m.code.toLowerCase() === needle ||
              m.name.toLowerCase() === needle
            );
          })
        : null) || allMachines[0] || null;

    const matchesMachine = (j: (typeof allJobs)[number]) => {
      if (!machineFilter) return true;
      const needle = machineFilter.toLowerCase();
      return (
        j.machineId?.toLowerCase() === needle ||
        j.machine?.code.toLowerCase() === needle ||
        j.machineName.toLowerCase() === needle
      );
    };

    const jobs = allJobs.filter(matchesMachine);

    return {
      machineFilter: machineFilter || null,
      released: jobs
        .filter(
          (j) =>
            (j.releaseStatus === 'RELEASED' || j.releaseStatus === 'OVERRIDE_RELEASED') &&
            j.productionStatus !== 'Completed'
        )
        .map((j) => ({
          id: j.id,
          jobCode: j.jobCode,
          machineId: j.machineId,
          machineCode: j.machine?.code || null,
          machineName: j.machineName,
          filename: j.filename,
          storageFilename: j.document.storagePath ? path.basename(j.document.storagePath) : null,
          checksum: j.checksum,
          productionStatus: j.productionStatus,
          folderState: j.folderState,
          downloadPath: `/api/bridge/files/${j.id}`,
        })),
      cleanup: allJobs
        .filter(
          (j) =>
            j.releaseStatus === 'PAYMENT_HOLD' ||
            j.productionStatus === 'Completed' ||
            (machineFilter ? !matchesMachine(j) : false)
        )
        .map((j) => ({
          id: j.id,
          jobCode: j.jobCode,
          filename: j.filename,
          reason:
            j.releaseStatus === 'PAYMENT_HOLD'
              ? 'PAYMENT_HOLD'
              : j.productionStatus === 'Completed'
              ? 'COMPLETED'
              : 'REASSIGNED',
        })),
      usbPolicy: matchedMachine
        ? {
            machineId: matchedMachine.id,
            machineCode: matchedMachine.code,
            machineName: matchedMachine.name,
            usbStorageEnabled: matchedMachine.usbStorageEnabled,
            updatedBy: matchedMachine.usbUpdatedBy,
            updatedAt: matchedMachine.usbUpdatedAt,
            reason: matchedMachine.usbReason,
          }
        : null,
    };
  });

  app.post('/api/bridge/usb/ack', async (req, reply) => {
    if (!verifyBridgeToken(req, reply)) return;
    const schema = z.object({
      machineId: z.string().optional(),
      machineCode: z.string().optional(),
      enforcedState: z.enum(['LOCKED', 'UNLOCKED', 'NEEDS_ADMIN', 'UNKNOWN']),
      error: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const ackAt = nowStamp();
    if (parsed.data.machineId) {
      await prisma.laserMachine.updateMany({
        where: { id: parsed.data.machineId },
        data: {
          usbEnforcedState: parsed.data.enforcedState,
          usbLastAckAt: ackAt,
          usbLastError: parsed.data.error ?? null,
        },
      });
    } else if (parsed.data.machineCode) {
      await prisma.laserMachine.updateMany({
        where: { code: parsed.data.machineCode.toUpperCase() },
        data: {
          usbEnforcedState: parsed.data.enforcedState,
          usbLastAckAt: ackAt,
          usbLastError: parsed.data.error ?? null,
        },
      });
    }
    return { ok: true, enforcedState: parsed.data.enforcedState, ackAt };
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
