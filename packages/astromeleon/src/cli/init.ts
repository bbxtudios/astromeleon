import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CMS_DIR, findConfigPath } from '../integration/load-config.js';
import { DEFAULT_ADMIN_PATH } from '../paths.js';
import { parseAdminPath, readAdminPath } from './admin-path.js';
import { CliError, listFiles, openProject, read, toPosix, type Project } from './project.js';

// Desde `dist/` en el paquete y desde `src/cli/` en las pruebas.
const TEMPLATES = ['../templates/', '../../templates/']
  .map((path) => fileURLToPath(new URL(path, import.meta.url)))
  .find((path) => existsSync(path)) as string;
const COMPONENTS = 'src/components';
const PAGES_DIR = 'src/data/pages';

const template = (file: string) => readFileSync(join(TEMPLATES, file), 'utf-8');
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/__([A-Z]+)__/g, (match, key: string) => values[key] ?? match);

export interface Report {
  created: string[];
  kept: string[];
  notes: string[];
}

/** Nunca pisa un archivo de la web. */
function writeNew(root: string, file: string, content: string, report: Report): void {
  const path = resolve(root, file);
  if (existsSync(path)) {
    report.kept.push(file);
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  report.created.push(file);
}

/** Añade `astromeleon()` a astro.config. Devuelve null si la forma del archivo no es la habitual. */
export function addIntegration(source: string): string | null {
  if (/from\s+['"]astromeleon['"]/.test(source)) return source;
  const withImport = (() => {
    const imports = [...source.matchAll(/^import[^;\n]*(?:\{[^}]*\})?[^;\n]*['"][^'"]+['"];?[ \t]*$/gm)];
    const last = imports.at(-1);
    const line = `import astromeleon from 'astromeleon';`;
    if (!last) return `${line}\n${source}`;
    const end = last.index + last[0].length;
    return `${source.slice(0, end)}\n${line}${source.slice(end)}`;
  })();
  if (/\bintegrations\s*:\s*\[/.test(withImport)) {
    return withImport.replace(/(\bintegrations\s*:\s*\[)(\s*)(\]?)/, (_, open, space, close) =>
      close ? `${open}astromeleon()]` : `${open}${space}astromeleon(),${space.includes('\n') ? space : ' '}`
    );
  }
  if (/\bintegrations\b/.test(withImport)) return null;
  return /defineConfig\(\s*\{/.test(withImport)
    ? withImport.replace(/defineConfig\(\s*\{/, (match) => `${match}\n  integrations: [astromeleon()],`)
    : null;
}

export const availableBlocks = () =>
  readdirSync(join(TEMPLATES, 'blocks'))
    .filter((file) => file.endsWith('.astro'))
    .map((file) => file.replace('.astro', ''));

/** Copia bloques básicos: pasan a ser código de la web. */
export function addBlocks(root: string, names: string[]): Report {
  const project = openProject(root);
  const report: Report = { created: [], kept: [], notes: [] };
  const available = availableBlocks();
  const wanted = names.includes('all') ? available : names;
  const unknown = wanted.filter((name) => !available.includes(name));
  if (wanted.length === 0 || unknown.length > 0) {
    throw new CliError(
      `${unknown.length ? `No existe: ${unknown.join(', ')}. ` : ''}Bloques disponibles: ${available.join(', ')}, all.`
    );
  }
  writeNew(root, `${COMPONENTS}/Blocks.astro`, template('Blocks.astro'), report);
  writeNew(root, `${COMPONENTS}/blocks/url.ts`, template('blocks/url.ts'), report);
  for (const name of wanted) {
    writeNew(root, `${COMPONENTS}/blocks/${name}.astro`, template(`blocks/${name}.astro`), report);
    writeNew(root, `${CMS_DIR}/blocks/${name}.cms.ts`, template(`blocks/${name}.cms.ts`), report);
  }
  if (!project.dependencies.tailwindcss) {
    report.notes.push(
      'Estos bloques usan Tailwind y la web no lo tiene: ejecuta "npx astro add tailwind" o cambia sus clases.'
    );
  }
  return report;
}

function findLayout(project: Project): string | null {
  const layouts = listFiles(project.root, 'src/layouts', /\.astro$/);
  const preferred = /\/(Layout|BaseLayout|Base|Main|MainLayout|Default)\.astro$/i;
  return layouts.find((file) => preferred.test(file)) ?? layouts[0] ?? null;
}

const importPath = (from: string, to: string) => {
  const path = posix.relative(posix.dirname(from), to);
  return path.startsWith('.') ? path : `./${path}`;
};

function addPages(project: Project, report: Report): void {
  const { root } = project;
  const blocks = addBlocks(root, ['all']);
  report.created.push(...blocks.created);
  report.kept.push(...blocks.kept);
  report.notes.push(...blocks.notes);

  let layout = findLayout(project);
  if (!layout) {
    layout = 'src/layouts/Layout.astro';
    writeNew(root, layout, template('layout.astro'), report);
    writeNew(
      root,
      'src/styles/global.css',
      project.dependencies.tailwindcss ? '@import "tailwindcss";\n' : '',
      report
    );
  } else {
    report.notes.push(`Las páginas nuevas usan ${layout}: comprueba que acepta "title" y "description".`);
  }

  const page = 'src/pages/[...slug].astro';
  const conflict = listFiles(root, 'src/pages', /^\[\.\.\..+\]\.astro$/).find(
    (file) => posix.dirname(file) === 'src/pages'
  );
  if (conflict) {
    report.kept.push(conflict);
    report.notes.push(
      `${conflict} ya recoge cualquier dirección: haz que pinte también los JSON de ${PAGES_DIR}.`
    );
  } else {
    writeNew(
      root,
      page,
      fill(template('page.astro'), {
        DIRECTORY: PAGES_DIR,
        BLOCKS: importPath(page, `${COMPONENTS}/Blocks.astro`),
        LAYOUT: importPath(page, layout),
        GLOB: `/${PAGES_DIR}/*.json`,
      }),
      report
    );
  }
  if (listFiles(root, PAGES_DIR, /\.json$/).length > 0) return;
  writeNew(root, `${PAGES_DIR}/ejemplo.json`, fill(template('example-page.json'), { SLUG: 'ejemplo' }), report);
}

const AGENTS_START = '<!-- astromeleon:inicio -->';
const AGENTS_END = '<!-- astromeleon:fin -->';

/** Escribe o actualiza solo su propio apartado. */
export function updateAgentsFile(current: string, section: string): string {
  const block = `${AGENTS_START}\n${section.trim()}\n${AGENTS_END}`;
  const start = current.indexOf(AGENTS_START);
  const end = current.indexOf(AGENTS_END);
  if (start !== -1 && end > start) {
    return current.slice(0, start) + block + current.slice(end + AGENTS_END.length);
  }
  return `${current.trimEnd()}${current.trim() ? '\n\n' : ''}${block}\n`;
}

const ENV_EXAMPLE = `
# Panel de edición (astromeleon). Solo hacen falta en producción.
CMS_ADMIN_EMAIL=
# Genera las dos siguientes con: npx astromeleon hash
CMS_ADMIN_PASSWORD=
CMS_SESSION_SECRET=
# Token de GitHub con permiso "Contents: read and write" solo en este repositorio.
CMS_GITHUB_TOKEN=
CMS_GITHUB_OWNER=
CMS_GITHUB_REPO=
CMS_GITHUB_BRANCH=main
`;

/** Escribe en AGENTS.md el apartado de astromeleon, con la dirección del panel. */
export function writeAgentsNote(root: string, adminPath: string): void {
  const path = join(root, 'AGENTS.md');
  const current = existsSync(path) ? readFileSync(path, 'utf-8') : '';
  writeFileSync(path, updateAgentsFile(current, fill(template('agents.md'), { ADMIN: adminPath })));
}

export function init(
  root: string,
  options: { pages: boolean; adminPath?: string }
): Report & { adminPath: string } {
  const project = openProject(root);
  const report: Report = { created: [], kept: [], notes: [] };

  const existing = findConfigPath(root);
  let adminPath = DEFAULT_ADMIN_PATH;
  if (existing) {
    adminPath = readAdminPath(readFileSync(existing, 'utf-8'));
    report.kept.push(toPosix(relative(root, existing)));
    if (options.adminPath) {
      report.notes.push(`El panel sigue en ${adminPath}. Para cambiarlo: npx astromeleon admin-path <dirección|auto>`);
    }
  } else {
    if (options.adminPath) adminPath = parseAdminPath(root, options.adminPath);
    const dynamic = options.pages
      ? `\n  // Páginas que el cliente crea desde el panel.\n  dynamicPages: { directory: '${PAGES_DIR}' },\n`
      : '';
    writeNew(
      root,
      `${CMS_DIR}/cms.config.ts`,
      fill(template('cms.config.ts'), { SITE: basename(resolve(root)), DYNAMIC: dynamic, ADMIN: adminPath }),
      report
    );
  }
  if (options.pages) {
    addPages(project, report);
    if (existing && !/\bdynamicPages\b/.test(read(root, toPosix(relative(root, existing))))) {
      report.notes.push(`Añade a tu cms.config: dynamicPages: { directory: '${PAGES_DIR}' }`);
    }
  }

  const manual = 'Añade a mano la integración en astro.config: import astromeleon from "astromeleon" e integrations: [astromeleon()].';
  if (project.astroConfig) {
    const source = read(root, project.astroConfig);
    const next = addIntegration(source);
    if (next === null) report.notes.push(manual);
    else if (next !== source) {
      writeFileSync(join(root, project.astroConfig), next);
      report.created.push(`${project.astroConfig} (integración añadida)`);
    }
  } else {
    report.notes.push(manual);
  }

  writeAgentsNote(root, adminPath);
  report.created.push('AGENTS.md (apartado de astromeleon)');

  const envPath = join(root, '.env.example');
  const env = existsSync(envPath) ? readFileSync(envPath, 'utf-8') : '';
  if (!env.includes('CMS_SESSION_SECRET')) {
    writeFileSync(envPath, `${env.trimEnd()}\n${ENV_EXAMPLE}`.trimStart());
    report.created.push('.env.example');
  }
  return { ...report, adminPath };
}
