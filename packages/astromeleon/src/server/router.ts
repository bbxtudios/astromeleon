import { z } from 'zod';
import {
  buildFieldsRecordZodSchema,
  buildPageDataZodSchema,
  normalizeFieldsData,
  normalizePageData,
} from '../config.js';
import { parseFrontmatter } from '../content/markdown.js';
import {
  findPage,
  getCollectionItem,
  getCollectionItems,
  getGlobal,
  getPages,
  resolvePageFile,
} from '../content/reader.js';
import type { CmsConfig, CmsEnv, FileChangeOperation, StorageAdapter } from '../types.js';
import { buildLogoutCookie, getSession, login } from './auth.js';
import { computeRev } from './runtime.js';
import {
  assertSafeIdentifier,
  resolveAllowedCmsTarget,
  validateMediaContent,
  verifyCsrfRequest,
  type ResolvedCmsTarget,
} from './security.js';

export interface CmsRouterOptions {
  config: CmsConfig;
  adapter: StorageAdapter;
  env?: CmsEnv;
  apiPrefix?: string;
  /** Orígenes de otras webs autorizadas, cuando la API vive en un worker aparte. */
  allowedOrigins?: string[];
}

class HttpApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'HttpApiError';
  }
}

const publishRequestZodSchema = z.object({
  commitMessage: z
    .string()
    .trim()
    .max(200, 'El resumen no puede superar 200 caracteres.')
    .transform((value) => value || 'Actualización de contenido'),
  operations: z
    .array(
      z.object({
        action: z.enum(['upsert', 'delete']),
        path: z.string().min(1),
        content: z.string().optional(),
        encoding: z.enum(['utf-8', 'base64']).optional(),
        expectedRev: z.string().optional(),
      })
    )
    .min(1, 'No hay nada que publicar.')
    .max(250, 'Demasiados archivos a la vez (máximo 250).'),
});

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

/** Los errores propios llevan `statusCode` y `code`; el resto es un 500. */
export function errorResponse(err: unknown): Response {
  const known = err as { statusCode?: number; code?: string; message?: string; details?: unknown };
  if (err instanceof Error && typeof known.statusCode === 'number') {
    return jsonResponse(
      { ok: false, error: { code: known.code, message: known.message, details: known.details } },
      known.statusCode
    );
  }
  return jsonResponse(
    {
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: err instanceof Error ? err.message : 'Error inesperado.',
      },
    },
    500
  );
}

function assertValid(schema: z.ZodType, data: unknown, label: string): void {
  const result = schema.safeParse(data);
  if (result.success) return;
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  throw new HttpApiError(
    422,
    'SCHEMA_VALIDATION_FAILED',
    `${label}: ${issues[0]?.path ? `${issues[0].path} — ` : ''}${issues[0]?.message ?? 'datos no válidos'}`,
    issues
  );
}

function parseJson(content: string, label: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    throw new HttpApiError(400, 'INVALID_JSON', `${label}: JSON no válido.`);
  }
}

function validateUpsert(
  content: string,
  encoding: 'utf-8' | 'base64',
  target: ResolvedCmsTarget,
  config: CmsConfig
): void {
  if (target.kind === 'media') {
    validateMediaContent(target.ext, content, encoding);
    return;
  }
  if (encoding !== 'utf-8') {
    throw new HttpApiError(400, 'INVALID_ENCODING', `"${target.path}" debe enviarse como texto.`);
  }
  if (target.kind === 'page') {
    const label = config.pages[target.id]?.label ?? target.id;
    const page = normalizePageData(config, target.id, parseJson(content, label));
    assertValid(buildPageDataZodSchema(config, target.id), page, label);
    return;
  }
  const definition =
    target.kind === 'global' ? config.globals[target.id] : config.collections[target.id];
  if (!definition) return;
  const label =
    target.kind === 'collection' ? `${definition.label} · ${target.slug}` : definition.label;
  let data: unknown;
  if (target.path.endsWith('.json')) {
    data = parseJson(content, label);
  } else {
    try {
      data = parseFrontmatter(content).frontmatter;
    } catch (err: unknown) {
      throw new HttpApiError(
        400,
        'INVALID_FRONTMATTER',
        `${label}: ${err instanceof Error ? err.message : 'cabecera no válida'}`
      );
    }
  }
  assertValid(
    buildFieldsRecordZodSchema(definition.fields, config),
    normalizeFieldsData(definition.fields, data, config),
    label
  );
}

