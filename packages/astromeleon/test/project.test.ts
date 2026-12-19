import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { check } from '../src/cli/check.js';
import { addIntegration, updateAgentsFile } from '../src/cli/init.js';
import { hardcodedTexts } from '../src/cli/scan.js';
import { validateCmsConfig } from '../src/config.js';
import {
  comparePageRoutes,
  matchPageRoute,
  parsePageRoute,
} from '../src/integration/page-routes.js';

describe('qué archivo pinta cada dirección', () => {
  const files = ['index', 'about', 'blog/index', 'blog/[slug]', '[...slug]', '[lang]/contacto', '_no'];
  const routes = files
    .map((name) => parsePageRoute(`/src/pages/${name}.astro`, '/src/pages'))
    .filter((route) => route !== null)
    .sort(comparePageRoutes);

  it.each([
    ['/', 'index', {}],
    ['/about', 'about', {}],
    ['/blog', 'blog/index', {}],
    ['/blog/hola', 'blog/[slug]', { slug: 'hola' }],
    ['/es/contacto', '[lang]/contacto', { lang: 'es' }],
    ['/una/pagina', '[...slug]', { slug: 'una/pagina' }],
  ])('%s → %s', (path, file, params) => {
    expect(matchPageRoute(routes, path)).toMatchObject({ file: `/src/pages/${file}.astro`, params });
  });
});

describe('config', () => {
  it('explica el error si una página permite un bloque que no existe', () => {
    const home = { label: 'Inicio', path: 'a.json', previewPath: '/', allowedBlocks: ['fantasma'] };
    expect(() =>
      validateCmsConfig({ siteName: 'x', mediaDir: 'a', mediaPublicPath: '/a', globals: {}, collections: {}, blocks: {}, pages: { home } })
    ).toThrow(/fantasma/);
  });
});

describe('astro.config', () => {
  it.each([
    [
      "import { defineConfig } from 'astro/config';\n\nexport default defineConfig({});\n",
      'integrations: [astromeleon()]',
    ],
    [
      "import mdx from '@astrojs/mdx';\nexport default defineConfig({ integrations: [mdx()] });",
      '[astromeleon(), mdx()]',
    ],
    [
      "import a from 'a';\nexport default defineConfig({\n  integrations: [\n    a(),\n  ],\n});",
      '[\n    astromeleon(),\n    a(),',
    ],
    [
      "import {\n  defineConfig,\n} from 'astro/config';\nexport default defineConfig({ integrations: [] });",
      'integrations: [astromeleon()]',
    ],
  ])('añade la integración (%#)', (source, expected) => {
    const result = addIntegration(source) ?? '';
    expect(result).toContain(expected);
    expect(result.match(/^import astromeleon from 'astromeleon';$/gm)).toHaveLength(1);
    expect(result.indexOf('import astromeleon')).toBeLessThan(result.indexOf('export default'));
    expect(result).not.toMatch(/\{\nimport astromeleon/);
    expect(addIntegration(result)).toBe(result);
  });

  it('no adivina si la lista viene de otro sitio', () => {
    expect(addIntegration('export default defineConfig({ integrations: mias });')).toBeNull();
  });
});

describe('AGENTS.md', () => {
  it('conserva lo del usuario y no se repite', () => {
    const once = updateAgentsFile('# Mi web\n', 'uno');
    const twice = updateAgentsFile(`${once}\nMás notas\n`, 'dos');
    expect(twice).toContain('# Mi web');
    expect(twice).toContain('Más notas');
    expect(twice).toContain('dos');
    expect(twice).not.toContain('uno');
  });
});

describe('scan', () => {
  it('encuentra los textos fijos y no el código', () => {
    const source =
      "---\nconst a = '<p>No</p>';\n---\n<h1>Hola mundo</h1>{items.map((x) => (<li>{x}</li>))}<style>p{}</style>";
    expect(hardcodedTexts(source)).toEqual(['Hola mundo']);
  });
});

describe('check', () => {
  const root = mkdtempSync(join(tmpdir(), 'astromeleon-'));
  // En Windows las uniones se borran sin entrar en ellas.
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const write = (file: string, content: string) => writeFileSync(join(root, file), content);

  it('da por buena una web correcta y avisa si pasa a depender del plugin', async () => {
    for (const dir of ['node_modules', 'src/cms', 'src/pages', 'src/data']) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    const astro = join(import.meta.dirname, '../node_modules/astro');
    symlinkSync(astro, join(root, 'node_modules/astro'), 'junction');
    write('package.json', '{"type":"module","dependencies":{"astro":"7"}}');
    write('astro.config.mjs', "import astromeleon from 'astromeleon';\nexport default { integrations: [astromeleon()] };");
    write(
      'src/cms/cms.config.ts',
      `export default { siteName: 'x', mediaDir: 'public/uploads', mediaPublicPath: '/uploads', globals: {}, collections: {}, blocks: {},
        pages: { home: { label: 'Inicio', path: 'src/data/home.json', previewPath: '/' } } };`
    );
    write('src/data/home.json', '{"slug":"home","title":"Inicio","blocks":[]}');
    const page = "---\nimport home from '../data/home.json';\n---\n<h1>{home.title}</h1>";
    write('src/pages/index.astro', page);

    const errors = async () =>
      (await check(root)).findings.filter((finding) => finding.level === 'error');
    expect(await errors()).toEqual([]);

    write('src/pages/index.astro', page.replace('---\n', "---\nimport { fields } from 'astromeleon';\n"));
    write('src/data/home.json', '{"slug":"home","title":"Inicio","blocks":[{"_id":"a","_type":"nada","data":{}}]}');
    const messages = (await errors()).map((finding) => finding.message).join('\n');
    expect(messages).toContain('src/pages/index.astro importa astromeleon');
    expect(messages).toContain('Tipo de bloque desconocido: "nada"');
  }, 30_000);
});
