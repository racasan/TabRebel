import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { PlaybackEngineState } from '../playback/playbackEngine';
import type { TabNoteEvent } from '../types/tab';
import {
  getFreePatsStatus,
  initializeFreePatsPlayer,
  playFreePatsStep,
  stopFreePatsPlayer,
  subscribeToFreePatsStatus,
  type SoundFontLoadStatus,
} from './freePatsPlayer';
import type { GuitarTone } from './guitarTone';
import {
  createGuitarAudioEngine,
  playSyntheticNotePreview,
  type GuitarAudioEngine,
} from './noteAudio';

export type GuitarNotePosition = Pick<TabNoteEvent, 'string' | 'fret'>;

let previewSequence = 0;

export function playGuitarNotePreview(
  position: GuitarNotePosition,
  volume: number,
  tone: GuitarTone,
  soundFontStatus: SoundFontLoadStatus,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): boolean {
  previewSequence += 1;
  const note: TabNoteEvent = {
    id: `note-preview-${previewSequence}`,
    trackId: 'note-preview',
    string: position.string,
    fret: position.fret,
    startMs: previewSequence,
    durationMs: 600,
    sourceLine: 0,
    sourceColumn: 0,
  };

  if (tone === 'freepats-clean' && soundFontStatus === 'ready') {
    if (playFreePatsStep([note], volume, tuningMidi, pitchShiftSemitones)) return true;
  }

  return playSyntheticNotePreview([note], volume, tuningMidi, pitchShiftSemitones);
}

export function useGuitarAudio(
  playback: Pick<
    PlaybackEngineState,
    'activeNotes' | 'isPlaying' | 'steps' | 'subscribeToStepStart'
  >,
  soundEnabled: boolean,
  volume: number,
  tone: GuitarTone,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): SoundFontLoadStatus {
  const status = useSyncExternalStore(
    subscribeToFreePatsStatus,
    getFreePatsStatus,
    getFreePatsStatus,
  );
  const engineRef = useRef<GuitarAudioEngine | null>(null);
  const lastStepRef = useRef('');
  const soundEnabledRef = useRef(soundEnabled);
  const statusRef = useRef(status);
  const toneRef = useRef(tone);
  const volumeRef = useRef(volume);
  const tuningMidiRef = useRef(tuningMidi);
  const pitchShiftRef = useRef(pitchShiftSemitones);
  soundEnabledRef.current = soundEnabled;
  statusRef.current = status;
  toneRef.current = tone;
  volumeRef.current = volume;
  tuningMidiRef.current = tuningMidi;
  pitchShiftRef.current = pitchShiftSemitones;
  if (!engineRef.current) engineRef.current = createGuitarAudioEngine();

  useEffect(() => {
    if (tone === 'freepats-clean') {
      void initializeFreePatsPlayer();
    }
  }, [tone]);

  // Until its worklet has loaded, the engine plays notes without bends, slides, or vibrato.
  const hasNotes = playback.steps.length > 0;
  useEffect(() => {
    if (soundEnabled && hasNotes && tone === 'synthetic-pluck') engineRef.current?.prepare();
  }, [hasNotes, soundEnabled, tone]);

  useEffect(() => playback.subscribeToStepStart(({ notes }) => {
    if (!soundEnabledRef.current) return;
    const stepKey = notes.map((note) => note.id).join('|');
    if (!stepKey) return;

    if (
      toneRef.current === 'freepats-clean' &&
      statusRef.current === 'ready' &&
      playFreePatsStep(notes, volumeRef.current, tuningMidiRef.current, pitchShiftRef.current)
    ) {
      lastStepRef.current = stepKey;
      return;
    }
    // The modeled pluck also covers the time while the sampled guitar is loading.
    if (engineRef.current?.playStep(notes, volumeRef.current, tuningMidiRef.current, pitchShiftRef.current)) {
      lastStepRef.current = stepKey;
    }
  }), [playback.subscribeToStepStart]);

  useEffect(() => {
    if (!soundEnabled || !playback.isPlaying) {
      engineRef.current?.stop();
      stopFreePatsPlayer();
      lastStepRef.current = '';
      return;
    }

    const stepKey = playback.activeNotes.map((note) => note.id).join('|');
    if (!stepKey || stepKey === lastStepRef.current) return;
    if (
      tone === 'freepats-clean' &&
      status === 'ready' &&
      playFreePatsStep(playback.activeNotes, volume, tuningMidi, pitchShiftSemitones)
    ) {
      lastStepRef.current = stepKey;
      return;
    }
    if (engineRef.current?.playStep(playback.activeNotes, volume, tuningMidi, pitchShiftSemitones)) {
      lastStepRef.current = stepKey;
    }
  }, [
    playback.activeNotes,
    playback.isPlaying,
    soundEnabled,
    status,
    tone,
    volume,
    tuningMidi,
    pitchShiftSemitones,
  ]);

  useEffect(() => () => engineRef.current?.dispose(), []);

  return status;
}
