import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import astromeleon from 'astromeleon';

export default defineConfig({
  adapter: cloudflare({ imageService: 'passthrough' }),
  // La web no usa sesiones de Astro: sin esto, Cloudflare crearía un almacén KV vacío.
  session: false,
  integrations: [astromeleon()],
  vite: { plugins: [tailwindcss()] },
});
