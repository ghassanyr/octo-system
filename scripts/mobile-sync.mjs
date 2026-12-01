import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const mobileRoot = join(repoRoot, 'apps/mobile');
const androidRoot = join(mobileRoot, 'android');

function run(command, args, cwd = mobileRoot) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function runNpx(args) {
  if (process.platform === 'win32') {
    run('cmd.exe', ['/c', 'npx', ...args]);
    return;
  }
  run('npx', args);
}

if (!existsSync(androidRoot)) {
  runNpx(['cap', 'add', 'android']);
}

runNpx(['cap', 'sync', 'android']);
run(process.execPath, [join(repoRoot, 'scripts', 'mobile-icons.mjs')], repoRoot);
