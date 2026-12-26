import { join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';

const desktop = vi.hoisted(() => {
  const paths: Record<string, string> = { userData: 'C:/tabrebel-profile' };
  const window = {
    webContents: { setWindowOpenHandler: vi.fn(), on: vi.fn(), send: vi.fn() },
    once: vi.fn(), on: vi.fn(), loadURL: vi.fn(),
  };
  return {
    paths, window,
    BrowserWindow: vi.fn(function () { return window; }),
    app: {
      getPath: vi.fn((name: string) => paths[name]),
      setName: vi.fn(), requestSingleInstanceLock: vi.fn(() => true),
      on: vi.fn(), whenReady: vi.fn(() => Promise.resolve()), quit: vi.fn(),
    },
  };
});

vi.mock('electron-squirrel-startup', () => ({ default: false }));
vi.mock('electron', () => ({
  app: desktop.app,
  BrowserWindow: desktop.BrowserWindow,
  dialog: {}, ipcMain: { handle: vi.fn() }, net: {},
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  screen: {
    getPrimaryDisplay: () => ({ id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
    getAllDisplays: () => [],
  },
  session: { defaultSession: { setPermissionRequestHandler: vi.fn() } },
}));

describe('desktop main process startup', () => {
  it('restores saved window bounds and loads the TabRebel renderer origin', async () => {
    const profileRoot = mkdtempSync(join(tmpdir(), 'tabrebel-profile-'));
    desktop.paths.userData = profileRoot;
    writeFileSync(join(profileRoot, 'window-state.json'), JSON.stringify({
      x: 100, y: 80, width: 1100, height: 750, isMaximized: false,
    }));
    vi.stubGlobal('MAIN_WINDOW_VITE_DEV_SERVER_URL', undefined);
    vi.stubGlobal('MAIN_WINDOW_VITE_NAME', 'main_window');
    try {
      const mod = await import('./main');
      await vi.waitFor(() => expect(desktop.BrowserWindow).toHaveBeenCalled());
      expect(desktop.BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
        x: 100, y: 80, width: 1100, height: 750,
      }));
      expect(desktop.window.loadURL).toHaveBeenCalledWith('tabrebel://app/index.html');
      expect(mod.extractSupportedTabPathFromArgv(['TabRebel.exe', '--flag', 'riff.gp4'])).toMatch(/riff\.gp4$/);
      expect(mod.extractSupportedTabPathFromArgv(['TabRebel.exe', 'notes.pdf'])).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      rmSync(profileRoot, { recursive: true, force: true });
    }
  });
});
