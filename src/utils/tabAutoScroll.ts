interface PagedScrollContainerMetrics {
  clientHeight: number;
  clientWidth: number;
  maximumScrollLeft: number;
  protectedLeftWidth?: number;
  scrollLeft: number;
  scrollTop: number;
}

interface PagedScrollTargetMetrics {
  contentLeft: number;
  contentTop: number;
  height: number;
  width: number;
}

export function shouldResetTabScroll(previousText: string | undefined, nextText: string): boolean {
  return previousText !== undefined && previousText !== nextText;
}

export function getPagedScrollPosition(
  container: PagedScrollContainerMetrics,
  target: PagedScrollTargetMetrics,
): { top: number; left: number } {
  const protectedLeftWidth = container.protectedLeftWidth ?? 0;
  const visibleLeft = container.scrollLeft + protectedLeftWidth;
  const visibleRight = container.scrollLeft + container.clientWidth;
  const targetRight = target.contentLeft + target.width;
  const targetIsVisible = target.contentLeft >= visibleLeft && targetRight <= visibleRight;
  const requestedLeft = Math.max(0, target.contentLeft - protectedLeftWidth);
  const nextLeft = targetIsVisible
    ? container.scrollLeft
    : Math.min(container.maximumScrollLeft, requestedLeft);

  return {
    top: Math.max(0, target.contentTop + target.height / 2 - container.clientHeight / 2),
    left: nextLeft,
  };
}
