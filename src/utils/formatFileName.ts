export function formatFileName(fileName: string, maxLength = 30): string {
  if (fileName.length <= maxLength) return fileName;

  const lastDot = fileName.lastIndexOf('.');
  const hasExtension = lastDot > 0 && lastDot < fileName.length - 1;
  const extension = hasExtension ? fileName.slice(lastDot + 1) : '';
  const ellipsis = '...';
  const available = maxLength - extension.length - ellipsis.length;

  if (available <= 4) {
    return `${fileName.slice(0, Math.max(1, maxLength - ellipsis.length))}${ellipsis}`;
  }

  return `${fileName.slice(0, available)}${ellipsis}${extension}`;
}
