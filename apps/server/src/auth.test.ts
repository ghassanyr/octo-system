import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

describe('password auth', () => {
  it('protects the app and accepts a valid session cookie', async () => {
    const app = await buildApp({ dbPath: ':memory:', webDir: null, password: 'secret' });

    try {
      const health = await app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(200);

      const projects = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(projects.statusCode).toBe(401);
      expect(projects.json()).toEqual({ error: 'Unauthorized' });

      const page = await app.inject({ method: 'GET', url: '/' });
      expect(page.statusCode).toBe(302);
      expect(page.headers.location).toBe('/login');

      const loginPage = await app.inject({ method: 'GET', url: '/login' });
      expect(loginPage.statusCode).toBe(200);
      expect(loginPage.body).toContain('<form method="post" action="/login">');

      const wrong = await app.inject({
        method: 'POST',
        url: '/login',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'password=wrong',
      });
      expect(wrong.statusCode).toBe(401);

      const login = await app.inject({
        method: 'POST',
        url: '/login',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'password=secret',
      });
      expect(login.statusCode).toBe(302);
      expect(login.headers.location).toBe('/');

      const setCookie = login.headers['set-cookie'];
      const cookieHeader = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      expect(cookieHeader).toContain('octo_session=');
      expect(cookieHeader).toContain('HttpOnly');

      const authenticated = await app.inject({
        method: 'GET',
        url: '/api/projects',
        headers: { cookie: cookieHeader?.split(';')[0] ?? '' },
      });
      expect(authenticated.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
