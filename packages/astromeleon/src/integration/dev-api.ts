import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { errorResponse, handleCmsApiRequest } from '../server/router.js';
import { createStorageAdapter, readRuntimeEnv } from '../server/runtime.js';
import type { CmsConfig } from '../types.js';

async function toRequest(incoming: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined && !name.startsWith(':')) {
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
  }
  const secure = 'encrypted' in incoming.socket && incoming.socket.encrypted === true;
  const host = incoming.headers.host ?? incoming.headers[':authority'] ?? 'localhost';
  const url = new URL(incoming.url ?? '/', `${secure ? 'https' : 'http'}://${String(host)}`);
  const method = incoming.method ?? 'GET';
  if (method === 'GET' || method === 'HEAD') return new Request(url, { method, headers });
  const chunks: Uint8Array[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Uint8Array);
  return new Request(url, { method, headers, body: Buffer.concat(chunks) });
}

/**
 * En `astro dev` la API se atiende en Node. Algunos adaptadores (Cloudflare) ejecutan las rutas en
 * su propio motor, que no ve el disco, y el panel no podría leer ni guardar el contenido.
 */
export function createDevApiPlugin(options: {
  rootDir: string;
  config: CmsConfig;
  apiPrefix: string;
}): Plugin {
  const { rootDir, config, apiPrefix } = options;
  return {
    name: 'astromeleon:dev-api',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((incoming, outgoing, next) => {
        if (!incoming.url?.startsWith(`${apiPrefix}/`)) return next();
        const respond = async (): Promise<Response> => {
          try {
            const request = await toRequest(incoming);
            const env = await readRuntimeEnv(undefined, true);
            const adapter = await createStorageAdapter(env, { rootDir });
            return await handleCmsApiRequest(request, { config, adapter, env, apiPrefix });
          } catch (err: unknown) {
            return errorResponse(err);
          }
        };
        respond()
          .then(async (response) => {
            outgoing.statusCode = response.status;
            response.headers.forEach((value, name) => {
              if (name !== 'set-cookie') outgoing.setHeader(name, value);
            });
            const cookies = response.headers.getSetCookie();
            if (cookies.length > 0) outgoing.setHeader('set-cookie', cookies);
            outgoing.end(Buffer.from(await response.arrayBuffer()));
          })
          .catch(next);
      });
    },
  };
}
