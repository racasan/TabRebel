export interface SpeedRampSettings {
  loopsPerIncrease: number;
  increasePercent: number;
  maximumPercent: number;
}

export const DEFAULT_SPEED_RAMP_SETTINGS: SpeedRampSettings = {
  loopsPerIncrease: 3,
  increasePercent: 5,
  maximumPercent: 100,
};

const MINIMUM_TEMPO = 30;
const MAXIMUM_TEMPO = 260;

function normalizeInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

export function normalizeSpeedRampSettings(
  settings: Partial<SpeedRampSettings>,
): SpeedRampSettings {
  return {
    loopsPerIncrease: normalizeInteger(
      settings.loopsPerIncrease,
      DEFAULT_SPEED_RAMP_SETTINGS.loopsPerIncrease,
      1,
      20,
    ),
    increasePercent: normalizeInteger(
      settings.increasePercent,
      DEFAULT_SPEED_RAMP_SETTINGS.increasePercent,
      1,
      25,
    ),
    maximumPercent: normalizeInteger(
      settings.maximumPercent,
      DEFAULT_SPEED_RAMP_SETTINGS.maximumPercent,
      25,
      200,
    ),
  };
}

export function getTempoPercent(currentTempo: number, importedTempo: number): number {
  if (!Number.isFinite(currentTempo) || !Number.isFinite(importedTempo) || importedTempo <= 0) {
    return 100;
  }

  return Math.round((currentTempo / importedTempo) * 100);
}

export function getTempoForPercent(percent: number, importedTempo: number): number {
  const safePercent = Number.isFinite(percent) ? percent : 100;
  const safeImportedTempo = Number.isFinite(importedTempo) && importedTempo > 0
    ? importedTempo
    : 120;

  return Math.min(
    MAXIMUM_TEMPO,
    Math.max(MINIMUM_TEMPO, Math.round(safeImportedTempo * safePercent / 100)),
  );
}

export interface NextSpeedRampLevel {
  percent: number;
  tempo: number;
}

export function getNextSpeedRampLevel(
  currentPercent: number,
  importedTempo: number,
  settings: SpeedRampSettings,
): NextSpeedRampLevel | null {
  const normalized = normalizeSpeedRampSettings(settings);
  const safeCurrentPercent = Number.isFinite(currentPercent)
    ? Math.round(currentPercent)
    : 100;

  if (safeCurrentPercent >= normalized.maximumPercent) {
    return null;
  }

  const percent = Math.min(
    normalized.maximumPercent,
    safeCurrentPercent + normalized.increasePercent,
  );

  return {
    percent,
    tempo: getTempoForPercent(percent, importedTempo),
  };
}
