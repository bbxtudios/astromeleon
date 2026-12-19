import type { CmsConfig } from '../types.js';

export type SecurityErrorCode =
  | 'FORBIDDEN_PATH'
  | 'INVALID_MEDIA_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSAFE_SVG_CONTENT'
  | 'CSRF_REJECTED';

export class CmsSecurityError extends Error {
  public readonly statusCode: number;
  public readonly code: SecurityErrorCode;

  constructor(statusCode: number, code: SecurityErrorCode, message: string) {
    super(message);
    this.name = 'CmsSecurityError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const ALLOWED_MEDIA_MIME_BY_EXT: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
};

const MAX_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB

export type ResolvedCmsTarget =
  | { kind: 'global'; id: string; path: string }
  | { kind: 'page'; id: string; path: string }
  | { kind: 'collection'; id: string; slug: string; ext: string; path: string }
  | { kind: 'media'; fileName: string; ext: string; mimeType: string; path: string };

/**
 * Normaliza una ruta relativa al repositorio y bloquea cualquier intento de path traversal (`..`),
 * rutas absolutas, letras de unidad de Windows o caracteres de control.
 */
export function normalizeRepoPath(rawPath: string): string {
  if (typeof rawPath !== 'string') {
    throw new CmsSecurityError(403, 'FORBIDDEN_PATH', 'La ruta proporcionada no es válida.');
  }

  let decoded = rawPath.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    throw new CmsSecurityError(403, 'FORBIDDEN_PATH', 'Codificación de ruta inválida.');
  }

  if (
    decoded.length === 0 ||
    decoded.includes('\0') ||
    decoded.startsWith('/') ||
    decoded.startsWith('\\') ||
    /^[a-zA-Z]:/.test(decoded) ||
    /[<>:"|?*]/.test(decoded)
  ) {
    throw new CmsSecurityError(
      403,
      'FORBIDDEN_PATH',
      `Ruta bloqueada por política de seguridad: "${rawPath}"`
    );
  }

  const normalized = decoded.replace(/\\/g, '/');
  if (normalized.includes('//')) {
    throw new CmsSecurityError(
      403,
      'FORBIDDEN_PATH',
      `Ruta malformada no permitida: "${rawPath}"`
    );
  }

  const segments = normalized.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new CmsSecurityError(
        403,
        'FORBIDDEN_PATH',
        `Intento de path traversal bloqueado: "${rawPath}"`
      );
    }
  }

  return segments.join('/');
}

/**
 * Valida un identificador o slug de parámetro URL (`id`, `slug`) contra inyección de rutas.
 */
export function assertSafeIdentifier(value: string, label = 'identificador'): string {
  if (!value || !/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new CmsSecurityError(
      403,
      'FORBIDDEN_PATH',
      `El ${label} "${value}" contiene caracteres no permitidos.`
    );
  }
  return value;
}

/**
 * Verifica que una ruta pertenezca estrictamente a los archivos o directorios declarados en `cms.config.ts`.
 */
