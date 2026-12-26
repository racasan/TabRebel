import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

const DEV_CONNECT_SOURCES = ' ws: http://127.0.0.1:* http://localhost:*';

// The dev server needs these connections for hot reload. Built pages must not allow them.
const removeDevConnectSources: Plugin = {
  name: 'remove-dev-connect-sources',
  apply: 'build',
  transformIndexHtml: (html) => html.replace(DEV_CONNECT_SOURCES, ''),
};

export default defineConfig(async () => {
  const { alphaTab } = await import('@coderline/alphatab-vite');
  return {
    plugins: [
      react(),
      removeDevConnectSources,
      alphaTab({
        alphaTabSourceDir: resolve('node_modules/@coderline/alphatab/dist'),
        assetOutputDir: false,
      }),
    ],
    test: {
      environment: 'jsdom',
      globals: true,
    },
  };
});
