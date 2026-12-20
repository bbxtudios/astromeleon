import type {
  CmsConfig,
  FileChangeOperation,
  MediaAsset,
  PageData,
  PublishResult,
} from '../../types.js';

const root = document.getElementById('astromeleon-admin-root') as HTMLElement;
export const basePath = root.dataset.base ?? '';
export const adminPath = root.dataset.adminPath ?? '/admin';
const apiBase = (root.dataset.apiBase ?? `${adminPath}/_api`).replace(/\/+$/, '');
const isExternal = /^https?:\/\//.test(apiBase) && new URL(apiBase).origin !== location.origin;
const TOKEN_KEY = `astromeleon:token:${adminPath}`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let onUnauthorized: () => void = () => undefined;
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const token = isExternal ? sessionStorage.getItem(TOKEN_KEY) : null;
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(
      0,
      'OFFLINE',
      'No hay conexión con el servidor. Tus cambios siguen guardados en este navegador.'
    );
  }
  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string; details?: unknown } })
    | null;
  if (!response.ok || !payload) {
    const error = payload?.error;
    if (response.status === 401 && path !== '/auth/login') onUnauthorized();
    throw new ApiError(
      response.status,
      error?.code ?? `HTTP_${response.status}`,
      error?.message ??
        (response.status === 404
          ? 'Esta web no tiene servidor para el panel: falta un adaptador o "apiBaseUrl".'
          : `El servidor respondió con un error (${response.status}).`),
      error?.details
    );
  }
  return payload;
}

export interface Session {
  authenticated: boolean;
  email?: string;
  mode: 'local' | 'github';
  token?: string;
}

export interface ContentResponse {
  path: string;
  rev: string;
  previewPath?: string;
  data: PageData | Record<string, unknown>;
  body?: string;
}

export interface PageSummary {
  id: string;
  title: string;
  path: string;
  previewPath: string;
  published: boolean;
}

export interface EntrySummary {
  slug: string;
  path: string;
  data: Record<string, unknown>;
}

const query = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const api = {
  session: () => request<Session>('/auth/me'),
  async login(email: string, password: string): Promise<Session> {
    const session = await request<Session>('/auth/login', { email, password });
    if (session.token) sessionStorage.setItem(TOKEN_KEY, session.token);
    return session;
  },
  async logout(): Promise<void> {
    await request('/auth/logout', {});
    sessionStorage.removeItem(TOKEN_KEY);
  },
  schema: () => request<{ schema: CmsConfig }>('/schema').then((result) => result.schema),
  content: (type: 'page' | 'global' | 'collection', id: string, slug?: string) =>
    request<ContentResponse>(`/content?${query({ type, id, ...(slug ? { slug } : {}) })}`),
  pages: () => request<{ items: PageSummary[] }>('/pages').then((result) => result.items),
  entries: (id: string) =>
    request<{ items: EntrySummary[] }>(`/collection/list?${query({ id })}`).then((r) => r.items),
  media: () => request<{ items: MediaAsset[] }>('/media').then((result) => result.items),
  publish: (operations: FileChangeOperation[], commitMessage: string) =>
    request<{ result: PublishResult }>('/publish', { operations, commitMessage }).then(
      (response) => response.result
    ),
};

export type RenderResult = { html: string } | { error: string; fatal: boolean };

/** Pinta una página con borradores. Devuelve el HTML o el motivo por el que no se pudo. */
export async function renderPage(
  path: string,
  drafts: Record<string, string>,
  signal: AbortSignal
): Promise<RenderResult> {
  // Con la API en otro servidor no hay quien pinte páginas: se actualiza campo a campo.
  if (isExternal) return { error: '', fatal: true };
  const response = await fetch(`${adminPath}/_render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, drafts }),
    signal,
  });
  const text = await response.text();
  if (response.ok) return { html: text };
  if (response.status === 401) onUnauthorized();
  let message: string | undefined;
  try {
    message = (JSON.parse(text) as { error?: { message?: string } }).error?.message;
  } catch {
    message = /<title>([^<]+)<\/title>/.exec(text)?.[1];
  }
  return {
    error: message ?? `Error ${response.status}`,
    fatal: response.status === 404 || response.status === 409,
  };
}
