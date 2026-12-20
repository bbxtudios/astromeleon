import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeAdminPath, mentionOf, randomAdminPath, readAdminPath, writeAdminPath } from '../src/cli/admin-path.js';
import { init } from '../src/cli/init.js';
import { defineCmsConfig, validateCmsConfig } from '../src/config.js';
import { removeFromSitemap } from '../src/integration/sitemap.js';
import { resolvePaths } from '../src/paths.js';

describe('dirección del panel', () => {
  const config = (adminPath?: string) => defineCmsConfig({ siteName: 'x', adminPath, globals: {}, pages: {} });

  it('la API cuelga del panel, con la base de la web', () => {
    expect(resolvePaths(config('gestion/'), '/web/')).toEqual({
      basePath: '/web',
      adminPath: '/web/gestion',
      apiPath: '/web/gestion/_api',
    });
    expect(resolvePaths(config(), '/').apiPath).toBe('/admin/_api');
  });

  it.each(['/', '/con espacios', '/../x', '/a//b', '/_api', '/[slug]'])('rechaza %s', (path) => {
    expect(() => validateCmsConfig(config(path))).toThrow(/dirección/);
  });

  it('genera direcciones válidas y distintas', () => {
    const paths = Array.from({ length: 200 }, randomAdminPath);
    expect(new Set(paths).size).toBe(200);
    for (const path of paths) expect(path).toMatch(/^\/[a-z2-9]{8}$/);
  });

  it('la cambia en la config sin tocar lo comentado', () => {
    const source = "export default defineCmsConfig({\n  // adminPath: '/vieja',\n  siteName: 'x',\n});";
    expect(readAdminPath(source)).toBe('/admin');
    const added = writeAdminPath(source, '/uno') ?? '';
    expect(added).toContain("// adminPath: '/vieja'");
    expect(readAdminPath(added)).toBe('/uno');
    expect(readAdminPath(writeAdminPath(added, '/dos') ?? '')).toBe('/dos');
    expect(readAdminPath(writeAdminPath("defineCmsConfig({ siteName: 'x', adminPath: \"/uno\" })", '/dos') ?? '')).toBe('/dos');
    expect(writeAdminPath('defineCmsConfig({ adminPath: RUTA })', '/dos')).toBeNull();
  });

  it('distingue la dirección de lo que se le parece', () => {
    const admin = mentionOf('/admin');
    for (const text of ["fetch('/admin/fotos.json')", 'en `/admin`.', 'https://web.com/admin']) {
      expect(admin.test(text)).toBe(true);
    }
    for (const text of ["'astromeleon/admin'", 'src/cms/admin.css', '/administracion', '/admin-x', '/admin.css']) {
      expect(admin.test(text)).toBe(false);
    }
  });

  it('sale del sitemap sin llevarse otras páginas', () => {
    const url = (path: string) => `<url><loc>https://web.com${path}</loc><lastmod>x</lastmod></url>`;
    const xml = `<urlset>${url('/')}${url('/gestion/')}${url('/gestion-cultural/')}${url('/blog/gestion/')}</urlset>`;
    expect(removeFromSitemap(xml, '/gestion')).toBe(
      `<urlset>${url('/')}${url('/gestion-cultural/')}${url('/blog/gestion/')}</urlset>`
    );
  });
});

describe('comandos', () => {
  let root = '';
  const file = (name: string) => readFileSync(join(root, name), 'utf-8');
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'astromeleon-'));
    writeFileSync(join(root, 'package.json'), '{"dependencies":{"astro":"7.0.0"}}');
    writeFileSync(join(root, 'astro.config.mjs'), "import { defineConfig } from 'astro/config';\nexport default defineConfig({});\n");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('init usa /admin si no se elige otra', () => {
    expect(init(root, { pages: false }).adminPath).toBe('/admin');
    expect(file('AGENTS.md')).toContain('`/admin`');
  });

  it('init acepta una dirección y no la pierde al repetirlo', () => {
    expect(init(root, { pages: false, adminPath: 'gestion' }).adminPath).toBe('/gestion');
    expect(init(root, { pages: false }).adminPath).toBe('/gestion');
    expect(file('AGENTS.md')).toContain('`/gestion`');
    expect(file('src/cms/cms.config.ts')).toContain("adminPath: '/gestion'");
  });

  it('admin-path avisa de lo que nombra la anterior', () => {
    init(root, { pages: false });
    mkdirSync(join(root, 'src/pages/admin'), { recursive: true });
    mkdirSync(join(root, 'src/cms/widgets'), { recursive: true });
    writeFileSync(join(root, 'src/pages/admin/fotos.json.ts'), 'export {}');
    writeFileSync(join(root, 'src/pages/index.astro'), '<h1>Hola</h1>');
    writeFileSync(join(root, 'src/cms/widgets/foto.ts'), "import 'astromeleon/admin';\nfetch('/admin/fotos.json')");
    const { path, mentions } = changeAdminPath(root, 'auto');
    expect(path).toHaveLength(9);
    expect(file('src/cms/cms.config.ts')).toContain(`adminPath: '${path}'`);
    expect(mentions.sort()).toEqual(['AGENTS.md', 'src/cms/widgets/foto.ts', 'src/pages/admin/fotos.json.ts']);
  });

  it('no pisa una página de la web', () => {
    init(root, { pages: false });
    mkdirSync(join(root, 'src/pages'), { recursive: true });
    writeFileSync(join(root, 'src/pages/gestion.astro'), '');
    expect(() => changeAdminPath(root, 'gestion')).toThrow(/ya usa/);
  });
});