export function resolveAllowedCmsTarget(
  rawPath: string,
  config: CmsConfig,
  operation: 'read' | 'upsert' | 'delete'
): ResolvedCmsTarget {
  const cleanPath = normalizeRepoPath(rawPath);

  // 1. Globals declarados
  for (const [id, globalDef] of Object.entries(config.globals)) {
    const allowedPath = normalizeRepoPath(globalDef.path);
    if (cleanPath === allowedPath) {
      if (operation === 'delete') {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `No está permitido eliminar el archivo global "${cleanPath}".`
        );
      }
      return { kind: 'global', id, path: cleanPath };
    }
  }

  // 2. Pages declaradas
  for (const [id, pageDef] of Object.entries(config.pages)) {
    const allowedPath = normalizeRepoPath(pageDef.path);
    if (cleanPath === allowedPath) {
      if (operation === 'delete') {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `No está permitido eliminar el archivo de página "${cleanPath}".`
        );
      }
      return { kind: 'page', id, path: cleanPath };
    }
  }

  // Páginas creadas desde el panel
  if (config.dynamicPages) {
    const dirPrefix = `${normalizeRepoPath(config.dynamicPages.directory)}/`;
    const slug = /^([a-zA-Z0-9_-]+)\.json$/.exec(
      cleanPath.startsWith(dirPrefix) ? cleanPath.slice(dirPrefix.length) : ''
    )?.[1];
    if (slug) {
      if (config.pages[slug]) {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `"${slug}" ya es una página fija de la web.`
        );
      }
      return { kind: 'page', id: slug, path: cleanPath };
    }
  }

  // 3. Directorios de Colecciones declaradas
  for (const [id, colDef] of Object.entries(config.collections)) {
    const dirPrefix = `${normalizeRepoPath(colDef.directory)}/`;
    if (cleanPath.startsWith(dirPrefix)) {
      const remainder = cleanPath.slice(dirPrefix.length);
      if (remainder.includes('/')) {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `No se permiten subdirectorios anidados dentro de la colección "${id}".`
        );
      }
      const dotIdx = remainder.lastIndexOf('.');
      if (dotIdx <= 0) {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `Archivo sin extensión válida en la colección "${id}".`
        );
      }
      const slug = remainder.slice(0, dotIdx);
      const ext = remainder.slice(dotIdx + 1).toLowerCase();
      assertSafeIdentifier(slug, 'slug');

      const validExt =
        colDef.format === 'mdx' ? ext === 'mdx' || ext === 'md' : ext === colDef.format;
      if (!validExt) {
        throw new CmsSecurityError(
          403,
          'FORBIDDEN_PATH',
          `Extensión ".${ext}" no permitida en la colección "${id}" (formato esperado: ${colDef.format}).`
        );
      }

      return { kind: 'collection', id, slug, ext, path: cleanPath };
    }
  }

  // 4. Directorio de Medios (`mediaDir`)
  const mediaPrefix = `${normalizeRepoPath(config.mediaDir)}/`;
  if (cleanPath.startsWith(mediaPrefix)) {
    const fileName = cleanPath.slice(mediaPrefix.length);
    if (fileName.includes('/') || !/^[a-zA-Z0-9._-]+$/.test(fileName) || fileName.startsWith('.')) {
      throw new CmsSecurityError(
        403,
        'FORBIDDEN_PATH',
        `Nombre de archivo multimedia no permitido: "${fileName}".`
      );
    }
    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx > 0 ? fileName.slice(dotIdx + 1).toLowerCase() : '';
    const mimeType = ALLOWED_MEDIA_MIME_BY_EXT[ext];
    if (!mimeType) {
      throw new CmsSecurityError(
        415,
        'INVALID_MEDIA_TYPE',
        `Tipo de archivo ".${ext}" no permitido en la biblioteca de medios.`
      );
    }
    return { kind: 'media', fileName, ext, mimeType, path: cleanPath };
  }

  throw new CmsSecurityError(
    403,
    'FORBIDDEN_PATH',
    `Acceso denegado: la ruta "${cleanPath}" está fuera de las ubicaciones autorizadas en cms.config.ts.`
  );
}

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const sanitized = base64.replace(/\s+/g, '');
  const binary = atob(sanitized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Valida tamaño y seguridad del contenido binario/texto al subir un archivo multimedia.
 */
export function validateMediaContent(
  ext: string,
  content: string,
  encoding: 'utf-8' | 'base64'
): void {
  const mimeType = ALLOWED_MEDIA_MIME_BY_EXT[ext.toLowerCase()];
  if (!mimeType) {
    throw new CmsSecurityError(
      415,
      'INVALID_MEDIA_TYPE',
      `Extensión multimedia ".${ext}" no soportada.`
    );
  }

  let byteLength: number;
  let svgText: string | null = null;

  if (encoding === 'base64') {
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64ToUint8Array(content);
    } catch {
      throw new CmsSecurityError(400, 'INVALID_MEDIA_TYPE', 'Contenido Base64 inválido.');
    }
    byteLength = bytes.byteLength;
    if (ext.toLowerCase() === 'svg') {
      svgText = new TextDecoder('utf-8').decode(bytes);
    }
  } else {
    byteLength = new TextEncoder().encode(content).byteLength;
    if (ext.toLowerCase() === 'svg') {
      svgText = content;
    }
  }

  if (byteLength > MAX_MEDIA_BYTES) {
    throw new CmsSecurityError(
      413,
      'PAYLOAD_TOO_LARGE',
      `El archivo supera el límite máximo permitido de 20 MB.`
    );
  }

  if (svgText !== null) {
    const dangerousSvgPattern =
      /<\s*script\b|javascript\s*:|[\s"'/]on[a-z]+\s*=|<\s*foreignObject\b|<\s*iframe\b|<!ENTITY|href\s*=\s*["'][^"']*&#/i;
    if (dangerousSvgPattern.test(svgText)) {
      throw new CmsSecurityError(
        400,
        'UNSAFE_SVG_CONTENT',
        'El archivo SVG contiene scripts o atributos ejecutables no permitidos.'
      );
    }
  }
}

/**
 * Verifica protección CSRF en peticiones mutadoras (`POST`, `PUT`, `PATCH`, `DELETE`) usando Web Standards.
 */
export function verifyCsrfRequest(request: Request, allowedOrigins?: string[]): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }

  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  const hostHeader = forwardedHost ?? request.headers.get('host') ?? requestUrl.host;

  const trustedHosts = new Set<string>([requestUrl.host.toLowerCase(), hostHeader.toLowerCase()]);
  if (allowedOrigins) {
    for (const origin of allowedOrigins) {
      try {
        trustedHosts.add(new URL(origin).host.toLowerCase());
      } catch {
        // Ignorar entradas malformadas en configuración opcional
      }
    }
  }

  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');

  if (originHeader) {
    let originHost: string;
    try {
      originHost = new URL(originHeader).host.toLowerCase();
    } catch {
      throw new CmsSecurityError(403, 'CSRF_REJECTED', 'Cabecera Origin inválida.');
    }
    if (!trustedHosts.has(originHost)) {
      throw new CmsSecurityError(
        403,
        'CSRF_REJECTED',
        `Petición bloqueada por protección CSRF (origen "${originHeader}" no autorizado).`
      );
    }
    return;
  }

  if (refererHeader) {
    let refererHost: string;
    try {
      refererHost = new URL(refererHeader).host.toLowerCase();
    } catch {
      throw new CmsSecurityError(403, 'CSRF_REJECTED', 'Cabecera Referer inválida.');
    }
    if (!trustedHosts.has(refererHost)) {
      throw new CmsSecurityError(
        403,
        'CSRF_REJECTED',
        `Petición bloqueada por protección CSRF (referer no autorizado).`
      );
    }
  }
}
