import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

describe('export and import endpoints', () => {
  it('exports a zip and imports it back', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });

    try {
      const exported = await app.inject({ method: 'GET', url: '/api/export' });
      expect(exported.statusCode).toBe(200);
      expect(exported.headers['content-type']).toContain('application/zip');

      const imported = await app.inject({
        method: 'POST',
        url: '/api/import',
        headers: { 'content-type': 'application/zip' },
        payload: exported.rawPayload,
      });
      expect(imported.statusCode).toBe(200);
      expect(imported.json()).toEqual({ projects: 0, events: 0 });
    } finally {
      await app.close();
    }
  });
});
