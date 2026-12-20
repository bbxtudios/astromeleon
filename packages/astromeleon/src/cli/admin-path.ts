import { existsSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CMS_DIR, findConfigPath } from '../integration/load-config.js';
import { ADMIN_PATH, DEFAULT_ADMIN_PATH, normalizeAdminPath } from '../paths.js';
import { CliError, listFiles, openProject, read, toPosix } from './project.js';

/** Sin letras ni cifras que se confundan al dictarla: l/1, o/0, i. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Dirección al azar de 8 caracteres. */
export function randomAdminPath(): string {
  let path = '/';
  while (path.length < 9) {
    const [byte = 255] = crypto.getRandomValues(new Uint8Array(1));
    // Descartar el resto mantiene todos los caracteres igual de probables.
    if (byte < ALPHABET.length * 8) path += ALPHABET[byte % ALPHABET.length];
  }
  return path;
}

/** Traduce lo que escribe la persona: una dirección o `auto`. */
export function parseAdminPath(root: string, value: string): string {
  if (value === 'auto') return randomAdminPath();
  // Git Bash en Windows convierte "/gestion" en "C:/Program Files/Git/gestion".
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    throw new CliError('La terminal ha cambiado la dirección por una carpeta: escríbela sin la barra, por ejemplo "gestion".');
  }
  const path = normalizeAdminPath(value);
  if (!ADMIN_PATH.test(path)) {
    throw new CliError('Usa una dirección como "gestion": letras, números, guiones o puntos, y no la raíz.');
  }
  const taken = [
    ...['astro', 'md', 'mdx', 'html', 'ts', 'js'].flatMap((ext) => [`src/pages${path}.${ext}`, `src/pages${path}/index.${ext}`]),
    `public${path}`,
  ].find((file) => existsSync(join(root, file)));
  if (taken) throw new CliError(`La web ya usa ${path} (${taken}). Elige otra dirección.`);
  return path;
}

const PROPERTY = /^((?:(?!\/\/|\/?\*)[^\n])*?\badminPath\s*:\s*)(['"`])([^'"`\n]*)\2/m;

export const readAdminPath = (source: string) =>
  normalizeAdminPath(PROPERTY.exec(source)?.[3] ?? DEFAULT_ADMIN_PATH);

/** Escribe `adminPath` en la config. Devuelve null si no sabe dónde. */
export function writeAdminPath(source: string, path: string): string | null {
  if (PROPERTY.test(source)) return source.replace(PROPERTY, (_, before: string) => `${before}'${path}'`);
  if (/^(?!\s*(?:\/\/|\*)).*\badminPath\b/m.test(source)) return null;
  return /defineCmsConfig\(\s*\{/.test(source)
    ? source.replace(/defineCmsConfig\(\s*\{/, (match) => `${match}\n  adminPath: '${path}',`)
    : null;
}

/** Busca una dirección suelta: `/admin` sí, `astromeleon/admin` o `/administracion` no. */
export const mentionOf = (path: string) =>
  new RegExp(`(?:(?<![\\w.~-])|(?<=https?://[\\w.:-]+))${path.replace(/[.]/g, '\\.')}(?![\\w~-]|\\.\\w)`);

const TEXT = /\.(astro|[cm]?[jt]sx?|vue|svelte|mdx?|json|jsonc|html|css|txt|xml|toml|ya?ml)$|^_(headers|redirects)$/;

/** Cambia la dirección del panel. Devuelve la nueva y lo que sigue nombrando la anterior. */
export function changeAdminPath(root: string, value: string): { path: string; config: string; mentions: string[] } {
  openProject(root);
  const file = findConfigPath(root);
  if (!file) throw new CliError(`Falta ${CMS_DIR}/cms.config.ts. Créalo con "npx astromeleon init".`);
  const config = toPosix(relative(root, file));
  const source = read(root, config);
  const previous = readAdminPath(source);
  const path = value !== 'auto' && normalizeAdminPath(value) === previous ? previous : parseAdminPath(root, value);
  const next = writeAdminPath(source, path);
  if (next === null) throw new CliError(`No sé cambiar ${config}: pon a mano adminPath: '${path}'.`);
  if (next !== source) writeFileSync(file, next);

  const mention = mentionOf(previous);
  const mentions =
    path === previous
      ? []
      : listFiles(root, '.', TEXT).filter(
          (name) =>
            !name.startsWith('.') &&
            !/(^|\/)(package-lock\.json|pnpm-lock\.yaml)$/.test(name) &&
            (name.startsWith(`src/pages${previous}/`) || mention.test(read(root, name)))
        );
  return { path, config, mentions };
}
