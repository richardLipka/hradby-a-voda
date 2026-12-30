import { fileURLToPath } from 'node:url';

// Ukázka bere modely a pravidla přímo ze hry, proto server smí číst celý projekt.
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  cacheDir: fileURLToPath(new URL('../../../node_modules/.vite-sit', import.meta.url)),
  server: { host: '127.0.0.1', port: 5188, fs: { allow: [fileURLToPath(new URL('../../..', import.meta.url))] } },
  test: { include: ['*.test.ts'], testTimeout: 60000 },
};
