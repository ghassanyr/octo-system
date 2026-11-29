import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { apiBaseUrl, authHeaders } from './http.mjs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: pnpm run restore <backup.zip>');
  process.exit(1);
}

if (process.env.YES !== '1') {
  if (!process.stdin.isTTY) {
    throw new Error('Restore replaces all current data. Set YES=1 to confirm.');
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`Restore ${file}? This replaces all current data. Type yes: `);
  prompt.close();
  if (answer.trim().toLowerCase() !== 'yes') {
    console.log('Cancelled.');
    process.exit(0);
  }
}

const zip = await readFile(file);
const response = await fetch(`${apiBaseUrl()}/api/import`, {
  method: 'POST',
  headers: { ...(await authHeaders()), 'content-type': 'application/zip' },
  body: zip,
});

if (!response.ok) {
  throw new Error(`Import failed (${response.status}): ${await response.text()}`);
}

console.log(`Restored ${file}:`, await response.json());
