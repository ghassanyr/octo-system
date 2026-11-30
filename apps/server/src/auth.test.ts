import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';

const credentials = { username: 'blocksan', password: 'pass12!@' };

function sessionCookie(headers: {
  'set-cookie'?: string | string[] | number | undefined;
}): string {
  const setCookie = headers['set-cookie'];
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return typeof header === 'string' ? (header.split(';')[0] ?? '') : '';
}

function login(app: FastifyInstance, username: string, password: string, next?: string) {
  const body = new URLSearchParams({ username, password });
  if (next) body.set('next', next);
  return app.inject({
    method: 'POST',
    url: '/login',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: body.toString(),
  });
}

describe('account auth', () => {
  it('refuses to start without credentials', async () => {
    await expect(
      buildApp({ dbPath: ':memory:', webDir: null, username: '', password: '' }),
    ).rejects.toThrow('OCTO_USERNAME and OCTO_PASSWORD must be set to start Octo');
  });

  it('protects the app and accepts valid credentials', async () => {
    const app = await buildApp({ dbPath: ':memory:', webDir: null, ...credentials });

    try {
      const health = await app.inject({ method: 'GET', url: '/api/health' });
      expect(health.statusCode).toBe(200);

      const projects = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(projects.statusCode).toBe(401);
      expect(projects.json()).toEqual({ error: 'Unauthorized' });

      const page = await app.inject({ method: 'GET', url: '/' });
      expect(page.statusCode).toBe(302);
      expect(page.headers.location).toBe(`/login?next=${encodeURIComponent('/')}`);

      const loginPage = await app.inject({ method: 'GET', url: '/login' });
      expect(loginPage.statusCode).toBe(200);
      expect(loginPage.body).toContain('<form method="post" action="/login">');
      expect(loginPage.body).toContain('name="username"');
      expect(loginPage.body).toContain('name="password"');

      const wrongUsername = await login(app, 'nobody', credentials.password);
      expect(wrongUsername.statusCode).toBe(401);
      expect(wrongUsername.body).toContain('Invalid username or password.');

      const wrongPassword = await login(app, credentials.username, 'wrong');
      expect(wrongPassword.statusCode).toBe(401);

      const success = await login(app, credentials.username, credentials.password);
      expect(success.statusCode).toBe(302);
      expect(success.headers.location).toBe('/');

      const cookie = sessionCookie(success.headers);
      expect(cookie).toContain('octo_session=');

      const authenticated = await app.inject({
        method: 'GET',
        url: '/api/projects',
        headers: { cookie },
      });
      expect(authenticated.statusCode).toBe(200);

      const alreadySignedIn = await app.inject({
        method: 'GET',
        url: '/login',
        headers: { cookie },
      });
      expect(alreadySignedIn.statusCode).toBe(302);
      expect(alreadySignedIn.headers.location).toBe('/');
    } finally {
      await app.close();
    }
  });

  it('stores an HttpOnly persistent cookie and returns to the requested page', async () => {
    const app = await buildApp({ dbPath: ':memory:', webDir: null, ...credentials });

    try {
      const requested = '/projects/demo?tab=open';
      const page = await app.inject({ method: 'GET', url: requested });
      expect(page.statusCode).toBe(302);
      expect(page.headers.location).toBe(`/login?next=${encodeURIComponent(requested)}`);

      const success = await login(app, credentials.username, credentials.password, requested);
      expect(success.statusCode).toBe(302);
      expect(success.headers.location).toBe(requested);

      const setCookie = success.headers['set-cookie'];
      const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
      expect(raw).toContain('HttpOnly');
      expect(raw).toContain('SameSite=Lax');
      expect(raw).toMatch(/Max-Age=2592000/);
    } finally {
      await app.close();
    }
  });

  it('keeps sessions valid across restarts and rejects tampered cookies', async () => {
    const first = await buildApp({ dbPath: ':memory:', webDir: null, ...credentials });
    const success = await login(first, credentials.username, credentials.password);
    const cookie = sessionCookie(success.headers);
    expect(cookie).not.toBe('');
    await first.close();

    const second = await buildApp({ dbPath: ':memory:', webDir: null, ...credentials });
    try {
      const authenticated = await second.inject({
        method: 'GET',
        url: '/api/projects',
        headers: { cookie },
      });
      expect(authenticated.statusCode).toBe(200);

      const tampered = await second.inject({
        method: 'GET',
        url: '/api/projects',
        headers: { cookie: 'octo_session=not-a-real-session' },
      });
      expect(tampered.statusCode).toBe(401);
    } finally {
      await second.close();
    }
  });

  it('does not allow open redirects through next', async () => {
    const app = await buildApp({ dbPath: ':memory:', webDir: null, ...credentials });

    try {
      const success = await login(app, credentials.username, credentials.password, '//evil.test');
      expect(success.statusCode).toBe(302);
      expect(success.headers.location).toBe('/');
    } finally {
      await app.close();
    }
  });
});
