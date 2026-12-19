import type { CmsConfig, CmsEnv } from '../types.js';
import { errorResponse, handleCmsApiRequest } from './router.js';
import { createStorageAdapter, pickCmsEnv } from './runtime.js';

export interface WorkerHandlerOptions {
  /** Orígenes de las webs que usan este worker: ['https://cliente.com']. */
  allowedOrigins: string[];
  /** Por defecto '/api/cms'. */
  apiPrefix?: string;
}

/**
 * API del CMS como Cloudflare Worker independiente, para webs 100 % estáticas:
 *
 *   export default createWorkerHandler(cmsConfig, { allowedOrigins: ['https://cliente.com'] });
 */
export function createWorkerHandler(config: CmsConfig, options: WorkerHandlerOptions) {
  const allowed = new Set(options.allowedOrigins.map((origin) => new URL(origin).origin));

  return {
    async fetch(request: Request, rawEnv: Record<string, unknown>): Promise<Response> {
      const origin = request.headers.get('origin') ?? '';
      const cors: Record<string, string> = allowed.has(origin)
        ? {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Max-Age': '86400',
            Vary: 'Origin',
          }
        : {};
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

      const env: CmsEnv = pickCmsEnv(rawEnv);
      let response: Response;
      try {
        response = await handleCmsApiRequest(request, {
          config,
          adapter: await createStorageAdapter(env),
          env,
          apiPrefix: options.apiPrefix ?? '/api/cms',
          allowedOrigins: [...allowed],
        });
      } catch (err: unknown) {
        response = errorResponse(err);
      }
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(cors)) headers.set(name, value);
      return new Response(response.body, { status: response.status, headers });
    },
  };
}
