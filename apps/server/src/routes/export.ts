import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { importSnapshot } from '../db/repository.js';
import { buildSnapshot, snapshotToZip, zipToSnapshot } from '../export/snapshot.js';

interface ExportRouteOptions {
  db: Db;
}

export async function exportRoutes(app: FastifyInstance, options: ExportRouteOptions) {
  app.get('/api/export', async (_request, reply) => {
    const zip = snapshotToZip(buildSnapshot(options.db));
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', 'attachment; filename="octo-export.zip"')
      .send(zip);
  });

  app.post('/api/import', async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) {
      return reply.code(400).send({ error: 'Expected an application/zip body' });
    }

    try {
      const snapshot = zipToSnapshot(request.body);
      importSnapshot(options.db, snapshot);
      return { projects: snapshot.projects.length, events: snapshot.events.length };
    } catch (error) {
      return reply
        .code(400)
        .send({ error: error instanceof Error ? error.message : 'Invalid export' });
    }
  });
}
