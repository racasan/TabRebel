import type { DesktopTabFile } from '../types/desktop';

export function desktopTabFileToFile(tabFile: DesktopTabFile): File {
  const bytes = Uint8Array.from(tabFile.data);
  const file = new File([bytes.buffer], tabFile.name);

  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: async () => new TextDecoder().decode(bytes),
    });
  }
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => bytes.buffer.slice(0),
    });
  }

  return file;
}
