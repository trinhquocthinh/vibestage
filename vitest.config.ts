import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const apiSrc = fileURLToPath(new URL('./apps/api/src', import.meta.url));
const webSrc = fileURLToPath(new URL('./apps/web/src', import.meta.url));

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/features/*/{domain,application}/**/*.ts', 'packages/scene-engine/src/**/*.ts'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.itest.ts', '**/ports/**', '**/index.ts', '**/._*'],
      thresholds: { lines: 80 },
    },
    projects: [
      {
        extends: false,
        resolve: { alias: { '@api': apiSrc } },
        test: {
          name: 'unit-api',
          include: ['apps/api/src/**/*.test.ts'],
          exclude: ['**/._*'],
          environment: 'node',
        },
      },
      {
        extends: false,
        resolve: { alias: { '@web': webSrc } },
        test: {
          name: 'unit-web',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          exclude: ['**/._*'],
          environment: 'node',
        },
      },
      {
        extends: false,
        test: {
          name: 'unit-packages',
          include: ['packages/*/src/**/*.test.ts'],
          exclude: ['**/._*'],
          environment: 'node',
        },
      },
      {
        extends: false,
        test: {
          name: 'unit-tooling',
          include: ['tooling/**/*.test.ts'],
          exclude: ['**/._*'],
          environment: 'node',
        },
      },
    ],
  },
});
