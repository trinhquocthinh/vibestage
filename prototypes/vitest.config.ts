import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['waitlist-worker/test/**/*.test.ts', 'waitlist-worker/test/**/*.itest.ts'],
  },
});
