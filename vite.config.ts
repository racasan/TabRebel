import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(async () => {
  const { alphaTab } = await import('@coderline/alphatab-vite');
  return {
    plugins: [
      react(),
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
