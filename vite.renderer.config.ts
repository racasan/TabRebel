import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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
  };
});
