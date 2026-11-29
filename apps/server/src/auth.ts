import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import cookie from '@fastify/cookie';
import formBody from '@fastify/formbody';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

const COOKIE_NAME = 'octo_session';
const SESSION_MESSAGE = 'octo-session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export type CookieSameSite = 'lax' | 'strict' | 'none';

export interface AuthConfig {
  password: string;
  secure?: boolean;
  sameSite?: CookieSameSite;
}

export function parseSameSite(value: string | undefined): CookieSameSite {
  return value === 'strict' || value === 'none' ? value : 'lax';
}

function loginPage(error = ''): string {
  const message = error ? `<p class="error">${error}</p>` : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#221526" />
    <title>Octo — Sign in</title>
    <style>
      :root {
        color-scheme: dark;
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #221526;
        color: #fbf6f6;
      }
      * { box-sizing: border-box; }
      body {
        min-height: 100vh;
        margin: 0;
        display: grid;
        place-items: center;
        padding: 24px;
        background: radial-gradient(circle at 50% 0%, #362f32 0%, #221526 60%);
      }
      main {
        width: min(100%, 380px);
        padding: 28px;
        border-radius: 18px;
        background: #352431;
        border: 1px solid #483944;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
      }
      h1 { margin: 0 0 6px; font-size: 28px; letter-spacing: -0.03em; }
      p { margin: 0 0 22px; color: #d3dae2; line-height: 1.5; }
      label { display: block; margin-bottom: 8px; font-weight: 600; }
      input {
        width: 100%;
        padding: 12px 14px;
        border-radius: 10px;
        border: 1px solid #5d4559;
        background: #221526;
        color: #fbf6f6;
        font: inherit;
      }
      input:focus { outline: 2px solid #a0849b; outline-offset: 2px; }
      button {
        width: 100%;
        margin-top: 16px;
        padding: 12px 14px;
        border: 0;
        border-radius: 10px;
        background: #5d4559;
        color: #fbf6f6;
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }
      button:hover { background: #74596f; }
      .error { margin: 14px 0 0; color: #fbf6f6; }
    </style>
  </head>
  <body>
    <main>
      <h1>Octo</h1>
      <p>Enter the password to open your project log.</p>
      ${message}
      <form method="post" action="/login">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" autofocus required />
        <button type="submit">Sign in</button>
      </form>
    </main>
  </body>
</html>
`;
}

function hashesMatch(left: string, right: string): boolean {
  const a = createHash('sha256').update(left).digest();
  const b = createHash('sha256').update(right).digest();
  return timingSafeEqual(a, b);
}

export async function configureAuth(app: FastifyInstance, config: AuthConfig): Promise<void> {
  await app.register(cookie);
  await app.register(formBody);

  if (!config.password) {
    app.log.warn('OCTO_PASSWORD is not set; Octo will be open to anyone who can reach it');
    return;
  }

  const secret = createHash('sha256').update(config.password).digest();
  const sessionValue = createHmac('sha256', secret).update(SESSION_MESSAGE).digest('base64url');
  const expectedCookie = Buffer.from(sessionValue);
  const cookieOptions = {
    httpOnly: true,
    sameSite: config.sameSite ?? 'lax',
    secure: config.secure ?? false,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  };

  function isSignedIn(request: FastifyRequest): boolean {
    const value = request.cookies[COOKIE_NAME];
    if (!value) return false;
    const actual = Buffer.from(value);
    return actual.length === expectedCookie.length && timingSafeEqual(actual, expectedCookie);
  }

  function unauthorized(request: FastifyRequest, reply: FastifyReply) {
    if (request.url.startsWith('/api/')) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    return reply.code(302).header('location', '/login').send();
  }

  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0] ?? '';
    if (path === '/login' || path === '/api/health' || isSignedIn(request)) return;
    return unauthorized(request, reply);
  });

  app.get('/login', async (_request, reply) => {
    return reply.type('text/html').send(loginPage());
  });

  app.post('/login', async (request, reply) => {
    const body = request.body as { password?: unknown } | undefined;
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!hashesMatch(password, config.password)) {
      return reply.code(401).type('text/html').send(loginPage('That password did not match.'));
    }
    reply.setCookie(COOKIE_NAME, sessionValue, cookieOptions);
    return reply.code(302).header('location', '/').send();
  });
}
