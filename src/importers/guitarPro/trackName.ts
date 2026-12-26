export function sanitizeImportedTrackName(value: string, sourceTrackNumber: number): string {
  const sanitized = value
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();

  return sanitized || `Track ${sourceTrackNumber}`;
}
