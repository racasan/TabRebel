export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

export interface DisplayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_WINDOW_BOUNDS: WindowBounds = {
  width: 1280,
  height: 900,
  isMaximized: false,
};

const MIN_WIDTH = 900;
const MIN_HEIGHT = 650;
const MIN_VISIBLE_PIXELS = 64;

function isFiniteInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function intersectsDisplay(
  bounds: Required<Pick<WindowBounds, 'x' | 'y' | 'width' | 'height'>>,
  display: DisplayBounds,
): boolean {
  const overlapWidth = Math.min(bounds.x + bounds.width, display.x + display.width) - Math.max(bounds.x, display.x);
  const overlapHeight = Math.min(bounds.y + bounds.height, display.y + display.height) - Math.max(bounds.y, display.y);
  return overlapWidth >= MIN_VISIBLE_PIXELS && overlapHeight >= MIN_VISIBLE_PIXELS;
}

function findSavedDisplay(
  { x, y, width, height }: Partial<WindowBounds>,
  displays: DisplayBounds[],
): DisplayBounds | undefined {
  if (!isFiniteInteger(x) || !isFiniteInteger(y) || !isFiniteInteger(width) || !isFiniteInteger(height)) {
    return undefined;
  }
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return displays.find((display) => (
    centerX >= display.x && centerX < display.x + display.width
    && centerY >= display.y && centerY < display.y + display.height
  ));
}

export function normalizeWindowBounds(value: unknown, displays: DisplayBounds[]): WindowBounds {
  const candidate = typeof value === 'object' && value !== null ? value as Partial<WindowBounds> : {};
  const targetDisplay = findSavedDisplay(candidate, displays) ?? displays[0] ?? {
    x: 0,
    y: 0,
    width: DEFAULT_WINDOW_BOUNDS.width,
    height: DEFAULT_WINDOW_BOUNDS.height,
  };
  const maximumWidth = Math.max(1, targetDisplay.width);
  const maximumHeight = Math.max(1, targetDisplay.height);
  const minimumWidth = Math.min(MIN_WIDTH, maximumWidth);
  const minimumHeight = Math.min(MIN_HEIGHT, maximumHeight);
  const width = clamp(
    isFiniteInteger(candidate.width) ? candidate.width : DEFAULT_WINDOW_BOUNDS.width,
    minimumWidth,
    maximumWidth,
  );
  const height = clamp(
    isFiniteInteger(candidate.height) ? candidate.height : DEFAULT_WINDOW_BOUNDS.height,
    minimumHeight,
    maximumHeight,
  );
  const normalized: WindowBounds = {
    width,
    height,
    isMaximized: candidate.isMaximized === true,
  };

  if (!isFiniteInteger(candidate.x) || !isFiniteInteger(candidate.y)) return normalized;
  const positionedBounds = { x: candidate.x, y: candidate.y, width, height };
  if (!displays.some((display) => intersectsDisplay(positionedBounds, display))) return normalized;

  return { ...normalized, x: candidate.x, y: candidate.y };
}
