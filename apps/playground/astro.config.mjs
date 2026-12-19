import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import astromeleon from 'astromeleon';

export default defineConfig({
  output: 'static',
  integrations: [mdx(), astromeleon()],
  vite: {
    plugins: [tailwindcss()],
  },
});
