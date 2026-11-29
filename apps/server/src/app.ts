import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { createDatabase } from './db/client.js';
import { apiRoutes } from './routes/api.js';
import { exportRoutes } from './routes/export.js';
import { healthRoutes } from './routes/health.js';

export interface AppOptions {
  dbPath?: string;
}

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  const handle = createDatabase(
    options.dbPath ?? process.env.DB_PATH ?? resolve(process.cwd(), '../../data/octo.db'),
  );

  const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });
  app.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) => {
    done(null, body);
  });

  await app.register(healthRoutes);
  await app.register(apiRoutes, { db: handle.db });
  await app.register(exportRoutes, { db: handle.db });

  app.addHook('onClose', async () => handle.close());

  return app;
}
