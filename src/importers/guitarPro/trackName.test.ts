import { describe, expect, it } from 'vitest';
import { sanitizeImportedTrackName } from './trackName';

describe('sanitizeImportedTrackName', () => {
  it('removes punctuation and symbols without inserting separators', () => {
    expect(sanitizeImportedTrackName('Lead/Guitar!!! 🎸', 1)).toBe('LeadGuitar');
  });

  it('collapses whitespace to single spaces', () => {
    expect(sanitizeImportedTrackName('\tLead \n  Guitar\r\n2 ', 2)).toBe('Lead Guitar 2');
  });

  it('normalizes and preserves Unicode letters and numbers', () => {
    expect(sanitizeImportedTrackName('Cafe\u0301 № 2', 3)).toBe('Café 2');
  });

  it('falls back to the source track number when no name remains', () => {
    expect(sanitizeImportedTrackName('!!! 🎸 ---', 4)).toBe('Track 4');
  });
});
