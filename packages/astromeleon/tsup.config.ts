import { cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'tsup';

const here = import.meta.dirname;

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    admin: 'src/admin-sdk.ts',
    worker: 'src/server/worker.ts',
    cli: 'src/cli/index.ts',
    'content/live-json': 'src/content/live-json.ts',
    'preview/bridge': 'src/preview/bridge.ts',
    'server/preview-middleware': 'src/server/preview-middleware.ts',
    'server/routes/api': 'src/server/routes/api.ts',
    'server/routes/admin-script': 'src/server/routes/admin-script.ts',
    'server/routes/admin-styles': 'src/server/routes/admin-styles.ts',
    'server/routes/preview-bridge-script': 'src/server/routes/preview-bridge-script.ts',
  },
  format: ['esm'],
  target: 'es2023',
  dts: { entry: { index: 'src/index.ts', admin: 'src/admin-sdk.ts', worker: 'src/server/worker.ts' } },
  // No se limpia dist/ aquí: borrarlo rompe cualquier `astro dev` abierto que lo esté usando.
  clean: false,
  splitting: false,
  treeshake: true,
  external: ['astro', 'vite', /^virtual:astromeleon\//],
  async onSuccess() {
    const routes = resolve(here, 'dist/server/routes');
    await mkdir(routes, { recursive: true });
    for (const file of ['admin.astro', 'render.astro']) {
      await cp(resolve(here, 'src/server/routes', file), resolve(routes, file));
    }
  },
});
