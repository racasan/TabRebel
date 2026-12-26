import type { TabPitchPoint } from '../types/tab';

/** Jumps between the written pitch and the other one. Lengths can be in any unit. */
export function getTrillCurve(length: number, noteLength: number, semitones: number): TabPitchPoint[] {
  const curve: TabPitchPoint[] = [[0, 0]];
  for (let count = 1; count * noteLength < length; count += 1) {
    const position = Math.round(((count * noteLength) / length) * 1000) / 1000;
    const isUpper = count % 2 === 1;
    curve.push([position, isUpper ? 0 : semitones], [position, isUpper ? semitones : 0]);
  }
  return curve;
}

/** Plays two movements at once, such as a trill during a tremolo bar dive. */
export function addPitchCurves(first: TabPitchPoint[], second: TabPitchPoint[]): TabPitchPoint[] {
  const positions = [...new Set([...first, ...second].map(([position]) => position))].sort((a, b) => a - b);
  return positions.flatMap((position): TabPitchPoint[] => {
    const [before, after] = [false, true].map((isAfter) => (
      Math.round((getPitchAt(first, position, isAfter) + getPitchAt(second, position, isAfter)) * 1000) / 1000
    ));
    return before === after ? [[position, before]] : [[position, before], [position, after]];
  });
}

/** Two points at one position are a jump, so the pitch there depends on the side it is read from. */
function getPitchAt(curve: TabPitchPoint[], position: number, isAfter: boolean): number {
  const nextIndex = curve.findIndex(([point]) => (isAfter ? point > position : point >= position));
  if (nextIndex === 0) return curve[0][1];
  if (nextIndex < 0) return curve[curve.length - 1][1];
  const [fromPosition, from] = curve[nextIndex - 1];
  const [toPosition, to] = curve[nextIndex];
  return from + ((to - from) * (position - fromPosition)) / (toPosition - fromPosition);
}
