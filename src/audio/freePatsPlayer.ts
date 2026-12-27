import type { TabNoteEvent } from '../types/tab';
import { holdLateSamples } from './lateSamples';
import {
  buildSyntheticPluckVoiceMessage,
  getHarmonicShift,
  getNoteDurationSeconds,
  getNoteStartOffsetSeconds,
  getPlayableAudioNotes,
  getSoundingSeconds,
  getStringOpenMidi,
  getVoicePitchOffset,
  isLegatoNote,
} from './noteAudio';
import freePatsLicenseUrl from '../assets/soundfonts/freepats-clean/cc0.txt?url&no-inline';
import freePatsModificationNotesUrl from '../assets/soundfonts/freepats-clean/TABREBEL-NOTES.txt?url&no-inline';
import freePatsReadmeUrl from '../assets/soundfonts/freepats-clean/readme.txt?url&no-inline';
import freePatsSoundFontUrl from '../assets/soundfonts/freepats-clean/EGuitarFSBS-bridge-clean-small-tabrebel.sf2?url';

export type SoundFontLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export const FREEPATS_BANK = 0;
export const FREEPATS_PROGRAM = 0;
/** The same samples from just after the pick, for notes such as hammer-ons. */
export const FREEPATS_LEGATO_PROGRAM = 1;
export const FREEPATS_ORIGINAL_SOUND_FONT_SHA256 = '7CB7D7BD109E618050D5622469723B192AD4B2587601CE7F7C98220017E984B8';
export const FREEPATS_SOUND_FONT_SHA256 = '3E39D100B1658AB2F6D8E2897072813C3972D5A5133EABEEC58E5A382C9DF95C';
export const FREEPATS_PROVENANCE = {
  licenseUrl: freePatsLicenseUrl,
  modificationNotesUrl: freePatsModificationNotesUrl,
  readmeUrl: freePatsReadmeUrl,
  sourceUrl: 'https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html',
  soundFontUrl: freePatsSoundFontUrl,
} as const;

const STRING_COUNT = 6;
const MIDI_DIVISION = 960;
const MIDI_TEMPO = 120;
const MIDI_TICKS_PER_SECOND = (MIDI_DIVISION * MIDI_TEMPO) / 60;
const MIN_NOTE_VELOCITY = 92;
const NOTE_VELOCITY_VARIATIONS = 17;
const BOOTSTRAP_MIDI_KEY = 48;
const BOOTSTRAP_NOTE_TICKS = 480;
// The SoundFont is silent outside these keys.
const LOWEST_RECORDED_KEY = 35;
const HIGHEST_RECORDED_KEY = 86;
const PITCH_WHEEL_STEPS = 16_383;
const PITCH_WHEEL_RANGE_SEMITONES = 48;
const PITCH_STEP_TICKS = 3;
const MIN_PITCH_STEP_SEMITONES = 0.02;
const SOUND_FONT_LOAD_TIMEOUT_MS = 15_000;

export interface SoundFontPitchPoint {
  semitones: number;
  /** Ticks after the start of the note. */
  ticks: number;
}

export interface SoundFontStepNote {
  /** One channel per string, so a bend cannot move a note with the same key on another string. */
  channel: number;
  durationTicks: number;
  key: number;
  pitch: SoundFontPitchPoint[];
  program: number;
  startTicks: number;
  velocity: number;
}

export interface SoundFontStep {
  bank: number;
  notes: SoundFontStepNote[];
  totalTicks: number;
}

const SILENT_STEP: SoundFontStep = { bank: FREEPATS_BANK, notes: [], totalTicks: 1 };

type AlphaTabModule = typeof import('@coderline/alphatab');

export function getNoteMidiKey(
  note: Pick<TabNoteEvent, 'string' | 'fret' | 'techniques'>,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): number {
  const key = getStringOpenMidi(note.string, tuningMidi)
    + note.fret
    + pitchShiftSemitones
    + getHarmonicShift(note);
  return Math.min(127, Math.max(0, key));
}

