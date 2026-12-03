import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => ({
  plugins: [
    tailwindcss(),
    react(),
    ...(command === 'serve' && !isPreview
      ? [
          cloudflare({
            configPath: '../api/wrangler.jsonc',
            persistState: { path: '../api/.wrangler/state/v3' },
          }),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@web': resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    manifest: true,
    outDir: 'dist',
    emptyOutDir: true,
  },
}));
