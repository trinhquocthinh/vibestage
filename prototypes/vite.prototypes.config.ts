import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  server: {
    port: 4174,
    strictPort: true,
  },
  build: {
    outDir: resolve(__dirname, '.tmp-prototypes-dist'),
  },
});