export function getSoundFontMasterVolume(volume: number): number {
  const safeVolume = Number.isFinite(volume) ? volume : 0;
  return Math.min(1, Math.max(0, safeVolume / 100));
}

export function getNoteVelocity(
  note: Pick<TabNoteEvent, 'fret' | 'startMs' | 'string' | 'trackId' | 'techniques'>,
): number {
  const identity = `${note.trackId}|${note.startMs}|${note.string}|${note.fret}`;
  let hash = 2_166_136_261;

  for (let index = 0; index < identity.length; index += 1) {
    hash ^= identity.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }

  const baseVelocity = MIN_NOTE_VELOCITY + ((hash >>> 0) % NOTE_VELOCITY_VARIATIONS);
  if (note.techniques?.some((technique) => technique.type === 'ghost-note')) {
    return Math.max(32, Math.round(baseVelocity * 0.5));
  }
  return baseVelocity;
}

/** Steps that follow a note's bend, slide, trill, or vibrato. A plain note has one step, at its written pitch. */
export function getNotePitchPoints(note: TabNoteEvent, durationTicks: number): SoundFontPitchPoint[] {
  const voice = buildSyntheticPluckVoiceMessage(note, 0);
  const points = [{ semitones: getVoicePitchOffset(voice, 0), ticks: 0 }];
  if (!voice.pitchCurve && !voice.startFrequency && !voice.targetFrequency && !voice.isVibrato) return points;

  for (let ticks = PITCH_STEP_TICKS; ticks < durationTicks; ticks += PITCH_STEP_TICKS) {
    const semitones = getVoicePitchOffset(voice, ticks / MIDI_TICKS_PER_SECOND);
    if (Math.abs(semitones - points[points.length - 1].semitones) >= MIN_PITCH_STEP_SEMITONES) {
      points.push({ semitones, ticks });
    }
  }
  return points;
}

export function createSoundFontStep(
  activeNotes: TabNoteEvent[],
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): SoundFontStep {
  // Playback stops at the end of the step, so it lasts the written length to let a palm-muted note fade.
  let totalTicks = 1;
  const notes = getPlayableAudioNotes(activeNotes).map((note) => {
    const startTicks = Math.max(0, Math.round(getNoteStartOffsetSeconds(note) * MIDI_TICKS_PER_SECOND));
    const writtenTicks = Math.max(1, Math.round(getNoteDurationSeconds(note) * MIDI_TICKS_PER_SECOND));
    totalTicks = Math.max(totalTicks, startTicks + writtenTicks);
    const durationTicks = Math.max(1, Math.round(getSoundingSeconds(note) * MIDI_TICKS_PER_SECOND));
    const soundingKey = getNoteMidiKey(note, tuningMidi, pitchShiftSemitones);
    const key = Math.min(HIGHEST_RECORDED_KEY, Math.max(LOWEST_RECORDED_KEY, soundingKey));

    return {
      channel: note.string - 1,
      durationTicks,
      key,
      pitch: getNotePitchPoints(note, durationTicks)
        .map(({ semitones, ticks }) => ({ semitones: semitones + soundingKey - key, ticks })),
      program: isLegatoNote(note) ? FREEPATS_LEGATO_PROGRAM : FREEPATS_PROGRAM,
      startTicks,
      velocity: getNoteVelocity(note),
    };
  });

  return {
    bank: FREEPATS_BANK,
    notes,
    totalTicks,
  };
}

function getPitchWheel(semitones: number): number {
  const position = (semitones / PITCH_WHEEL_RANGE_SEMITONES + 1) / 2;
  return Math.min(1, Math.max(0, position)) * PITCH_WHEEL_STEPS;
}

