import { describe, expect, it } from 'vitest';
import { handleCmsApiRequest } from '../src/server/router.js';
import {
  resolveAllowedCmsTarget,
  validateMediaContent,
  verifyCsrfRequest,
} from '../src/server/security.js';
import { createWorkerHandler } from '../src/server/worker.js';
import { config, MemoryAdapter, text } from './fixture.js';

describe('rutas permitidas', () => {
  it.each([
    '../../package.json',
    'src/data/../../package.json',
    'src/data/%2e%2e/secreto.json',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    'package.json',
    '.env',
    'src/pages/index.astro',
    'src/data/pages/sub/otra.json',
    'src/content/blog/nota.astro',
    'public/uploads/.htaccess',
  ])('bloquea %s', (path) => {
    expect(() => resolveAllowedCmsTarget(path, config, 'upsert')).toThrow();
  });

  it('admite lo declarado y no deja borrar páginas fijas', () => {
    const kind = (path: string, operation: 'upsert' | 'delete') =>
      resolveAllowedCmsTarget(path, config, operation).kind;
    expect(kind('src/data/home.json', 'upsert')).toBe('page');
    expect(kind('src/content/blog/hola.mdx', 'delete')).toBe('collection');
    expect(kind('src/data/pages/nueva.json', 'delete')).toBe('page');
    expect(() => kind('src/data/home.json', 'delete')).toThrow();
    expect(() => kind('public/uploads/x.html', 'upsert')).toThrow();
  });
});

describe('archivos subidos', () => {
  it.each([
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"/>',
    '<svg><a href="javascript:alert(1)"/></svg>',
    '<svg><a href="&#106;avascript:alert(1)"/></svg>',
    '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
  ])('rechaza %s', (svg) => {
    expect(() => validateMediaContent('svg', svg, 'utf-8')).toThrow();
    expect(() => validateMediaContent('svg', btoa(svg), 'base64')).toThrow();
  });

  it('admite un SVG normal', () => {
    expect(() =>
      validateMediaContent('svg', '<svg viewBox="0 0 1 1"><path d="M0 0h1"/></svg>', 'utf-8')
    ).not.toThrow();
  });
});

describe('CSRF', () => {
  const post = (origin: string) =>
    new Request('https://web.test/api/cms/publish', { method: 'POST', headers: { Origin: origin } });

  it('solo acepta el propio origen o los autorizados', () => {
    expect(() => verifyCsrfRequest(post('https://web.test'))).not.toThrow();
    expect(() => verifyCsrfRequest(post('https://mala.test'))).toThrow();
    expect(() => verifyCsrfRequest(post('https://otra.test'), ['https://otra.test'])).not.toThrow();
  });
});

describe('publicar', () => {
  const page = (blocks: unknown[]) => JSON.stringify({ slug: 'home', title: 'Inicio', blocks });
  const publish = async (operations: object[]) => {
    const adapter = new MemoryAdapter('local', { 'src/data/home.json': page([]) });
    const response = await handleCmsApiRequest(
      new Request('http://localhost/api/cms/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
        body: JSON.stringify({ commitMessage: '', operations }),
      }),
      { config, adapter }
    );
    return { status: response.status, adapter };
  };

  it('guarda contenido válido', async () => {
    const { status, adapter } = await publish([
      { action: 'upsert', path: 'src/data/home.json', content: page([text('a', 'Hola')]) },
    ]);
    expect(status).toBe(200);
    expect(adapter.published).toHaveLength(1);
  });

  it.each([
    ['JSON roto', { path: 'src/data/home.json', content: 'no es json' }],
    ['un bloque inventado', { path: 'src/data/home.json', content: page([{ ...text('a'), _type: 'inventado' }]) }],
    [
      'un enlace con código',
      {
        path: 'src/data/settings.json',
        content: JSON.stringify({ siteName: 'x', contact: { label: 'x', url: 'javascript:alert(1)' } }),
      },
    ],
    ['un archivo de código', { path: 'astro.config.mjs', content: 'x' }],
  ])('rechaza el lote entero si trae %s', async (_, operation) => {
    const { status, adapter } = await publish([
      { action: 'upsert', path: 'src/data/home.json', content: page([]) },
      { action: 'upsert', ...operation },
    ]);
    expect(status).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
    expect(adapter.published).toHaveLength(0);
  });

  it('avisa si el archivo cambió mientras tanto', async () => {
    const { status, adapter } = await publish([
      { action: 'upsert', path: 'src/data/home.json', content: page([]), expectedRev: 'vieja' },
    ]);
    expect(status).toBe(409);
    expect(adapter.published).toHaveLength(0);
  });
});

describe('worker externo', () => {
  const worker = createWorkerHandler(config, { allowedOrigins: ['https://cliente.test'] });
  const ask = (origin: string, method = 'GET') =>
    worker.fetch(
      new Request('https://worker.test/api/cms/schema', { method, headers: { Origin: origin } }),
      {}
    );

  it('solo da permiso CORS a las webs autorizadas', async () => {
    const allowed = async (origin: string) =>
      (await ask(origin, 'OPTIONS')).headers.get('access-control-allow-origin');
    expect(await allowed('https://cliente.test')).toBe('https://cliente.test');
    expect(await allowed('https://mala.test')).toBeNull();
    expect((await ask('https://cliente.test')).status).toBeGreaterThanOrEqual(400);
  });
});
