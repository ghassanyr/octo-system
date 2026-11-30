import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const app = await buildApp({ dbPath: ':memory:', auth: false });
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: 'ok' });
    } finally {
      await app.close();
    }
  });
});
