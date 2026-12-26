import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getRendererAssetPath } from './rendererProtocol';

const rendererRoot = resolve('renderer', 'main_window');

describe('getRendererAssetPath', () => {
  it('maps the app root and bundled assets into the renderer directory', () => {
    expect(getRendererAssetPath(rendererRoot, 'tabrebel://app/')).toBe(
      resolve(rendererRoot, 'index.html'),
    );
    expect(getRendererAssetPath(rendererRoot, 'tabrebel://app/assets/guitar%20tone.sf2')).toBe(
      resolve(rendererRoot, 'assets', 'guitar tone.sf2'),
    );
  });

  it('rejects requests outside the TabRebel renderer origin', () => {
    expect(getRendererAssetPath(rendererRoot, 'https://app/index.html')).toBeNull();
    expect(getRendererAssetPath(rendererRoot, 'tabrebel://other/index.html')).toBeNull();
    expect(getRendererAssetPath(rendererRoot, 'tabrebel://app/%2e%2e%2fmain.js')).toBeNull();
  });
});
