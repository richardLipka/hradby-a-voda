import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900, rolldownOptions: { input: ['index.html', 'hra.html', 'sit.html', 'mesto.html'] } },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60000 },
});
