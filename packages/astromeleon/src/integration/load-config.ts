import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeAdmin, validateCmsConfig } from '../config.js';
import type { BlockSchema, CmsConfig, CmsExtension } from '../types.js';

/** Carpeta de la web con todo lo que solo lee el plugin. Desinstalarlo no la toca. */
export const CMS_DIR = 'src/cms';

const CANDIDATES = [CMS_DIR, '.'].flatMap((dir) =>
  ['ts', 'mts', 'mjs', 'js'].map((extension) => `${dir}/cms.config.${extension}`)
);

export function findConfigPath(rootDir: string, explicitPath?: string): string | null {
  return (
    (explicitPath ? [explicitPath] : CANDIDATES)
      .map((file) => resolve(rootDir, file))
      .find((file) => existsSync(file)) ?? null
  );
}

type ViteModule = Pick<typeof import('vite'), 'loadConfigFromFile'>;

/** Usa el Vite de Astro: el paquete no obliga a instalar otro. */
async function importProjectVite(rootDir: string): Promise<ViteModule> {
  const fromProject = createRequire(join(rootDir, 'package.json'));
  const vitePath = createRequire(fromProject.resolve('astro/package.json')).resolve('vite');
  return (await import(pathToFileURL(vitePath).href)) as ViteModule;
}

export interface LoadedConfig {
  config: CmsConfig;
  path: string;
  /** Archivos locales evaluados, para reiniciar el servidor si cambian. */
  dependencies: string[];
}

function listModules(rootDir: string, dir: string, pattern: RegExp): Array<[string, string]> {
  const absolute = resolve(rootDir, CMS_DIR, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('_') && pattern.test(entry.name))
    .map((entry): [string, string] => [
      entry.name.replace(pattern, ''),
      join(absolute, entry.name),
    ])
    .sort(([a], [b]) => a.localeCompare(b));
}

const toRepoPath = (rootDir: string, file: string) =>
  relative(rootDir, file).replace(/\\/g, '/');

/**
 * Evalúa la config en Node y le suma lo que haya en `src/cms/`:
 *
 *   blocks/<tipo>.cms.ts      → defineBlock()
 *   extensions/<id>.cms.ts    → defineExtension()
 *   widgets/<id>.ts           → defineWidget(), se carga en el navegador
 *   panels/<id>.ts            → definePanel(), se carga en el navegador
 *   admin.css                 → estilos del panel
 */
export async function loadCmsConfig(rootDir: string, configPath: string): Promise<LoadedConfig> {
  const vite = await importProjectVite(rootDir);
  const dependencies = new Set<string>([configPath]);

  const evaluate = async <T>(file: string, expected: string): Promise<T> => {
    const loaded = await vite
      .loadConfigFromFile({ command: 'serve', mode: 'development' }, file, dirname(file), 'silent')
      .catch((err: unknown) => {
        throw new Error(
          `[astromeleon] No se pudo cargar ${toRepoPath(rootDir, file)}: ${err instanceof Error ? err.message : String(err)}`
        );
      });
    for (const dependency of loaded?.dependencies ?? []) {
      dependencies.add(resolve(dirname(file), dependency));
    }
    dependencies.add(file);
    if (!loaded || Object.keys(loaded.config).length === 0) {
      throw new Error(
        `[astromeleon] ${toRepoPath(rootDir, file)} debe exportar por defecto ${expected}.`
      );
    }
    return loaded.config as unknown as T;
  };

  const own = await evaluate<CmsConfig>(configPath, 'defineCmsConfig({...})');
  const discoveredBlocks: Record<string, BlockSchema> = {};
  for (const [type, file] of listModules(rootDir, 'blocks', /\.cms\.(ts|mts|mjs|js)$/)) {
    discoveredBlocks[type] = await evaluate<BlockSchema>(file, 'defineBlock({...})');
  }
  const extensions: CmsExtension[] = [];
  for (const [, file] of listModules(rootDir, 'extensions', /\.cms\.(ts|mts|mjs|js)$/)) {
    extensions.push(await evaluate<CmsExtension>(file, 'defineExtension({...})'));
  }

  const moduleMap = (dir: string) =>
    Object.fromEntries(
      listModules(rootDir, dir, /(?<!\.d)\.(ts|tsx|js|mjs|jsx)$/).map(([id, file]) => [
        id,
        toRepoPath(rootDir, file),
      ])
    );
  const css = `${CMS_DIR}/admin.css`;

  const merge = (key: 'globals' | 'blocks' | 'pages' | 'collections') =>
    Object.assign({}, ...extensions.map((extension) => extension[key] ?? {}));

  const config: CmsConfig = {
    ...own,
    globals: { ...merge('globals'), ...own.globals },
    pages: { ...merge('pages'), ...own.pages },
    collections: { ...merge('collections'), ...own.collections },
    blocks: { ...merge('blocks'), ...own.blocks, ...discoveredBlocks },
    admin: [
      ...extensions.map((extension) => extension.admin),
      {
        widgets: moduleMap('widgets'),
        panels: moduleMap('panels'),
        ...(existsSync(resolve(rootDir, css)) ? { css } : {}),
      },
      own.admin,
    ].reduce<NonNullable<CmsConfig['admin']>>(mergeAdmin, {}),
  };
  validateCmsConfig(config);

  return {
    config: JSON.parse(JSON.stringify(config)) as CmsConfig,
    path: configPath,
    dependencies: [...dependencies].filter((file) => !file.includes('node_modules')),
  };
}
