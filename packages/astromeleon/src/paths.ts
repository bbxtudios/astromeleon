import type { CmsConfig } from './types.js';

export const DEFAULT_ADMIN_PATH = '/admin';

/** Uno o más tramos con letras, números, `.`, `_`, `~` o `-`. La raíz no vale: es la portada. */
export const ADMIN_PATH = /^(\/[A-Za-z0-9][\w.~-]*)+$/;

export const normalizeAdminPath = (path: string) => `/${path.trim().replace(/^\/+|\/+$/g, '')}`;

/** Direcciones del panel con la base de la web. La API cuelga de él: nada delata dónde está. */
export function resolvePaths(config: CmsConfig, base: string) {
  const basePath = base.replace(/\/+$/, '');
  const adminPath = `${basePath}${config.adminPath ?? DEFAULT_ADMIN_PATH}`;
  return { basePath, adminPath, apiPath: `${adminPath}/_api` };
}