export function createSoundFontMidiFile(
  alphaTab: AlphaTabModule,
  step: SoundFontStep,
): import('@coderline/alphatab').midi.MidiFile {
  const midiFile = new alphaTab.midi.MidiFile();
  midiFile.division = MIDI_DIVISION;
  midiFile.format = alphaTab.midi.MidiFileFormat.SingleTrackMultiChannel;

  const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
  handler.addTempo(0, MIDI_TEMPO);
  const { ControllerType } = alphaTab.midi;
  new Map(step.notes.map((note) => [note.channel, note.program])).forEach((program, channel) => {
    handler.addControlChange(0, 0, channel, ControllerType.BankSelectCoarse, step.bank);
    handler.addControlChange(0, 0, channel, ControllerType.BankSelectFine, 0);
    handler.addProgramChange(0, 0, channel, program);
    // Registered parameter 0 is the pitch wheel range.
    handler.addControlChange(0, 0, channel, ControllerType.RegisteredParameterFine, 0);
    handler.addControlChange(0, 0, channel, ControllerType.RegisteredParameterCourse, 0);
    handler.addControlChange(0, 0, channel, ControllerType.DataEntryFine, 0);
    handler.addControlChange(0, 0, channel, ControllerType.DataEntryCoarse, PITCH_WHEEL_RANGE_SEMITONES);
  });
  step.notes.forEach((note) => {
    // Set the pitch before the attack, also for plain notes: a note that was cut off keeps its bend.
    note.pitch.forEach(({ semitones, ticks }) => {
      handler.addNoteBend(0, note.startTicks + ticks, note.channel, note.key, getPitchWheel(semitones));
    });
    handler.addNote(
      0,
      note.startTicks,
      note.durationTicks,
      note.key,
      note.velocity,
      note.channel,
    );
  });
  handler.finishTrack(0, step.totalTicks);
  return midiFile;
}

/**
 * alphaTab gives its silent metronome the channel after the last one used here, so this file
 * uses the last string's channel to keep every string audible. alphaTab only loads the samples of
 * programs in this file, so it has a note for each.
 */
export function createSoundFontBootstrapMidi(
  alphaTab: AlphaTabModule,
): import('@coderline/alphatab').midi.MidiFile {
  return createSoundFontMidiFile(alphaTab, {
    bank: FREEPATS_BANK,
    notes: [FREEPATS_LEGATO_PROGRAM, FREEPATS_PROGRAM].map((program, index) => ({
      channel: STRING_COUNT - 2 + index,
      durationTicks: BOOTSTRAP_NOTE_TICKS,
      key: BOOTSTRAP_MIDI_KEY,
      pitch: [],
      program,
      startTicks: 0,
      velocity: 1,
    })),
    totalTicks: BOOTSTRAP_NOTE_TICKS,
  });
}

class FreePatsPlayer {
  private api: import('@coderline/alphatab').AlphaTabApi | null = null;
  private alphaTab: AlphaTabModule | null = null;
  private attemptId = 0;
  private host: HTMLDivElement | null = null;
  private initializePromise: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private loadTimeout: number | null = null;
  private status: SoundFontLoadStatus = 'idle';

  getStatus = (): SoundFontLoadStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  initialize(): Promise<void> {
    if (this.initializePromise) return this.initializePromise;

    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Worker === 'undefined') {
      this.setStatus('error');
      return Promise.resolve();
    }

