import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { resolvePaths } from '../paths.js';
import type { CmsConfig } from '../types.js';
import { comparePageRoutes, parsePageRoute, type PageRoute } from './page-routes.js';

const PREFIX = 'virtual:astromeleon/';

export interface VirtualModulesOptions {
  rootDir: string;
  pagesDir: string;
  config: CmsConfig;
  paths: ReturnType<typeof resolvePaths>;
}

const toPosix = (file: string) => file.replace(/\\/g, '/');

function collectPageRoutes(pagesDir: string): PageRoute[] {
  const base = toPosix(pagesDir).replace(/\/+$/, '');
  if (!existsSync(pagesDir)) return [];
  return readdirSync(pagesDir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.astro'))
    .map((entry) => parsePageRoute(toPosix(join(entry.parentPath, entry.name)), base))
    .filter((route): route is PageRoute => route !== null)
    .sort(comparePageRoutes);
}

/** JavaScript y CSS del panel ya compilados. */
const ASSETS = {
  adminJsBundle: './admin-ui/assets/admin.js',
  adminCssBundle: './admin-ui/assets/admin.css',
  previewBridgeJsBundle: './preview/bridge.js',
};
const assetFile = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Genera los módulos internos del plugin a partir de la config ya evaluada. */
export function createVirtualModulesPlugin(options: VirtualModulesOptions) {
  const { rootDir, config } = options;
  // Los especificadores de las extensiones pueden ser rutas del proyecto o paquetes.
  const importPath = (specifier: string) => {
    const local = resolve(rootDir, specifier.replace(/^\/+/, ''));
    return JSON.stringify(existsSync(local) ? toPosix(local) : specifier);
  };

  const modules: Record<string, () => string> = {
    config: () => `export default ${JSON.stringify(config)};`,

    runtime: () =>
      [
        `export const projectRootDir = ${JSON.stringify(toPosix(rootDir))};`,
        ...Object.entries(options.paths).map(
          ([name, path]) => `export const ${name} = ${JSON.stringify(path)};`
        ),
      ].join('\n'),

    'page-routes': () => `export default ${JSON.stringify(collectPageRoutes(options.pagesDir))};`,

    // Las páginas de la web, importadas como componentes: el editor pinta la página real.
    pages: () =>
      `export default {\n${collectPageRoutes(options.pagesDir)
        .map((route) => `${JSON.stringify(route.file)}: () => import(${JSON.stringify(route.file)})`)
        .join(',\n')}\n};`,

    // Widgets, pantallas y estilos que aporta la web desde `src/cms/`.
    'admin-extensions': () => {
      const widgets = Object.entries(config.admin?.widgets ?? {});
      const panels = Object.entries(config.admin?.panels ?? {});
      const entries = (list: Array<[string, string]>, prefix: string) =>
        list.map(([id], index) => `${JSON.stringify(id)}: ${prefix}${index}`).join(', ');
      return [
        config.admin?.css ? `import ${importPath(config.admin.css)};` : '',
        ...widgets.map(([, path], index) => `import W${index} from ${importPath(path)};`),
        ...panels.map(([, path], index) => `import P${index} from ${importPath(path)};`),
        `window.__ASTROMELEON_EXTENSIONS__ = {`,
        `  widgets: { ${entries(widgets, 'W')} },`,
        `  panels: { ${entries(panels, 'P')} },`,
        `};`,
        // Publicar cambia archivos y Astro recarga las páginas abiertas; el panel no lo necesita.
        `import.meta.hot?.on('vite:beforeFullReload', () =>`,
        `  Date.now() - (window.__ASTROMELEON_PUBLISHED_AT__ ?? 0) < 4000 ? new Promise(() => {}) : undefined`,
        `);`,
      ].join('\n');
    },

    'admin-assets': () =>
      Object.entries(ASSETS)
        .map(([name, path]) => {
          const file = assetFile(path);
          const code = existsSync(file) ? readFileSync(file, 'utf-8') : '';
          if (!code) throw new Error(`[astromeleon] Falta ${file}: compila el paquete con "pnpm build".`);
          return `export const ${name} = ${JSON.stringify(code)};`;
        })
        .join('\n'),
  };

  return {
    name: 'astromeleon:virtual-modules',
    resolveId(id: string): string | undefined {
      return id.startsWith(PREFIX) && id.slice(PREFIX.length) in modules ? `\0${id}` : undefined;
    },
    load(this: { addWatchFile(id: string): void }, id: string): string | undefined {
      if (!id.startsWith(`\0${PREFIX}`)) return undefined;
      const name = id.slice(PREFIX.length + 1);
      if (name === 'admin-assets') {
        Object.values(ASSETS).forEach((path) => this.addWatchFile(assetFile(path)));
      }
      return modules[name]?.();
    },
    // Recompilar el panel se ve al recargar, sin reiniciar el servidor.
    hotUpdate(this: HotUpdateContext, { file }: HotUpdateOptions): void {
      if (this.environment.name === 'client') return;
      if (Object.values(ASSETS).some((path) => toPosix(assetFile(path)) === toPosix(file))) {
        refreshVirtualModule(this, `\0${PREFIX}admin-assets`);
      }
    },
  };
}

interface HotUpdateContext {
  environment: {
    name: string;
    moduleGraph: {
      getModuleById(id: string): { id: string | null } | undefined;
      invalidateModule(module: { id: string | null }): void;
    };
    hot: { send(payload: { type: 'full-reload' }): void };
  };
}
interface HotUpdateOptions {
  file: string;
  server: { ws: { send(event: string, data?: unknown): void } };
}

/** Evento de desarrollo: cambió un contenido y la web abierta debe recargarse. */
export const CONTENT_EVENT = 'astromeleon:content';

/**
 * Vite solo relaciona un archivo con el módulo de su mismo nombre; los virtuales que salen de él
 * hay que invalidarlos a mano. Devuelve si había alguno.
 */
function refreshVirtualModule(context: HotUpdateContext, id: string): boolean {
  const { moduleGraph, hot } = context.environment;
  const module = moduleGraph.getModuleById(id);
  if (!module) return false;
  moduleGraph.invalidateModule(module);
  hot.send({ type: 'full-reload' });
  return true;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set(
  'default class function var let const new delete in if else for while do switch case break continue return this typeof void with yield await enum export import extends super static try catch finally throw null true false instanceof debugger implements interface package private protected public arguments eval'.split(
    ' '
  )
);

/**
 * Hace que los JSON gestionados por el CMS sean conscientes de los borradores. Solo en el
 * servidor: la web los importa con un `import` normal y sin el plugin funcionan igual.
 */
export function createLiveJsonPlugin(rootDir: string, config: CmsConfig) {
  const files = new Set(
    [...Object.values(config.globals), ...Object.values(config.pages)].map((item) => item.path)
  );
  const directories = [
    ...(config.dynamicPages ? [config.dynamicPages.directory] : []),
    ...Object.values(config.collections)
      .filter((collection) => collection.format === 'json')
      .map((collection) => collection.directory),
  ].map((directory) => `${directory.replace(/\/+$/, '')}/`);
  const helper = toPosix(fileURLToPath(new URL('./content/live-json.js', import.meta.url)));

  const isManaged = (file: string) => {
    const path = toPosix(relative(rootDir, file));
    return (
      files.has(path) ||
      directories.some(
        (directory) => path.startsWith(directory) && !path.slice(directory.length).includes('/')
      )
    );
  };
  // Vite trata cualquier id terminado en ".json" como JSON; con otro final es un módulo normal.
  const LIVE_PREFIX = '\0astromeleon-json:';

  return {
    name: 'astromeleon:live-json',
    enforce: 'pre' as const,
    async resolveId(
      this: {
        environment?: { config?: { consumer?: string } };
        resolve(
          source: string,
          importer: string | undefined,
          options: { skipSelf: boolean }
        ): Promise<{ id: string } | null>;
      },
      source: string,
      importer: string | undefined,
      options?: { ssr?: boolean }
    ): Promise<string | undefined> {
      if (!source.endsWith('.json')) return undefined;
      const consumer = this.environment?.config?.consumer;
      if (consumer ? consumer !== 'server' : !options?.ssr) return undefined;
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      return resolved && isManaged(resolved.id) ? `${LIVE_PREFIX}${resolved.id}.mjs` : undefined;
    },
    load(this: { addWatchFile(id: string): void }, id: string): string | undefined {
      if (!id.startsWith(LIVE_PREFIX)) return undefined;
      const file = id.slice(LIVE_PREFIX.length, -'.mjs'.length);
      this.addWatchFile(file);
      const data: unknown = JSON.parse(readFileSync(file, 'utf-8'));
      const named =
        data && typeof data === 'object' && !Array.isArray(data)
          ? Object.keys(data).filter((key) => IDENTIFIER.test(key) && !RESERVED.has(key))
          : [];
      return [
        `import { liveJson } from ${JSON.stringify(helper)};`,
        `const data = ${JSON.stringify(data)};`,
        `export default liveJson(${JSON.stringify(toPosix(relative(rootDir, file)))}, data);`,
        ...named.map((key, index) => `const _${index} = data[${JSON.stringify(key)}];`),
        named.length > 0
          ? `export { ${named.map((key, index) => `_${index} as ${key}`).join(', ')} };`
          : '',
      ].join('\n');
    },
    hotUpdate(this: HotUpdateContext, { file, server }: HotUpdateOptions): void {
      if (this.environment.name === 'client' || !file.endsWith('.json') || !isManaged(file)) return;
      if (refreshVirtualModule(this, `${LIVE_PREFIX}${toPosix(file)}.mjs`)) {
        server.ws.send(CONTENT_EVENT);
      }
    },
  };
}
