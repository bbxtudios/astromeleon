import type {
  FileChangeOperation,
  MediaAsset,
  PublishResult,
  StorageAdapter,
  StoredFile,
} from './types.js';
import { ALLOWED_MEDIA_MIME_BY_EXT, normalizeRepoPath } from '../security.js';

export class GitHubApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code:
      | 'GITHUB_AUTH'
      | 'GITHUB_NOT_FOUND'
      | 'GITHUB_RATE_LIMIT'
      | 'CONFLICT'
      | 'GITHUB_ERROR',
    message: string
  ) {
    super(message);
    this.name = 'GitHubApiError';
  }
}

export interface GitHubAdapterOptions {
  token: string;
  owner: string;
  repo: string;
  branch?: string;
  /** Subcarpeta del proyecto dentro del repositorio. */
  rootDir?: string;
  /** Reutiliza lecturas durante este tiempo. Solo para vistas previas, nunca al publicar. */
  cacheMs?: number;
  fetch?: typeof fetch;
}

interface ContentsFile {
  type: string;
  name: string;
  path: string;
  size: number;
  sha: string;
  content?: string;
  encoding?: string;
  download_url?: string | null;
}

const BINARY_EXTENSIONS = new Set(
  Object.keys(ALLOWED_MEDIA_MIME_BY_EXT).filter((extension) => extension !== 'svg')
);

const readCache = new Map<string, { expires: number; value: Promise<unknown> }>();

