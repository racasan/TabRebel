import { join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import {
  GET_INITIAL_TAB_FILE_CHANNEL,
  OPENED_TAB_FILE_EVENT,
  TAB_FILE_ERROR_EVENT,
} from '../src/types/desktop';

const desktop = vi.hoisted(() => {
  const paths: Record<string, string> = { userData: 'C:/tabrebel-profile' };
  const window = {
    webContents: { setWindowOpenHandler: vi.fn(), on: vi.fn(), send: vi.fn() },
    isMinimized: vi.fn(() => false), show: vi.fn(), focus: vi.fn(),
    once: vi.fn(), on: vi.fn(), loadURL: vi.fn(),
  };
  return {
    paths, window,
    handlers: new Map<string, (event: unknown) => Promise<unknown>>(),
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
  dialog: {}, ipcMain: {
    handle: (channel: string, handler: (event: unknown) => Promise<unknown>) => {
      desktop.handlers.set(channel, handler);
    },
  }, net: {},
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

      const openAgain = desktop.app.on.mock.calls.find(([event]) => event === 'second-instance')?.[1] as (
        event: unknown, commandLine: string[], workingDirectory: string,
      ) => void;
      const requestInitialFile = () => {
        const handler = desktop.handlers.get(GET_INITIAL_TAB_FILE_CHANNEL);
        if (!handler) throw new Error('The initial file channel is not registered.');
        return handler({ sender: desktop.window.webContents });
      };
      writeFileSync(join(profileRoot, 'early.tab'), 'early');
      writeFileSync(join(profileRoot, 'late.tab'), 'late');

      // Before the renderer is ready the file is queued, relative to the second launch's folder.
      openAgain({}, ['TabRebel.exe', 'early.tab'], profileRoot);
      expect(desktop.window.webContents.send).not.toHaveBeenCalled();
      expect(await requestInitialFile()).toMatchObject({ name: 'early.tab' });
      expect(await requestInitialFile()).toBeNull();

      openAgain({}, ['TabRebel.exe', 'late.tab'], profileRoot);
      await vi.waitFor(() => expect(desktop.window.webContents.send).toHaveBeenCalledWith(
        OPENED_TAB_FILE_EVENT,
        expect.objectContaining({ name: 'late.tab' }),
      ));

      const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      openAgain({}, ['TabRebel.exe', 'missing.tab'], profileRoot);
      await vi.waitFor(() => expect(desktop.window.webContents.send).toHaveBeenCalledWith(
        TAB_FILE_ERROR_EVENT,
        'The selected tab file could not be read.',
      ));
      logError.mockRestore();
    } finally {
      vi.unstubAllGlobals();
      rmSync(profileRoot, { recursive: true, force: true });
    }
  });
});
