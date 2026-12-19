import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export interface Project {
  root: string;
  dependencies: Record<string, string>;
  /** Ruta de `astro.config.*`, relativa a la raíz. */
  astroConfig: string | null;
}

export class CliError extends Error {}

export function openProject(root: string): Project {
  const manifest = join(root, 'package.json');
  if (!existsSync(manifest)) {
    throw new CliError(`No hay package.json en ${root}. Ejecuta el comando en la raíz de la web.`);
  }
  const data = JSON.parse(readFileSync(manifest, 'utf-8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const dependencies = { ...data.dependencies, ...data.devDependencies };
  if (!dependencies.astro) throw new CliError('Esta carpeta no es un proyecto Astro.');
  const astroConfig =
    ['mjs', 'ts', 'mts', 'js'].map((ext) => `astro.config.${ext}`).find((file) => existsSync(join(root, file))) ??
    null;
  return { root, dependencies, astroConfig };
}

export const toPosix = (path: string) => path.replace(/\\/g, '/');

const IGNORED = new Set(['node_modules', 'dist', '.astro', '.git']);

/** Archivos del proyecto, relativos a la raíz y con '/'. */
export function listFiles(root: string, dir: string, pattern: RegExp): string[] {
  const absolute = resolve(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const path = join(absolute, entry.name);
    if (entry.isDirectory()) return IGNORED.has(entry.name) ? [] : listFiles(root, path, pattern);
    return pattern.test(entry.name) ? [toPosix(relative(root, path))] : [];
  });
}

export const read = (root: string, file: string) => readFileSync(resolve(root, file), 'utf-8');
