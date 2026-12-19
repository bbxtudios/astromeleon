// Las demos usan el plugin compilado: si acabas de clonar el repositorio, lo compila antes.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (!existsSync(new URL('../packages/astromeleon/dist/index.js', import.meta.url))) {
  const result = spawnSync('pnpm --filter astromeleon build', { cwd: root, shell: true, stdio: 'inherit' });
  process.exit(result.status ?? 1);
}
