import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defineCmsConfig, fields } from '../src/config.js';
import { createDevApiPlugin } from '../src/integration/dev-api.js';

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

describe('API de desarrollo', () => {
  let root = '';
  let server: Server;
  let origin = '';

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'astromeleon-'));
    await mkdir(join(root, 'src/data'), { recursive: true });
    await writeFile(join(root, 'src/data/datos.json'), '{"telefono":"600"}');
    const config = defineCmsConfig({
      siteName: 'Prueba',
      globals: {
        datos: {
          label: 'Datos',
          path: 'src/data/datos.json',
          fields: { telefono: fields.text({ label: 'Teléfono' }) },
        },
      },
      pages: {},
    });
    const middlewares: Middleware[] = [];
    const plugin = createDevApiPlugin({ rootDir: root, config, apiPrefix: '/api/cms' });
    (plugin.configureServer as unknown as (server: unknown) => void)({
      middlewares: { use: (middleware: Middleware) => middlewares.push(middleware) },
    });
    server = createServer((req, res) => middlewares[0]?.(req, res, () => res.writeHead(404).end('web')));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((done) => server.close(done));
    await rm(root, { recursive: true, force: true });
  });

  it('lee del disco, sin depender del motor del adaptador', async () => {
    const response = await fetch(`${origin}/api/cms/content?type=global&id=datos`);
    expect(await response.json()).toMatchObject({ data: { telefono: '600' } });
  });

  it('guarda en el disco', async () => {
    const response = await fetch(`${origin}/api/cms/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({
        commitMessage: 'Prueba',
        operations: [{ action: 'upsert', path: 'src/data/datos.json', content: '{"telefono":"ñ 700"}' }],
      }),
    });
    expect(response.status).toBe(200);
    expect(JSON.parse(await readFile(join(root, 'src/data/datos.json'), 'utf8'))).toEqual({
      telefono: 'ñ 700',
    });
  });

  it('deja pasar el resto de la web', async () => {
    expect(await (await fetch(`${origin}/api/otra`)).text()).toBe('web');
  });
});
