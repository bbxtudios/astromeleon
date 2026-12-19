import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/admin-ui'),
  plugins: [react(), tailwindcss()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist/admin-ui'),
    emptyOutDir: false,
    sourcemap: false,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      input: resolve(import.meta.dirname, 'src/admin-ui/main.tsx'),
      output: {
        codeSplitting: false,
        entryFileNames: 'assets/admin.js',
        assetFileNames: 'assets/admin[extname]',
      },
    },
  },
});
