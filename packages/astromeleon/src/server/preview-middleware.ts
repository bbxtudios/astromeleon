import type { MiddlewareHandler } from 'astro';
import cmsConfig from 'virtual:astromeleon/config';
import pageRoutes from 'virtual:astromeleon/page-routes';
import { basePath, projectRootDir } from 'virtual:astromeleon/runtime';
import { runWithDrafts } from '../content/live-json.js';
import { matchPageRoute } from '../integration/page-routes.js';
import { getSession } from './auth.js';
import { createStorageAdapter, readRuntimeEnv } from './runtime.js';
import { verifyCsrfRequest } from './security.js';

const RENDER_PATH = `${basePath}${cmsConfig.adminPath ?? '/admin'}/_render`;

interface RenderRequest {
  /** Ruta de la web que se edita, sin `base`. */
  path: string;
  /** Archivo JSON → contenido en borrador. */
  drafts?: Record<string, string>;
}

function fail(status: number, code: string, message: string): Response {
  return Response.json({ ok: false, error: { code, message } }, { status });
}

/**
 * Pinta una página real de la web con el contenido en borrador del panel. La petición llega a
 * `render.astro`, que importa el archivo de `src/pages` como un componente más; aquí se hace
 * pasar la URL y los parámetros por los de la página original.
 */
export const onRequest: MiddlewareHandler = async (context, next) => {
  if (context.url.pathname.replace(/\/$/, '') !== RENDER_PATH) return next();
  if (context.request.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'Usa POST.');

  try {
    verifyCsrfRequest(context.request);
  } catch {
    return fail(403, 'CSRF_REJECTED', 'Origen no autorizado.');
  }

  const isDev = import.meta.env.DEV;
  const env = await readRuntimeEnv(context.locals, isDev);
  if (!isDev && !(await getSession(context.request, env)).authenticated) {
    return fail(401, 'UNAUTHORIZED', 'La sesión ha caducado.');
  }

  const payload = (await context.request.json().catch(() => null)) as RenderRequest | null;
  if (typeof payload?.path !== 'string' || !payload.path.startsWith('/')) {
    return fail(400, 'INVALID_PAYLOAD', 'Falta la ruta de la página.');
  }
  const match = matchPageRoute(pageRoutes, payload.path);
  if (!match) return fail(404, 'PAGE_NOT_FOUND', `Ninguna página pinta "${payload.path}".`);

  const drafts = new Map(
    Object.entries(payload.drafts ?? {}).filter(([, content]) => typeof content === 'string')
  );
  if (!isDev) {
    // El servidor lleva el contenido del último despliegue; GitHub puede tener uno más nuevo.
    const adapter = await createStorageAdapter(env, { rootDir: projectRootDir, cacheMs: 20_000 });
    const paths = [
      ...Object.values(cmsConfig.globals).map((item) => item.path),
      ...Object.values(cmsConfig.pages)
        .filter((page) => page.previewPath === payload.path)
        .map((page) => page.path),
    ].filter((path) => path.endsWith('.json') && !drafts.has(path));
    await Promise.all(
      paths.map(async (path) => {
        const file = await adapter.readFile(path).catch(() => null);
        if (file) drafts.set(path, file.content);
      })
    );
  }

  // `params` y `url` son los objetos que Astro entrega a todos los componentes de esta petición.
  for (const key of Object.keys(context.params)) delete context.params[key];
  Object.assign(context.params, match.params);
  context.url.pathname = `${basePath}${payload.path}`;
  context.url.search = '';
  (context.locals as Record<string, unknown>).astromeleonRender = match;

  return runWithDrafts(drafts, async () => {
    const response = await next();
    if (response.status >= 300) {
      return fail(409, 'NOT_RENDERABLE', `La página respondió ${response.status}.`);
    }
    // Astro emite el HTML por partes: se consume aquí para que todo lea los borradores.
    return new Response(await response.text(), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  });
};