function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64.replace(/\s+/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/** Guarda en GitHub con la API Git Data: un lote de cambios es un único commit. */
export class GitHubAdapter implements StorageAdapter {
  public readonly mode = 'github' as const;
  private readonly branch: string;
  private readonly rootPrefix: string;
  private readonly repoUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: GitHubAdapterOptions) {
    this.branch = options.branch || 'main';
    this.rootPrefix = options.rootDir ? `${normalizeRepoPath(options.rootDir)}/` : '';
    this.repoUrl = `https://api.github.com/repos/${encodeURIComponent(options.owner)}/${encodeURIComponent(options.repo)}`;
    // `fetch` sin enlazar falla en Workers ("Illegal invocation").
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  private async request<T>(path: string, init?: { method: string; body: unknown }): Promise<T> {
    const response = await this.fetchImpl(`${this.repoUrl}${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.options.token}`,
        'User-Agent': 'astromeleon',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init ? { body: JSON.stringify(init.body) } : {}),
    });
    if (response.ok) return (await response.json()) as T;

    const detail = ((await response.json().catch(() => ({}))) as { message?: string }).message;
    if (response.status === 404) {
      throw new GitHubApiError(404, 'GITHUB_NOT_FOUND', detail ?? 'No encontrado en GitHub.');
    }
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    ) {
      throw new GitHubApiError(
        429,
        'GITHUB_RATE_LIMIT',
        'GitHub ha limitado las peticiones. Espera unos minutos y vuelve a intentarlo.'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new GitHubApiError(
        502,
        'GITHUB_AUTH',
        'GitHub rechaza el token: revisa que siga vigente y tenga permiso "Contents: Read and write".'
      );
    }
    throw new GitHubApiError(
      response.status === 409 || response.status === 422 ? 409 : 502,
      response.status === 409 || response.status === 422 ? 'CONFLICT' : 'GITHUB_ERROR',
      detail ?? `GitHub respondió ${response.status}.`
    );
  }

  private async getContents<T>(repoPath: string): Promise<T | null> {
    const fullPath = `${this.rootPrefix}${normalizeRepoPath(repoPath)}`;
    const url = `/contents/${fullPath.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(this.branch)}`;
    const load = () =>
      this.request<T>(url).catch((err: unknown) => {
        if (err instanceof GitHubApiError && err.code === 'GITHUB_NOT_FOUND') return null;
        throw err;
      });
    if (!this.options.cacheMs) return load();

    const key = `${this.repoUrl}${url}`;
    const cached = readCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value as Promise<T | null>;
    const value = load();
    readCache.set(key, { expires: Date.now() + this.options.cacheMs, value });
    value.catch(() => readCache.delete(key));
    return value;
  }

  public async readFile(path: string): Promise<StoredFile | null> {
    const file = await this.getContents<ContentsFile>(path);
    if (!file || Array.isArray(file) || file.type !== 'file') return null;
    let base64 = file.content ?? '';
    if (file.encoding !== 'base64') {
      // Por encima de 1 MB, la API de contenidos no incluye el cuerpo.
      base64 = (await this.request<{ content: string }>(`/git/blobs/${file.sha}`)).content;
    }
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    return BINARY_EXTENSIONS.has(extension)
      ? { path, content: base64.replace(/\s+/g, ''), encoding: 'base64', sha: file.sha }
      : { path, content: decodeBase64Utf8(base64), encoding: 'utf-8', sha: file.sha };
  }

  private async listDirectory(directory: string): Promise<ContentsFile[]> {
    const entries = await this.getContents<ContentsFile[] | ContentsFile>(directory);
    return Array.isArray(entries)
      ? entries.filter((entry) => entry.type === 'file' && !entry.name.startsWith('.'))
      : [];
  }

  public async listFiles(directory: string): Promise<string[]> {
    const base = normalizeRepoPath(directory);
    return (await this.listDirectory(directory))
      .map((entry) => `${base}/${entry.name}`)
      .sort((a, b) => a.localeCompare(b));
  }

  public async listMedia(mediaDir: string, publicPrefix: string): Promise<MediaAsset[]> {
    const base = normalizeRepoPath(mediaDir);
    const prefix = `/${publicPrefix.replace(/^\/+|\/+$/g, '')}`;
    return (await this.listDirectory(mediaDir))
      .filter((entry) => {
        const extension = entry.name.slice(entry.name.lastIndexOf('.') + 1).toLowerCase();
        return Boolean(ALLOWED_MEDIA_MIME_BY_EXT[extension]);
      })
      .map((entry) => ({
        name: entry.name,
        path: `${base}/${entry.name}`,
        publicUrl: `${prefix}/${entry.name}`,
        // Recién publicada, la imagen existe en GitHub pero aún no en la web desplegada.
        ...(entry.download_url ? { previewUrl: entry.download_url } : {}),
        size: entry.size,
        sha: entry.sha,
      }));
  }

  public async publishBatch(
    operations: FileChangeOperation[],
    commitMessage: string
  ): Promise<PublishResult> {
    const branchRef = this.branch.split('/').map(encodeURIComponent).join('/');
    const ref = await this.request<{ object: { sha: string } }>(`/git/ref/heads/${branchRef}`);
    const parentSha = ref.object.sha;
    const parent = await this.request<{ tree: { sha: string } }>(`/git/commits/${parentSha}`);

    const tree = await Promise.all(
      operations.map(async (operation) => {
        const entry = {
          path: `${this.rootPrefix}${normalizeRepoPath(operation.path)}`,
          mode: '100644',
          type: 'blob',
        };
        if (operation.action === 'delete') return { ...entry, sha: null };
        const blob = await this.request<{ sha: string }>('/git/blobs', {
          method: 'POST',
          body: { content: operation.content ?? '', encoding: operation.encoding ?? 'utf-8' },
        });
        return { ...entry, sha: blob.sha };
      })
    );

    const newTree = await this.request<{ sha: string }>('/git/trees', {
      method: 'POST',
      body: { base_tree: parent.tree.sha, tree },
    });
    const commit = await this.request<{ sha: string; html_url?: string }>('/git/commits', {
      method: 'POST',
      body: { message: commitMessage, tree: newTree.sha, parents: [parentSha] },
    });
    try {
      await this.request(`/git/refs/heads/${branchRef}`, {
        method: 'PATCH',
        body: { sha: commit.sha, force: false },
      });
    } catch (err: unknown) {
      if (err instanceof GitHubApiError && err.code === 'CONFLICT') {
        throw new GitHubApiError(
          409,
          'CONFLICT',
          'Alguien ha publicado justo ahora. Tus cambios siguen aquí: vuelve a pulsar Publicar.'
        );
      }
      throw err;
    }
    readCache.clear();
    return {
      commitSha: commit.sha,
      ...(commit.html_url ? { commitUrl: commit.html_url } : {}),
      filesUpdated: operations.length,
      timestamp: new Date().toISOString(),
      mode: 'github',
    };
  }
}
