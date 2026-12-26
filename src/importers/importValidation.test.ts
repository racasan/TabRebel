import { describe, expect, it } from 'vitest';
import { parseAsciiTab } from '../parsing/asciiTab';
import { getImportRejectionMessage } from './importValidation';

const validTab = [
  'e|--0--|',
  'B|-----|',
  'G|-----|',
  'D|-----|',
  'A|-----|',
  'E|-----|',
].join('\n');

describe('import validation', () => {
  it('accepts a valid six-string tab with note events', () => {
    expect(getImportRejectionMessage(parseAsciiTab(validTab, 'valid.tab'))).toBeNull();
  });

  it('rejects text without a valid six-string tab block', () => {
    const parsed = parseAsciiTab('e|--0--|\nB|-----|\nG|-----|', 'partial.tab');

    expect(getImportRejectionMessage(parsed)).toBe(
      'Warning: This file was not loaded because no valid six-string tab block was found.',
    );
  });

  it('rejects a six-string structure that contains no note events', () => {
    const parsed = parseAsciiTab(validTab.replace('0', '-'), 'empty.tab');

    expect(getImportRejectionMessage(parsed)).toBe(
      'Warning: This file was not loaded because no compatible six-string guitar track with note events was found.',
    );
  });
});
