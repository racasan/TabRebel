export const OPEN_TAB_FILE_CHANNEL = 'tabrebel:open-tab-file';
export const GET_INITIAL_TAB_FILE_CHANNEL = 'tabrebel:get-initial-tab-file';
export const OPENED_TAB_FILE_EVENT = 'tabrebel:opened-tab-file';
export const TAB_FILE_ERROR_EVENT = 'tabrebel:tab-file-error';

export interface DesktopTabFile {
  name: string;
  data: Uint8Array;
}

export interface TabRebelDesktopApi {
  openTabFile: () => Promise<DesktopTabFile | null>;
  getInitialTabFile: () => Promise<DesktopTabFile | null>;
  onOpenedTabFile: (listener: (file: DesktopTabFile) => void) => () => void;
  onTabFileError: (listener: (message: string) => void) => () => void;
}

declare global {
  interface Window {
    tabRebelDesktop?: TabRebelDesktopApi;
  }
}
