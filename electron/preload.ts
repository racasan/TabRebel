import { contextBridge, ipcRenderer } from 'electron';
import {
  GET_INITIAL_TAB_FILE_CHANNEL,
  OPEN_TAB_FILE_CHANNEL,
  OPENED_TAB_FILE_EVENT,
  TAB_FILE_ERROR_EVENT,
  type DesktopTabFile,
  type TabRebelDesktopApi,
} from '../src/types/desktop';

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const wrapped = (_event: Electron.IpcRendererEvent, value: T) => {
    listener(value);
  };
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const desktopApi: TabRebelDesktopApi = Object.freeze({
  openTabFile: () => ipcRenderer.invoke(OPEN_TAB_FILE_CHANNEL) as Promise<DesktopTabFile | null>,
  getInitialTabFile: () => ipcRenderer.invoke(GET_INITIAL_TAB_FILE_CHANNEL) as Promise<DesktopTabFile | null>,
  onOpenedTabFile: (listener: (file: DesktopTabFile) => void) => subscribe(OPENED_TAB_FILE_EVENT, listener),
  onTabFileError: (listener: (message: string) => void) => subscribe(TAB_FILE_ERROR_EVENT, listener),
});

contextBridge.exposeInMainWorld('tabRebelDesktop', desktopApi);
