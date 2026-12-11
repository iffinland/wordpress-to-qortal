import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cmsConfig = JSON.parse(readFileSync(path.resolve(__dirname, 'cms.config.json'), 'utf8'));

export default defineConfig({
  define: {
    __CMS_CONFIG__: JSON.stringify(cmsConfig),
    __CMS_TEMPLATE_VERSION__: JSON.stringify('test')
  },
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    globals: false,
    setupFiles: ['tests/support/setup.ts'],
    restoreMocks: true,
    // Node 25+ ships a built-in Web Storage global that is undefined unless
    // --localstorage-file is given, and it shadows jsdom's localStorage.
    // Disable it in the forked test workers so jsdom's implementation is used.
    pool: 'forks',
    execArgv: ['--no-experimental-webstorage']
  }
});
