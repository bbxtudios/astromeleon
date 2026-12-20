import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

/** Quita del sitemap la dirección del panel y lo que cuelga de ella. */
export function removeFromSitemap(xml: string, adminPath: string): string {
  return xml.replace(/\s*<url>[\s\S]*?<\/url>/g, (entry) => {
    const location = /<loc>\s*([^<]+?)\s*<\/loc>/.exec(entry)?.[1];
    if (!location || !URL.canParse(location)) return entry;
    const { pathname } = new URL(location);
    return pathname === adminPath || pathname.startsWith(`${adminPath}/`) ? '' : entry;
  });
}

/**
 * `@astrojs/sitemap` publica todas las páginas, también el panel. Va como integración aparte,
 * que Astro añade al final, para pasar cuando el sitemap ya está escrito.
 */
export function createSitemapCleaner(adminPath: string): AstroIntegration {
  return {
    name: 'astromeleon:sitemap',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const folder = fileURLToPath(dir);
        for (const file of readdirSync(folder).filter((name) => /^[\w-]*sitemap[\w-]*\.xml$/i.test(name))) {
          const path = join(folder, file);
          const xml = readFileSync(path, 'utf-8');
          const next = removeFromSitemap(xml, adminPath);
          if (next !== xml) writeFileSync(path, next);
        }
      },
    },
  };
}
