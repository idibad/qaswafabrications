import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { HOST, JWT_SECRET, PORT } from './lib/core.js';

// Isolated Route Modules (separated by domain & security boundary)
import { publicRoutes } from './routes/public.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { usersRoutes } from './routes/users.routes.js';
import { bootstrapRoutes } from './routes/bootstrap.routes.js';
import { ratesRoutes } from './routes/rates.routes.js';
import { invoicesRoutes } from './routes/invoices.routes.js';
import { cypcutRoutes } from './routes/cypcut.routes.js';
import { bridgeRoutes } from './routes/bridge.routes.js';
import { documentsRoutes } from './routes/documents.routes.js';
import { staffRoutes } from './routes/staff.routes.js';
import { cmsRoutes } from './routes/cms.routes.js';
import { syncRoutes } from './routes/sync.routes.js';
import { auditRoutes } from './routes/audit.routes.js';

async function startServer() {
  const app = Fastify({ logger: true });

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(rateLimit, { global: false });
  await app.register(jwt, { secret: JWT_SECRET });
  await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });

  // Tolerant JSON parser allowing empty POST/PATCH bodies (e.g., /confirm, /reverse, /pin)
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const str = typeof body === 'string' ? body.trim() : '';
    if (!str) return done(null, {});
    try {
      done(null, JSON.parse(str));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  // Mount isolated route plugins
  await app.register(publicRoutes);
  await app.register(authRoutes);
  await app.register(usersRoutes);
  await app.register(bootstrapRoutes);
  await app.register(ratesRoutes);
  await app.register(invoicesRoutes);
  await app.register(cypcutRoutes);
  await app.register(bridgeRoutes);
  await app.register(documentsRoutes);
  await app.register(staffRoutes);
  await app.register(cmsRoutes);
  await app.register(syncRoutes);
  await app.register(auditRoutes);

  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`Qaswa Fabrications Production API listening on http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

startServer();
