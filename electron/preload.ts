import { contextBridge, ipcRenderer } from 'electron';
import {
  GET_INITIAL_TAB_FILE_CHANNEL,
  OPEN_TAB_FILE_CHANNEL,
  OPENED_TAB_FILE_EVENT,
  type DesktopTabFile,
  type TabRebelDesktopApi,
} from '../src/types/desktop';

const desktopApi: TabRebelDesktopApi = Object.freeze({
  openTabFile: () => ipcRenderer.invoke(OPEN_TAB_FILE_CHANNEL) as Promise<DesktopTabFile | null>,
  getInitialTabFile: () => ipcRenderer.invoke(GET_INITIAL_TAB_FILE_CHANNEL) as Promise<DesktopTabFile | null>,
  onOpenedTabFile: (listener: (file: DesktopTabFile) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, file: DesktopTabFile) => {
      listener(file);
    };
    ipcRenderer.on(OPENED_TAB_FILE_EVENT, wrapped);
    return () => {
      ipcRenderer.removeListener(OPENED_TAB_FILE_EVENT, wrapped);
    };
  },
});

contextBridge.exposeInMainWorld('tabRebelDesktop', desktopApi);
