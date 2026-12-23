import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { serviceWorker } from './scripts/sw-plugin.ts';

export default defineConfig({
  base: '/family-crest/',
  plugins: [preact(), serviceWorker()],
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
});
