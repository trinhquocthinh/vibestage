import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const PREVIEW_PORT = 4174;
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PREVIEW_PORT}`;
const PERSIST_DIR = join(tmpdir(), 'vibestage-playwright-wrangler');

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/._*',
  outputDir: join(tmpdir(), 'vibestage-playwright-results'),
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    headless: true,
    launchOptions: {
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--enable-precise-memory-info',
        '--js-flags=--expose-gc',
      ],
    },
  },
  ...(process.env.PLAYWRIGHT_BASE_URL
    ? {}
    : {
        webServer: {
          command: `rm -rf "${PERSIST_DIR}" && npx wrangler d1 migrations apply vibestage-sit-db --cwd ../api --local --persist-to "${PERSIST_DIR}" && npx wrangler dev --cwd ../api --local --ip 127.0.0.1 --port ${PREVIEW_PORT} --var APP_PUBLIC_ORIGIN:${BASE_URL} --persist-to "${PERSIST_DIR}" --show-interactive-dev-session=false --log-level warn`,
          url: `${BASE_URL}/api/v1/health`,
          reuseExistingServer: false,
          timeout: 45_000,
        },
      }),
});
