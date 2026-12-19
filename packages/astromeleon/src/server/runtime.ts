import type { CmsEnv, StorageAdapter } from '../types.js';
import { GitHubAdapter } from './adapters/github.js';

const ENV_KEYS = [
  'CMS_ADMIN_EMAIL',
  'CMS_ADMIN_PASSWORD',
  'CMS_SESSION_SECRET',
  'CMS_GITHUB_TOKEN',
  'CMS_GITHUB_OWNER',
  'CMS_GITHUB_REPO',
  'CMS_GITHUB_BRANCH',
  'CMS_GITHUB_ROOT',
] as const;

type EnvSource = Readonly<Record<string, unknown>> | undefined;

/** Toma solo las variables CMS_* de cada origen; el último que la define gana. */
export function pickCmsEnv(...sources: EnvSource[]): CmsEnv {
  const env: CmsEnv = {};
  for (const source of sources) {
    for (const key of ENV_KEYS) {
      const value = source?.[key];
      if (typeof value === 'string' && value !== '') env[key] = value;
    }
  }
  return env;
}

/** Lee el entorno en Node, Vercel, Netlify y Cloudflare, sin atarse a ninguno. */
export async function readRuntimeEnv(locals: unknown, isDev: boolean): Promise<CmsEnv> {
  const processEnv = (globalThis as { process?: { env?: EnvSource } }).process?.env;

  // Los adaptadores de Cloudflare hasta Astro 5 exponen el entorno en `locals.runtime`.
  let localsEnv: EnvSource;
  try {
    localsEnv = (locals as { runtime?: { env?: EnvSource } } | undefined)?.runtime?.env;
  } catch {
    localsEnv = undefined; // En Astro 6+ acceder a `locals.runtime` lanza un error.
  }

  let workerEnv: EnvSource;
  if (!isDev && navigatorIsCloudflare()) {
    const specifier = 'cloudflare:workers';
    const module = (await import(/* @vite-ignore */ specifier).catch(() => null)) as {
      env?: EnvSource;
    } | null;
    workerEnv = module?.env;
  }
  return { ...pickCmsEnv(processEnv, localsEnv, workerEnv), DEV: isDev };
}

function navigatorIsCloudflare(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

export class StorageNotConfiguredError extends Error {
  public readonly statusCode = 503;
  public readonly code = 'STORAGE_NOT_CONFIGURED';
}

/** En desarrollo escribe en disco; en producción, en GitHub. */
export async function createStorageAdapter(
  env: CmsEnv,
  options: { rootDir?: string; cacheMs?: number } = {}
): Promise<StorageAdapter> {
  if (env.DEV === true || env.DEV === 'true') {
    const { LocalFsAdapter } = await import('./adapters/local-fs.js');
    return new LocalFsAdapter(options.rootDir);
  }
  const { CMS_GITHUB_TOKEN: token, CMS_GITHUB_OWNER: owner, CMS_GITHUB_REPO: repo } = env;
  if (!token || !owner || !repo) {
    throw new StorageNotConfiguredError(
      'Faltan CMS_GITHUB_TOKEN, CMS_GITHUB_OWNER o CMS_GITHUB_REPO en el servidor.'
    );
  }
  return new GitHubAdapter({
    token,
    owner,
    repo,
    ...(env.CMS_GITHUB_BRANCH ? { branch: env.CMS_GITHUB_BRANCH } : {}),
    ...(env.CMS_GITHUB_ROOT ? { rootDir: env.CMS_GITHUB_ROOT } : {}),
    ...(options.cacheMs ? { cacheMs: options.cacheMs } : {}),
  });
}

/** Huella de un texto para detectar que el archivo cambió mientras se editaba. */
export async function computeRev(content: string | null): Promise<string> {
  if (content === null) return 'new';
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(content.replace(/\r\n/g, '\n'))
  );
  return Array.from(new Uint8Array(hash).slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}
