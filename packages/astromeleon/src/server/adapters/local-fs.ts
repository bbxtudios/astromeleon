import {
  ALLOWED_MEDIA_MIME_BY_EXT,
  CmsSecurityError,
  normalizeRepoPath,
} from '../security.js';
import type {
  FileChangeOperation,
  MediaAsset,
  PublishResult,
  StorageAdapter,
  StoredFile,
} from './types.js';

const TEXT_EXTENSIONS = new Set([
  'json',
  'md',
  'mdx',
  'svg',
  'txt',
  'yaml',
  'yml',
]);

function isTextFilePath(cleanPath: string): boolean {
  const dotIdx = cleanPath.lastIndexOf('.');
  if (dotIdx === -1) {
    return true;
  }
  const ext = cleanPath.slice(dotIdx + 1).toLowerCase();
  return TEXT_EXTENSIONS.has(ext);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Adaptador de almacenamiento en sistema de archivos local.
 * Diseñado exclusivamente para `astro dev`; aísla `node:fs` y `node:path` mediante imports dinámicos.
 */
export class LocalFsAdapter implements StorageAdapter {
  public readonly mode = 'local' as const;
  private readonly explicitRootDir?: string;

  constructor(rootDir?: string) {
    this.explicitRootDir = rootDir;
  }

  private async resolveInsideRoot(repoRelativePath: string): Promise<{
    cleanPath: string;
    absolutePath: string;
  }> {
    const cleanPath = normalizeRepoPath(repoRelativePath);
    const pathMod = await import('node:path');

    const baseRoot =
      this.explicitRootDir ??
      (typeof process !== 'undefined' && typeof process.cwd === 'function'
        ? process.cwd()
        : '');

    if (!baseRoot) {
      throw new Error('LocalFsAdapter requiere un entorno Node.js con acceso al directorio raíz.');
    }

    const resolvedRoot = pathMod.resolve(baseRoot);
    const absolutePath = pathMod.resolve(resolvedRoot, cleanPath);
    const relative = pathMod.relative(resolvedRoot, absolutePath);

    if (relative.startsWith('..') || pathMod.isAbsolute(relative)) {
      throw new CmsSecurityError(
        403,
        'FORBIDDEN_PATH',
        `Intento de acceso fuera de la raíz del proyecto bloqueado: "${repoRelativePath}"`
      );
    }

    return { cleanPath, absolutePath };
  }

  public async readFile(filePath: string): Promise<StoredFile | null> {
    const { cleanPath, absolutePath } = await this.resolveInsideRoot(filePath);
    const fs = await import('node:fs/promises');

    try {
      if (isTextFilePath(cleanPath)) {
        const content = await fs.readFile(absolutePath, 'utf-8');
        return {
          path: cleanPath,
          content,
          encoding: 'utf-8',
        };
      }

      const buffer = await fs.readFile(absolutePath);
      const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      return {
        path: cleanPath,
        content: uint8ArrayToBase64(bytes),
        encoding: 'base64',
      };
    } catch (err: unknown) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'ENOENT'
      ) {
        return null;
      }
      throw err;
    }
  }

  public async listFiles(directory: string): Promise<string[]> {
    const { cleanPath, absolutePath } = await this.resolveInsideRoot(directory);
    const fs = await import('node:fs/promises');

    try {
      const entries = await fs.readdir(absolutePath, { withFileTypes: true });
      return entries
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map((entry) => `${cleanPath}/${entry.name}`)
        .sort((a, b) => a.localeCompare(b));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'ENOENT'
      ) {
        return [];
      }
      throw err;
    }
  }

  public async listMedia(mediaDir: string, publicPrefix: string): Promise<MediaAsset[]> {
    const { cleanPath, absolutePath } = await this.resolveInsideRoot(mediaDir);
    const [fs, pathMod] = await Promise.all([
      import('node:fs/promises'),
      import('node:path'),
    ]);

    const normalizedPublicPrefix = `/${publicPrefix.replace(/^\/+|\/+$/g, '')}`;

    try {
      const entries = await fs.readdir(absolutePath, { withFileTypes: true });
      const assets: MediaAsset[] = [];

      for (const entry of entries) {
        if (!entry.isFile() || entry.name.startsWith('.')) {
          continue;
        }
        const dotIdx = entry.name.lastIndexOf('.');
        const ext = dotIdx > 0 ? entry.name.slice(dotIdx + 1).toLowerCase() : '';
        if (!ALLOWED_MEDIA_MIME_BY_EXT[ext]) {
          continue;
        }

        const fullFilePath = pathMod.join(absolutePath, entry.name);
        const stat = await fs.stat(fullFilePath);

        assets.push({
          name: entry.name,
          path: `${cleanPath}/${entry.name}`,
          publicUrl: `${normalizedPublicPrefix}/${entry.name}`,
          size: stat.size,
        });
      }

      return assets.sort((a, b) => a.name.localeCompare(b.name));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'ENOENT'
      ) {
        return [];
      }
      throw err;
    }
  }

  public async publishBatch(
    operations: FileChangeOperation[],
    _commitMessage: string
  ): Promise<PublishResult> {
    const [fs, pathMod] = await Promise.all([
      import('node:fs/promises'),
      import('node:path'),
    ]);

    let updatedCount = 0;

    for (const op of operations) {
      const { absolutePath } = await this.resolveInsideRoot(op.path);

      if (op.action === 'upsert') {
        if (typeof op.content !== 'string') {
          throw new Error(`La operación upsert para "${op.path}" requiere contenido.`);
        }

        await fs.mkdir(pathMod.dirname(absolutePath), { recursive: true });

        if (op.encoding === 'base64') {
          const bytes = base64ToUint8Array(op.content);
          await fs.writeFile(absolutePath, bytes);
        } else {
          await fs.writeFile(absolutePath, op.content, 'utf-8');
        }
        updatedCount++;
      } else if (op.action === 'delete') {
        try {
          await fs.unlink(absolutePath);
          updatedCount++;
        } catch (err: unknown) {
          if (
            !(
              err &&
              typeof err === 'object' &&
              'code' in err &&
              (err as { code?: string }).code === 'ENOENT'
            )
          ) {
            throw err;
          }
        }
      }
    }

    return {
      filesUpdated: updatedCount,
      timestamp: new Date().toISOString(),
      mode: 'local',
    };
  }
}
