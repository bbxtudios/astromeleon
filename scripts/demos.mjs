/** Menú de iniciar-local.bat: lista las webs de apps/ y arranca la elegida. */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const root = join(import.meta.dirname, '..');
const demos = readdirSync(join(root, 'apps'))
  .filter((name) => existsSync(join(root, 'apps', name, 'astro.config.mjs')))
  .map((name, index) => {
    const { title = name, description = '' } = JSON.parse(
      readFileSync(join(root, 'apps', name, 'package.json'), 'utf8')
    );
    return { name, title, description, port: 4321 + index };
  });

const pnpm = (args) => spawnSync(`pnpm ${args}`, { cwd: root, stdio: 'inherit', shell: true }).status;

async function choose() {
  const direct = process.argv[2];
  if (direct) return demos.find(({ name }) => name === direct);
  console.log('\n  ¿Qué web quieres abrir?\n');
  demos.forEach(({ title, description }, index) => {
    console.log(`   ${index + 1}. ${title}${description ? `\n      ${description}` : ''}`);
  });
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const demo = demos[Number(await input.question(`\n  Escribe un número (1-${demos.length}) y pulsa Intro: `)) - 1];
      if (demo) return demo;
      console.log('  Ese número no está en la lista.');
    }
  } finally {
    input.close();
  }
}

const demo = await choose();
if (!demo) {
  console.error(`No existe esa web. Opciones: ${demos.map(({ name }) => name).join(', ')}`);
  process.exit(1);
}

console.log('\n  Preparando el panel...\n');
if (pnpm('--filter astromeleon build') !== 0) {
  console.error('\n  [ERROR] No se ha podido compilar astromeleon.');
  process.exit(1);
}

console.log(`\n  ${demo.title}
    Web:   http://localhost:${demo.port}
    Panel: http://localhost:${demo.port}/admin

  Si ya estaba abierta en otra ventana, esta la sustituye. Para cerrarla, cierra la ventana.\n`);
process.exit(pnpm(`--filter ./apps/${demo.name} exec astro dev --port ${demo.port} --open /admin --force`) ?? 0);
