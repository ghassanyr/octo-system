import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { apiBaseUrl, authHeaders } from './http.mjs';

const stamp = new Date().toISOString().replaceAll(':', '-').replace('.', '-');
const output = process.argv[2] ?? join('backups', `octo-${stamp}.zip`);

const response = await fetch(`${apiBaseUrl()}/api/export`, { headers: await authHeaders() });
if (!response.ok) {
  throw new Error(`Export failed (${response.status}): ${await response.text()}`);
}

await mkdir(dirname(output), { recursive: true });
await writeFile(output, Buffer.from(await response.arrayBuffer()));
console.log(`Backup written to ${output}`);
