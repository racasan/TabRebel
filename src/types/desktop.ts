export const OPEN_TAB_FILE_CHANNEL = 'tabrebel:open-tab-file';
export const GET_INITIAL_TAB_FILE_CHANNEL = 'tabrebel:get-initial-tab-file';
export const OPENED_TAB_FILE_EVENT = 'tabrebel:opened-tab-file';

export interface DesktopTabFile {
  name: string;
  data: Uint8Array;
}

export interface TabRebelDesktopApi {
  openTabFile: () => Promise<DesktopTabFile | null>;
  getInitialTabFile: () => Promise<DesktopTabFile | null>;
  onOpenedTabFile: (listener: (file: DesktopTabFile) => void) => () => void;
}

declare global {
  interface Window {
    tabRebelDesktop?: TabRebelDesktopApi;
  }
}
