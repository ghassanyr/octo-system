import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('built web app', () => {
  it('serves the shell, assets, and SPA routes without hiding API errors', async () => {
    const webDir = mkdtempSync(join(tmpdir(), 'octo-web-'));
    writeFileSync(join(webDir, 'index.html'), '<html><body>Octo test shell</body></html>');
    writeFileSync(join(webDir, 'app.js'), 'console.log("ok");');

    const app = await buildApp({ dbPath: ':memory:', webDir, password: '' });

    try {
      const home = await app.inject({ method: 'GET', url: '/' });
      expect(home.statusCode).toBe(200);
      expect(home.headers['content-type']).toContain('text/html');
      expect(home.body).toContain('Octo test shell');

      const asset = await app.inject({ method: 'GET', url: '/app.js' });
      expect(asset.statusCode).toBe(200);
      expect(asset.body).toContain('console.log');

      const route = await app.inject({ method: 'GET', url: '/projects/demo' });
      expect(route.statusCode).toBe(200);
      expect(route.body).toContain('Octo test shell');

      const missingApi = await app.inject({ method: 'GET', url: '/api/missing' });
      expect(missingApi.statusCode).toBe(404);
      expect(missingApi.json()).toEqual({ error: 'Not found' });
    } finally {
      await app.close();
      rmSync(webDir, { recursive: true, force: true });
    }
  });
});
