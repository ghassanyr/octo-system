import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { configureAuth, parseSameSite } from './auth.js';
import { createDatabase } from './db/client.js';
import { purgeExpiredChildren } from './db/repository.js';
import { apiRoutes } from './routes/api.js';
import { exportRoutes } from './routes/export.js';
import { healthRoutes } from './routes/health.js';
import { configureWeb, defaultWebDir } from './web.js';

export interface AppOptions {
  dbPath?: string;
  webDir?: string | null;
  password?: string;
}

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  const handle = createDatabase(
    options.dbPath ?? process.env.DB_PATH ?? resolve(process.cwd(), '../../data/octo.db'),
  );

  const app = Fastify({ logger: true, bodyLimit: 20 * 1024 * 1024 });
  app.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) => {
    done(null, body);
  });

  await configureAuth(app, {
    password: options.password ?? process.env.OCTO_PASSWORD ?? '',
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: parseSameSite(process.env.COOKIE_SAME_SITE),
  });

  await app.register(healthRoutes);
  await app.register(apiRoutes, { db: handle.db });
  await app.register(exportRoutes, { db: handle.db });

  const webDir = options.webDir === undefined ? defaultWebDir() : options.webDir;
  if (webDir !== null) await configureWeb(app, webDir);

  purgeExpiredChildren(handle.db);
  const purgeTimer = setInterval(
    () => purgeExpiredChildren(handle.db),
    6 * 60 * 60 * 1000,
  );
  purgeTimer.unref?.();

  app.addHook('onClose', async () => {
    clearInterval(purgeTimer);
    handle.close();
  });

  return app;
}