async function readRev(adapter: StorageAdapter, path: string): Promise<string> {
  return computeRev((await adapter.readFile(path))?.content ?? null);
}

/** Ruta pública de una página creada desde el panel. */
export function getDynamicPagePath(config: CmsConfig, slug: string): string {
  const prefix = (config.dynamicPages?.routePrefix ?? '/').replace(/\/+$/, '');
  return `${prefix}/${slug}`;
}

async function handleGetContent(
  url: URL,
  config: CmsConfig,
  adapter: StorageAdapter
): Promise<Response> {
  const type = url.searchParams.get('type');
  const id = assertSafeIdentifier(url.searchParams.get('id') ?? '', 'id');

  if (type === 'global') {
    const definition = config.globals[id];
    if (!definition) throw new HttpApiError(404, 'NOT_FOUND', `No existe "${id}".`);
    const [data, rev] = await Promise.all([
      getGlobal(config, id, adapter),
      readRev(adapter, definition.path),
    ]);
    return jsonResponse({ type, id, path: definition.path, rev, data });
  }

  if (type === 'page') {
    const path = resolvePageFile(config, id);
    const declared = config.pages[id];
    if (!path) throw new HttpApiError(404, 'NOT_FOUND', `No existe la página "${id}".`);
    const [page, rev] = await Promise.all([
      findPage(config, id, adapter),
      readRev(adapter, path),
    ]);
    if (!page && !declared) {
      throw new HttpApiError(404, 'NOT_FOUND', `No existe la página "${id}".`);
    }
    return jsonResponse({
      type,
      id,
      path,
      rev,
      previewPath: declared?.previewPath ?? getDynamicPagePath(config, id),
      data: page ?? normalizePageData(config, id, {}),
    });
  }

  if (type === 'collection') {
    const slug = assertSafeIdentifier(url.searchParams.get('slug') ?? '', 'slug');
    if (!config.collections[id]) {
      throw new HttpApiError(404, 'NOT_FOUND', `No existe la colección "${id}".`);
    }
    const entry = await getCollectionItem(config, id, slug, adapter);
    if (!entry) throw new HttpApiError(404, 'NOT_FOUND', `No existe la entrada "${slug}".`);
    return jsonResponse({
      type,
      id,
      slug: entry.slug,
      path: entry.filePath,
      rev: await readRev(adapter, entry.filePath),
      data: entry.data,
      body: entry.body,
    });
  }

  throw new HttpApiError(400, 'INVALID_QUERY', 'type debe ser "global", "page" o "collection".');
}

async function handlePublish(
  request: Request,
  config: CmsConfig,
  adapter: StorageAdapter
): Promise<Response> {
  const payload = publishRequestZodSchema.safeParse(await request.json().catch(() => null));
  if (!payload.success) {
    throw new HttpApiError(
      400,
      'INVALID_PUBLISH_PAYLOAD',
      payload.error.issues[0]?.message ?? 'Petición no válida.',
      payload.error.issues
    );
  }

  const operations: FileChangeOperation[] = [];
  const conflicts: string[] = [];
  for (const operation of payload.data.operations) {
    const target = resolveAllowedCmsTarget(operation.path, config, operation.action);
    if (
      operation.expectedRev !== undefined &&
      (await readRev(adapter, target.path)) !== operation.expectedRev
    ) {
      conflicts.push(target.path);
      continue;
    }
    if (operation.action === 'delete') {
      operations.push({ action: 'delete', path: target.path });
      continue;
    }
    const content = operation.content;
    if (typeof content !== 'string') {
      throw new HttpApiError(400, 'MISSING_CONTENT', `"${target.path}" no trae contenido.`);
    }
    const encoding = operation.encoding ?? 'utf-8';
    validateUpsert(content, encoding, target, config);
    operations.push({ action: 'upsert', path: target.path, content, encoding });
  }

  if (conflicts.length > 0) {
    throw new HttpApiError(
      409,
      'STALE_CONTENT',
      'Este contenido cambió en la web mientras lo editabas.',
      conflicts
    );
  }
  const result = await adapter.publishBatch(operations, payload.data.commitMessage);
  return jsonResponse({ ok: true, result });
}

