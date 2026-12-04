import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const sharedSrc = fileURLToPath(
  new URL('../../packages/shared/src/index.ts', import.meta.url)
);
const srcDir = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  css: {
    // Don't let Vite pick up the parent repo's postcss.config.js (Tailwind v3)
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    alias: {
      '@sunnydaleone/shared': sharedSrc,
      '@': srcDir,
    },
  },
  server: {
    port: 5173,
  },
});