    this.attemptId += 1;
    const currentAttempt = this.attemptId;
    this.setStatus('loading');
    this.initializePromise = this.createPlayer(currentAttempt);
    return this.initializePromise;
  }

  play(
    activeNotes: TabNoteEvent[],
    volume: number,
    tuningMidi?: readonly number[],
    pitchShiftSemitones = 0,
  ): boolean {
    const player = this.api?.player;
    if (this.status !== 'ready' || !player || !this.alphaTab) return false;

    const step = createSoundFontStep(activeNotes, tuningMidi, pitchShiftSemitones);
    if (step.notes.length === 0) return false;

    player.masterVolume = getSoundFontMasterVolume(volume);
    player.playOneTimeMidiFile(createSoundFontMidiFile(this.alphaTab, step));
    return true;
  }

  stop(): void {
    this.api?.player?.stop();
  }

  private async createPlayer(attemptId: number): Promise<void> {
    try {
      const alphaTab = await import('@coderline/alphatab');
      if (attemptId !== this.attemptId) return;

      const host = document.createElement('div');
      host.hidden = true;
      host.setAttribute('aria-hidden', 'true');
      document.body.appendChild(host);

      const api = new alphaTab.AlphaTabApi(host, {
        core: {
          useWorkers: true,
        },
        player: {
          enableCursor: false,
          enableElementHighlighting: false,
          enableUserInteraction: false,
          playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
          soundFont: freePatsSoundFontUrl,
        },
      });

      this.alphaTab = alphaTab;
      this.api = api;
      this.host = host;
      api.error.on((error) => {
        if (attemptId !== this.attemptId) return;
        this.fail('Could not initialize the FreePats guitar sound.', error);
      });
      api.playerReady.on(() => {
        if (attemptId !== this.attemptId) return;
        this.clearLoadTimeout();
        if (this.status === 'loading') {
          // alphaTab loads its audio worklet on the first play, which would cut off the first note.
          api.player?.playOneTimeMidiFile(createSoundFontMidiFile(alphaTab, SILENT_STEP));
        }
        this.setStatus('ready');
      });
      api.soundFontLoaded.on(() => {
        if (attemptId !== this.attemptId) return;
        const player = api.player;
        if (!player) {
          this.fail('Could not prepare the FreePats guitar synthesizer.');
          return;
        }
        player.loadMidiFile(createSoundFontBootstrapMidi(alphaTab));
      });
      if (api.player) {
        holdLateSamples(api.player.output);
        api.player.soundFontLoadFailed.on((error) => {
          if (attemptId !== this.attemptId) return;
          this.fail('Could not load the FreePats guitar SoundFont.', error);
        });
      }
      this.loadTimeout = window.setTimeout(() => {
        if (attemptId !== this.attemptId) return;
        this.fail('The FreePats guitar sound timed out while loading.');
      }, SOUND_FONT_LOAD_TIMEOUT_MS);
    } catch (error) {
      if (attemptId !== this.attemptId) return;
      this.fail('Could not initialize the FreePats guitar sound.', error);
    }
  }

  private clearLoadTimeout(): void {
    if (this.loadTimeout === null) return;
    window.clearTimeout(this.loadTimeout);
    this.loadTimeout = null;
  }

  private destroyApi(): void {
    try {
      this.api?.destroy();
    } catch {
      // Ignore cleanup errors from partially initialized alphaTab instances.
    }
    this.api = null;
    this.alphaTab = null;
    this.host?.remove();
    this.host = null;
  }

  private fail(message: string, error?: unknown): void {
    this.attemptId += 1;
    this.clearLoadTimeout();
    this.destroyApi();
    this.initializePromise = null;
    console.error(message, error);
    this.setStatus('error');
  }

  private setStatus(status: SoundFontLoadStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.listeners.forEach((listener) => listener());
  }
}

const freePatsPlayer = new FreePatsPlayer();

export const getFreePatsStatus = freePatsPlayer.getStatus;
export const subscribeToFreePatsStatus = freePatsPlayer.subscribe;

export function initializeFreePatsPlayer(): Promise<void> {
  return freePatsPlayer.initialize();
}

export function playFreePatsStep(
  activeNotes: TabNoteEvent[],
  volume: number,
  tuningMidi?: readonly number[],
  pitchShiftSemitones = 0,
): boolean {
  return freePatsPlayer.play(activeNotes, volume, tuningMidi, pitchShiftSemitones);
}

export function stopFreePatsPlayer(): void {
  freePatsPlayer.stop();
}
