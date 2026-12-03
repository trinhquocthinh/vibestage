import { resolve } from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(resolve(import.meta.dirname, 'drizzle'));

  return {
    resolve: {
      alias: {
        '@api': resolve(import.meta.dirname, 'src'),
      },
    },
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            SERVER_QUOTA_SALT: 'test-only-miniflare-quota-salt-64-hex-0123456789abcdef0123456789abcdef',
            ADMIN_EMAILS: 'admin@vibestage.test',
          },
        },
      }),
    ],
    test: {
      include: ['tests/**/*.itest.ts'],
      exclude: ['**/._*'],
    },
  };
});
