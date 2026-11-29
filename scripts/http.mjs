export function apiBaseUrl() {
  return (process.env.OCTO_URL ?? 'http://127.0.0.1:3001').replace(/\/$/, '');
}

export async function authHeaders() {
  const password = process.env.OCTO_PASSWORD;
  if (!password) return {};

  const response = await fetch(`${apiBaseUrl()}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password }).toString(),
    redirect: 'manual',
  });

  const setCookie = response.headers.get('set-cookie');
  if (response.status !== 302 || !setCookie) {
    throw new Error(`Login failed (${response.status})`);
  }

  return { cookie: setCookie.split(';')[0] };
}
