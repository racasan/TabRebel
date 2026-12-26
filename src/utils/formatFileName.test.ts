import { describe, expect, it } from 'vitest';
import { formatFileName } from './formatFileName';

describe('formatFileName', () => {
  it('leaves short names unchanged', () => {
    expect(formatFileName('riff.txt')).toBe('riff.txt');
  });

  it('shortens long names while preserving the extension', () => {
    expect(formatFileName('this-is-a-very-long-guitar-tab-file-name-for-practice.txt', 28)).toBe(
      'this-is-a-very-long-gu...txt',
    );
  });

  it('shortens long names without extensions', () => {
    expect(formatFileName('this-is-a-very-long-guitar-tab-file-name', 22)).toBe('this-is-a-very-long...');
  });
});
