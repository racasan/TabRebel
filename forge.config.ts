import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { VitePlugin } from '@electron-forge/plugin-vite';
import type { ForgeConfig } from '@electron-forge/shared-types';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const iconPath = resolve(projectRoot, 'assets', 'icon.ico');

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    executableName: 'TabRebel',
    name: 'TabRebel',
    icon: iconPath,
  },
  makers: [
    new MakerSquirrel({
      name: 'TabRebel',
      title: 'TabRebel',
      authors: 'TabRebel',
      description: 'A guitar tab practice workbench for Windows and the web.',
      setupExe: 'TabRebel-Setup.exe',
      setupIcon: iconPath,
    }),
  ],
  plugins: [
    new VitePlugin({
      build: [
        { entry: 'electron/main.ts', config: 'vite.main.config.ts' },
        { entry: 'electron/preload.ts', config: 'vite.preload.config.ts' },
      ],
      renderer: [{ name: 'main_window', config: 'vite.renderer.config.ts' }],
    }),
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
