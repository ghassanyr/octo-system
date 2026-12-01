import { cp, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = join(repoRoot, 'apps/mobile/icons/android');
const targetRoot = join(repoRoot, 'apps/mobile/android/app/src/main/res');
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
const icons = ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'];

await mkdir(targetRoot, { recursive: true });

for (const density of densities) {
  const sourceDir = join(sourceRoot, `mipmap-${density}`);
  const targetDir = join(targetRoot, `mipmap-${density}`);
  await mkdir(targetDir, { recursive: true });
  for (const icon of icons) {
    await cp(join(sourceDir, icon), join(targetDir, icon));
  }
}

console.log('Android launcher icons installed');
