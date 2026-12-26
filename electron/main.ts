import { readFile, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { app, BrowserWindow, dialog, ipcMain, net, protocol, screen, session } from 'electron';
import squirrelStartup from 'electron-squirrel-startup';
import {
  GET_INITIAL_TAB_FILE_CHANNEL,
  OPEN_TAB_FILE_CHANNEL,
  OPENED_TAB_FILE_EVENT,
  TAB_FILE_ERROR_EVENT,
  type DesktopTabFile,
} from '../src/types/desktop';
import { loadLastImportDirectory, saveLastImportDirectory } from './importDirectory';
import { getRendererAssetPath, RENDERER_HOST, RENDERER_SCHEME } from './rendererProtocol';
import { normalizeWindowBounds, type WindowBounds } from './windowState';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

app.setName('TabRebel');

const readFileAsync = promisify(readFile);
const SUPPORTED_TAB_EXTENSIONS = new Set(['.txt', '.tab', '.text', '.gp3', '.gp4', '.gp5', '.gpx', '.gp']);
const LAST_IMPORT_DIRECTORY_FILE = 'last-import-directory.json';
const WINDOW_STATE_FILE = 'window-state.json';

protocol.registerSchemesAsPrivileged([
  {
    scheme: RENDERER_SCHEME,
    privileges: {
      corsEnabled: true,
      secure: true,
      standard: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let pendingInitialFilePath: string | null = extractSupportedTabPathFromArgv(process.argv);
// Files opened before the renderer asks for its initial file would be sent to nobody.
let isRendererListening = false;

export function extractSupportedTabPathFromArgv(
  argv: readonly string[],
  workingDirectory = process.cwd(),
): string | null {
  for (let index = 1; index < argv.length; index += 1) {
    const candidate = argv[index];
    if (!candidate || candidate.startsWith('-')) continue;
    if (SUPPORTED_TAB_EXTENSIONS.has(extname(candidate).toLowerCase())) {
      return resolve(workingDirectory, candidate);
    }
  }
  return null;
}

function windowStatePath(): string {
  return join(app.getPath('userData'), WINDOW_STATE_FILE);
}

function importDirectoryStatePath(): string {
  return join(app.getPath('userData'), LAST_IMPORT_DIRECTORY_FILE);
}

function availableDisplays() {
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id);
  return [primary, ...others].map((display) => display.workArea);
}

function loadWindowBounds(): WindowBounds {
  try {
    const stored = JSON.parse(readFileSync(windowStatePath(), 'utf8')) as unknown;
    return normalizeWindowBounds(stored, availableDisplays());
  } catch {
    return normalizeWindowBounds(null, availableDisplays());
  }
}

function saveWindowBounds(window: BrowserWindow): void {
  const bounds = window.getNormalBounds();
  const state: WindowBounds = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized: window.isMaximized(),
  };

  try {
    writeFileSync(windowStatePath(), JSON.stringify(state), 'utf8');
  } catch (error) {
    console.error('Could not save the TabRebel window state.', error);
  }
}

async function readSupportedTabFile(selectedPath: string): Promise<DesktopTabFile> {
  if (!SUPPORTED_TAB_EXTENSIONS.has(extname(selectedPath).toLowerCase())) {
    throw new Error('That file type is not supported by TabRebel.');
  }

  try {
    const data = await readFileAsync(selectedPath);
    try {
      saveLastImportDirectory(importDirectoryStatePath(), selectedPath);
    } catch (error) {
      console.error('Could not save the last TabRebel import folder.', error);
    }
    return { name: basename(selectedPath), data: new Uint8Array(data) };
  } catch (error) {
    console.error('Could not read the selected tab file.', error);
    throw new Error('The selected tab file could not be read.');
  }
}

async function openTabFile(): Promise<DesktopTabFile | null> {
  if (!mainWindow) return null;
  const lastImportDirectory = loadLastImportDirectory(importDirectoryStatePath());
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open a guitar tab',
    ...(lastImportDirectory ? { defaultPath: lastImportDirectory } : {}),
    properties: ['openFile'],
    filters: [
      {
        name: 'Guitar tab files',
        extensions: ['txt', 'tab', 'text', 'gp3', 'gp4', 'gp5', 'gpx', 'gp'],
      },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  return readSupportedTabFile(result.filePaths[0]);
}

function createMainWindow(): BrowserWindow {
  const bounds = loadWindowBounds();
  const window = new BrowserWindow({
    ...bounds,
    title: 'TabRebel',
    minWidth: 900,
    minHeight: 650,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f1eee7',
    // The packaged executable already carries this icon, and its archive has no assets folder.
    ...(app.isPackaged ? {} : { icon: join(__dirname, '../../assets/icon.ico') }),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.once('ready-to-show', () => {
    window.show();
    if (bounds.isMaximized) window.maximize();
  });
  window.on('close', () => saveWindowBounds(window));
  window.on('closed', () => {
    if (mainWindow !== window) return;
    mainWindow = null;
    isRendererListening = false;
  });

  const targetUrl = MAIN_WINDOW_VITE_DEV_SERVER_URL ?? `${RENDERER_SCHEME}://${RENDERER_HOST}/index.html`;
  void Promise.resolve(window.loadURL(targetUrl)).catch((error) => {
    console.error('Could not load the TabRebel renderer window.', error);
  });

  return window;
}

function registerRendererProtocol(): void {
  const rendererRoot = resolve(__dirname, '../renderer', MAIN_WINDOW_VITE_NAME);
  protocol.handle(RENDERER_SCHEME, (request) => {
    const assetPath = getRendererAssetPath(rendererRoot, request.url);
    if (!assetPath) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(assetPath).toString());
  });
}

function registerDesktopApi(): void {
  ipcMain.handle(OPEN_TAB_FILE_CHANNEL, async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      throw new Error('The native file request was rejected.');
    }
    return openTabFile();
  });

  ipcMain.handle(GET_INITIAL_TAB_FILE_CHANNEL, async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      throw new Error('The native file request was rejected.');
    }
    const filePath = pendingInitialFilePath;
    pendingInitialFilePath = null;
    isRendererListening = true;
    return filePath ? readSupportedTabFile(filePath) : null;
  });
}

async function openTabInRunningWindow(filePath: string): Promise<void> {
  if (!mainWindow || !isRendererListening) {
    pendingInitialFilePath = filePath;
    return;
  }
  try {
    const tabFile = await readSupportedTabFile(filePath);
    mainWindow?.webContents.send(OPENED_TAB_FILE_EVENT, tabFile);
  } catch (error) {
    mainWindow?.webContents.send(TAB_FILE_ERROR_EVENT, error instanceof Error ? error.message : String(error));
  }
}

if (squirrelStartup) {
  app.quit();
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    const openedPath = extractSupportedTabPathFromArgv(commandLine, workingDirectory);
    if (openedPath) void openTabInRunningWindow(openedPath);
  });

  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    if (!MAIN_WINDOW_VITE_DEV_SERVER_URL) {
      registerRendererProtocol();
    }
    registerDesktopApi();
    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
    });
  }).catch((error) => {
    console.error('Could not start TabRebel.', error);
    app.quit();
  });

  app.on('window-all-closed', () => app.quit());
}
