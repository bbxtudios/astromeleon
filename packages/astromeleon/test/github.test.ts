import { describe, expect, it } from 'vitest';
import { GitHubAdapter } from '../src/server/adapters/github.js';

type Handler = (method: string, path: string, body: unknown) => [number, unknown];

function create(handler: Handler, extra: { rootDir?: string } = {}) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const adapter = new GitHubAdapter({
    token: 't',
    owner: 'ana',
    repo: 'web',
    ...extra,
    fetch: async (input, init) => {
      const path = String(input).replace('https://api.github.com/repos/ana/web', '');
      const method = init?.method ?? 'GET';
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      const [status, data] = handler(method, path, body);
      return new Response(JSON.stringify(data), { status });
    },
  });
  return { adapter, calls };
}

const git: Handler = (method, path) => {
  if (path === '/git/ref/heads/main') return [200, { object: { sha: 'padre' } }];
  if (path === '/git/commits/padre') return [200, { tree: { sha: 'arbol' } }];
  if (path === '/git/blobs') return [201, { sha: 'blob' }];
  if (path === '/git/trees') return [201, { sha: 'arbol2' }];
  if (path === '/git/commits') return [201, { sha: 'nuevo', html_url: 'https://github.test/c' }];
  if (method === 'PATCH') return [200, {}];
  return [404, { message: 'no' }];
};

describe('GitHub', () => {
  it('lee tildes y emojis, y devuelve null si el archivo no existe', async () => {
    const json = '{"t":"Añadir 🧗"}';
    const content = Buffer.from(json).toString('base64').replace(/(.{10})/g, '$1\n');
    const file = { type: 'file', name: 'a.json', path: 'src/a.json', size: 1, sha: 's' };
    const { adapter } = create((_, path) =>
      path.startsWith('/contents/src/a.json')
        ? [200, { ...file, content, encoding: 'base64' }]
        : [404, { message: 'Not Found' }]
    );
    expect((await adapter.readFile('src/a.json'))?.content).toBe(json);
    expect(await adapter.readFile('src/b.json')).toBeNull();
  });

  it('publica todo en un solo commit, sin forzar la rama', async () => {
    const { adapter, calls } = create(git, { rootDir: 'apps/web' });
    const result = await adapter.publishBatch(
      [
        { action: 'upsert', path: 'src/a.json', content: '{}' },
        { action: 'upsert', path: 'public/b.png', content: 'AAAA', encoding: 'base64' },
        { action: 'delete', path: 'src/c.json' },
      ],
      'Cambios'
    );
    expect(result.commitSha).toBe('nuevo');
    expect(calls.filter((call) => call.path === '/git/commits')).toHaveLength(1);
    const tree = calls.find((call) => call.path === '/git/trees')?.body as {
      base_tree: string;
      tree: Array<{ path: string; sha: string | null }>;
    };
    expect(tree.base_tree).toBe('arbol');
    expect(tree.tree.map(({ path, sha }) => [path, sha])).toEqual([
      ['apps/web/src/a.json', 'blob'],
      ['apps/web/public/b.png', 'blob'],
      ['apps/web/src/c.json', null],
    ]);
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { sha: 'nuevo', force: false } });
  });

  it.each([
    [422, 409, 'CONFLICT'],
    [401, 502, 'GITHUB_AUTH'],
    [500, 502, 'GITHUB_ERROR'],
  ])('traduce un %i de GitHub', async (status, statusCode, code) => {
    const { adapter } = create((method, path, body) =>
      method === 'PATCH' ? [status, { message: 'x' }] : git(method, path, body)
    );
    await expect(
      adapter.publishBatch([{ action: 'upsert', path: 'a.json', content: '{}' }], 'x')
    ).rejects.toMatchObject({ statusCode, code });
  });
});
