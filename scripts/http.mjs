import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const file of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export function apiBaseUrl() {
  return (process.env.OCTO_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
}

export async function authHeaders() {
  const username = process.env.OCTO_USERNAME;
  const password = process.env.OCTO_PASSWORD;
  if (!username || !password) {
    throw new Error('OCTO_USERNAME and OCTO_PASSWORD must be set to log in');
  }

  const response = await fetch(`${apiBaseUrl()}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }).toString(),
    redirect: 'manual',
  });

  const setCookie = response.headers.get('set-cookie');
  if (response.status !== 302 || !setCookie) {
    throw new Error(`Login failed (${response.status})`);
  }

  return { cookie: setCookie.split(';')[0] };
}
