import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { validateCmsConfig } from '../config.js';
import { DEFAULT_ADMIN_PATH, resolvePaths } from '../paths.js';
import type { CmsConfig } from '../types.js';
import { createDevApiPlugin } from './dev-api.js';
import { CMS_DIR, findConfigPath, loadCmsConfig } from './load-config.js';
import { createSitemapCleaner } from './sitemap.js';
import { CONTENT_EVENT, createLiveJsonPlugin, createVirtualModulesPlugin } from './vite-plugin.js';

export interface AstromeleonIntegrationOptions {
  /** Config en línea. Lo habitual es `src/cms/cms.config.ts`. */
  config?: CmsConfig;
  configPath?: string;
  /** Fuerza o impide que se inyecten la API y la vista previa. Por defecto se detecta. */
  injectApiRoute?: 'auto' | boolean;
}

export default function astromeleon(options: AstromeleonIntegrationOptions = {}): AstroIntegration {
  return {
    name: 'astromeleon',
    hooks: {
      'astro:config:setup': async ({
        config: astroConfig,
        command,
        updateConfig,
        injectRoute,
        injectScript,
        addMiddleware,
        addWatchFile,
        logger,
      }) => {
        const rootDir = fileURLToPath(astroConfig.root);
        let config: CmsConfig;
        if (options.config) {
          validateCmsConfig(options.config);
          config = options.config;
        } else {
          const configPath = findConfigPath(rootDir, options.configPath);
          if (!configPath) {
            throw new Error(
              `[astromeleon] Falta ${CMS_DIR}/cms.config.ts. Créalo con "npx astromeleon init".`
            );
          }
          addWatchFile(configPath);
          const loaded = await loadCmsConfig(rootDir, configPath);
          config = loaded.config;
          loaded.dependencies.forEach((file) => addWatchFile(file));
        }

        const injectApi = options.injectApiRoute ?? 'auto';
        const hasServer =
          injectApi === true ||
          (injectApi === 'auto' && (command !== 'build' || Boolean(astroConfig.adapter)));

        const paths = resolvePaths(config, astroConfig.base);

        updateConfig({
          integrations: [createSitemapCleaner(paths.adminPath)],
          vite: {
            plugins: [
              createVirtualModulesPlugin({
                rootDir,
                pagesDir: fileURLToPath(new URL('./pages', astroConfig.srcDir)),
                config,
                paths,
              }),
              createLiveJsonPlugin(rootDir, config),
              ...(hasServer
                ? [
                    createDevApiPlugin({
                      rootDir,
                      config,
                      apiPrefix: paths.apiPath,
                    }),
                  ]
                : []),
              {
                // Añadir un bloque, widget o pantalla es crear un archivo: se detecta sin reiniciar a mano.
                name: 'astromeleon:discover',
                apply: 'serve',
                configureServer(server) {
                  const watched = resolve(rootDir, CMS_DIR).replace(/\\/g, '/');
                  const restart = (file: string) => {
                    const path = file.replace(/\\/g, '/');
                    if (
                      path.startsWith(`${watched}/`) &&
                      /\/(blocks|extensions)\/[^/]+\.cms\.\w+$|\/(widgets|panels)\/[^/]+$|\/admin\.css$/.test(
                        path
                      )
                    ) {
                      void server.restart();
                    }
                  };
                  server.watcher.on('add', restart).on('unlink', restart);
                },
              },
            ],
            ssr: { noExternal: ['astromeleon'] },
          },
        });

        const adminPath = config.adminPath ?? DEFAULT_ADMIN_PATH;
        const route = (file: string) => new URL(`./server/routes/${file}`, import.meta.url);

        injectRoute({ pattern: adminPath, entrypoint: route('admin.astro'), prerender: true });
        for (const [asset, file] of [
          ['admin.js', 'admin-script.js'],
          ['admin.css', 'admin-styles.js'],
          ['preview-bridge.js', 'preview-bridge-script.js'],
        ] as const) {
          injectRoute({
            pattern: `${adminPath}/_assets/${asset}`,
            entrypoint: route(file),
            prerender: true,
          });
        }

        if (command === 'dev') {
          const panel = JSON.stringify(paths.adminPath);
          injectScript(
            'page',
            `import.meta.hot?.on(${JSON.stringify(CONTENT_EVENT)},()=>{if(!location.pathname.startsWith(${panel})&&!location.search.includes('cms_preview=1'))location.reload()})`
          );
        }

        if (hasServer) {
          injectRoute({
            pattern: `${adminPath}/_api/[...action]`,
            entrypoint: route('api.js'),
            prerender: false,
          });
          injectRoute({
            pattern: `${adminPath}/_render`,
            entrypoint: route('render.astro'),
            prerender: false,
          });
          addMiddleware({
            entrypoint: new URL('./server/preview-middleware.js', import.meta.url),
            order: 'pre',
          });
          logger.info(
            `Panel en ${adminPath} · ${Object.keys(config.blocks).length} bloques, ${Object.keys(config.pages).length} páginas`
          );
        } else if (config.apiBaseUrl) {
          logger.info(`Panel estático en ${adminPath}, conectado a ${config.apiBaseUrl}`);
        } else {
          logger.warn(
            `El panel de ${adminPath} no podrá guardar: añade un adaptador de servidor (Cloudflare, Vercel, Netlify, Node) o "apiBaseUrl".`
          );
        }
      },
    },
  };
}