/** Handler HTTP estándar (`Request` → `Response`), válido en Astro y en Cloudflare Workers. */
export async function handleCmsApiRequest(
  request: Request,
  options: CmsRouterOptions
): Promise<Response> {
  const { config, adapter } = options;
  const env = options.env ?? {};
  const url = new URL(request.url);
  const prefix = (options.apiPrefix ?? '/api/cms').replace(/\/+$/, '');
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname;
  const route = `${request.method.toUpperCase()} /${path.replace(/^\/+|\/+$/g, '')}`;
  const isLocal = adapter.mode === 'local';

  try {
    verifyCsrfRequest(request, options.allowedOrigins);

    const session = isLocal
      ? { authenticated: true, email: 'desarrollo local' }
      : await getSession(request, env);

    switch (route) {
      case 'GET /auth/me':
        return jsonResponse({ ...session, mode: adapter.mode });
      case 'POST /auth/login': {
        if (isLocal) return jsonResponse({ ok: true, ...session, mode: adapter.mode });
        const result = await login(request, env);
        const isCrossOrigin = Boolean(options.allowedOrigins?.length);
        return jsonResponse(
          {
            ok: true,
            authenticated: true,
            email: result.email,
            mode: adapter.mode,
            // Los navegadores bloquean cookies de terceros: el worker externo usa Bearer.
            ...(isCrossOrigin ? { token: result.token } : {}),
          },
          200,
          { 'Set-Cookie': result.cookie }
        );
      }
      case 'POST /auth/logout':
        return jsonResponse({ ok: true, authenticated: false }, 200, {
          'Set-Cookie': buildLogoutCookie(request),
        });
    }

    if (!session.authenticated) {
      throw new HttpApiError(401, 'UNAUTHORIZED', 'Tu sesión ha caducado. Vuelve a entrar.');
    }

    switch (route) {
      case 'GET /schema':
        return jsonResponse({ mode: adapter.mode, schema: config });
      case 'GET /content':
        return await handleGetContent(url, config, adapter);
      case 'GET /pages': {
        const pages = await getPages(config, adapter);
        return jsonResponse({
          items: pages.map((page) => ({
            id: page.slug,
            title: page.title,
            path: resolvePageFile(config, page.slug),
            previewPath: getDynamicPagePath(config, page.slug),
            published: page.published !== false,
          })),
        });
      }
      case 'GET /collection/list': {
        const id = assertSafeIdentifier(url.searchParams.get('id') ?? '', 'id');
        if (!config.collections[id]) {
          throw new HttpApiError(404, 'NOT_FOUND', `No existe la colección "${id}".`);
        }
        const entries = await getCollectionItems(config, id, adapter);
        return jsonResponse({
          id,
          items: entries.map((entry) => ({
            slug: entry.slug,
            path: entry.filePath,
            data: entry.data,
          })),
        });
      }
      case 'GET /media':
        return jsonResponse({
          items: await adapter.listMedia(config.mediaDir, config.mediaPublicPath),
        });
      case 'POST /publish':
        return await handlePublish(request, config, adapter);
    }
    throw new HttpApiError(404, 'ENDPOINT_NOT_FOUND', `Ruta desconocida: ${route}`);
  } catch (err: unknown) {
    return errorResponse(err);
  }
}
