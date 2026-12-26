import { isAbsolute, relative, resolve } from 'node:path';

export const RENDERER_SCHEME = 'tabrebel';
export const RENDERER_HOST = 'app';

export function getRendererAssetPath(rendererRoot: string, requestUrl: string): string | null {
  const url = new URL(requestUrl);
  if (url.protocol !== `${RENDERER_SCHEME}:` || url.host !== RENDERER_HOST) return null;

  const pathname = decodeURIComponent(url.pathname);
  const relativePath = pathname === '/' ? 'index.html' : `.${pathname}`;
  const root = resolve(rendererRoot);
  const assetPath = resolve(root, relativePath);
  const pathFromRoot = relative(root, assetPath);

  if (pathFromRoot.startsWith('..') || isAbsolute(pathFromRoot)) return null;
  return assetPath;
}
