import { crc32, inflateRawSync } from 'node:zlib';
import * as alphaTab from '@coderline/alphatab';

export interface SyntheticGpNoteSpec {
  string: 1 | 2 | 3 | 4 | 5 | 6;
  fret: number;
  dead?: boolean;
  tied?: boolean;
  /** Bend points as stored in the file: position from 0 to 60, and 100 for a whole step. */
  bend?: Array<[position: number, value: number]>;
  hammerPull?: boolean;
  /** Slide code as stored in GP4 files. GP3 files can only mark a slide to the next note. */
  slide?: number;
  /** Stored on the whole beat in GP3 files, and on the note in GP4 files. */
  vibrato?: boolean;
  /** Harmonic code as stored in GP4 files. GP3 files only tell 1 (natural) from the rest (artificial). */
  harmonic?: number;
  /** GP4 only. */
  palmMute?: boolean;
  /** GP4 only: the other fret, and the speed code (1 to 3 for 16th, 32nd, and 64th notes). */
  trill?: [fret: number, speed: number];
  /** Stored on the whole beat. */
  tap?: boolean;
  /** Grace note before this one: its fret (-1 for a muted one), 1 to slide, 2 to bend, or 3 to hammer into this note, and its length code. */
  grace?: [fret: number, lead: number, length?: number];
}

export interface SyntheticGpBeatSpec {
  durationByte?: number;
  tempoChange?: number;
  /** Vibrato over the whole beat, made with the tremolo bar. */
  barVibrato?: boolean;
  /** Tremolo bar points, stored like a bend. GP4 only. */
  bar?: SyntheticGpNoteSpec['bend'];
  /** Tremolo bar depth, 100 for a whole step. GP3 only, and not together with tapping. */
  dip?: number;
  notes: SyntheticGpNoteSpec[];
}

export interface SyntheticGpTrackSpec {
  name: string;
  program: number;
  tuning?: number[];
  capo?: number;
  measures: SyntheticGpBeatSpec[][];
}

export interface SyntheticGpSongSpec {
  version: 'gp3' | 'gp4';
  title: string;
  artist?: string;
  tempo?: number;
  timeSignatures?: Array<{ measure: number; numerator: number; denominator: number }>;
  /** Repeat signs by bar. `extraPasses` and `lastEndingPass` are stored the way the file format counts them. */
  repeats?: Array<{ measure: number; start?: boolean; extraPasses?: number; lastEndingPass?: number }>;
  tracks: SyntheticGpTrackSpec[];
}

const STANDARD_TUNING = [64, 59, 55, 50, 45, 40];

class BinaryBuilder {
  private readonly chunks: Uint8Array[] = [];
  private readonly encoder = new TextEncoder();

  writeUnsignedByte(value: number): void {
    this.chunks.push(new Uint8Array([value & 0xff]));
  }

  writeByte(value: number): void {
    const buffer = new ArrayBuffer(1);
    new DataView(buffer).setInt8(0, value);
    this.chunks.push(new Uint8Array(buffer));
  }

  writeBoolean(value: boolean): void {
    this.writeUnsignedByte(value ? 1 : 0);
  }

  writeInt(value: number): void {
    const buffer = new ArrayBuffer(4);
    new DataView(buffer).setInt32(0, value, true);
    this.chunks.push(new Uint8Array(buffer));
  }

  writeZeros(count: number): void {
    this.chunks.push(new Uint8Array(count));
  }

  writeStringByte(text: string, fixedSize: number): void {
    const encoded = this.encoder.encode(text).slice(0, fixedSize);
    this.writeUnsignedByte(encoded.length);
    const padded = new Uint8Array(fixedSize);
    padded.set(encoded);
    this.chunks.push(padded);
  }

  writeStringInteger(text: string): void {
    const encoded = this.encoder.encode(text);
    this.writeInt(encoded.length);
    this.chunks.push(encoded);
  }

  writeStringByteSizeOfInteger(text: string): void {
    const encoded = this.encoder.encode(text);
    this.writeInt(encoded.length + 1);
    this.writeUnsignedByte(encoded.length);
    this.chunks.push(encoded);
  }

  toArrayBuffer(): ArrayBuffer {
    const totalLength = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of this.chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result.buffer;
  }
}

export function buildSyntheticGuitarProBinary(spec: SyntheticGpSongSpec): ArrayBuffer {
  const writer = new BinaryBuilder();
  const label = spec.version === 'gp3'
    ? 'FICHIER GUITAR PRO v3.00'
    : 'FICHIER GUITAR PRO v4.06';
  writer.writeStringByte(label, 30);

  // Song info (8 string fields + comment count)
  writer.writeStringByteSizeOfInteger(spec.title);
  writer.writeStringByteSizeOfInteger(''); // subtitle
  writer.writeStringByteSizeOfInteger(spec.artist ?? '');
  writer.writeStringByteSizeOfInteger(''); // album
  writer.writeStringByteSizeOfInteger(''); // author
  writer.writeStringByteSizeOfInteger(''); // copyright
  writer.writeStringByteSizeOfInteger(''); // tab author
  writer.writeStringByteSizeOfInteger(''); // instructions
  writer.writeInt(0); // comment count

  writer.writeBoolean(false); // triplet feel
  if (spec.version === 'gp4') {
    writer.writeInt(0); // lyrics track
    for (let i = 0; i < 5; i += 1) {
      writer.writeInt(0);
      writer.writeStringInteger('');
    }
  }

  writer.writeInt(spec.tempo ?? 120);
  writer.writeByte(0); // key
  writer.writeZeros(3);
  if (spec.version === 'gp4') {
    writer.writeByte(0); // octave
  }

  // 64 MIDI channels (12 bytes each: 4-byte program + 8 bytes metadata)
  for (let channel = 0; channel < 64; channel += 1) {
    const track = spec.tracks[channel];
    writer.writeInt(track ? track.program : 0);
    writer.writeZeros(8);
  }

  const measureCount = Math.max(1, ...spec.tracks.map((track) => track.measures.length));
  writer.writeInt(measureCount);
  writer.writeInt(spec.tracks.length);

  const signaturesByMeasure = new Map(
    (spec.timeSignatures ?? [{ measure: 1, numerator: 4, denominator: 4 }])
      .map((sig) => [sig.measure, sig]),
  );
  for (let measure = 1; measure <= measureCount; measure += 1) {
    const sig = signaturesByMeasure.get(measure);
    const repeat = spec.repeats?.find((candidate) => candidate.measure === measure);
    writer.writeUnsignedByte(
      (sig ? 0x03 : 0) // numerator + denominator
      | (repeat?.start ? 0x04 : 0)
      | (repeat?.extraPasses === undefined ? 0 : 0x08)
      | (repeat?.lastEndingPass === undefined ? 0 : 0x10),
    );
    if (sig) {
      writer.writeByte(sig.numerator);
      writer.writeByte(sig.denominator);
    }
    if (repeat?.extraPasses !== undefined) writer.writeByte(repeat.extraPasses);
    if (repeat?.lastEndingPass !== undefined) writer.writeUnsignedByte(repeat.lastEndingPass);
  }

  // Track definitions
  spec.tracks.forEach((track, index) => {
    const tuning = track.tuning ?? STANDARD_TUNING;
    writer.writeUnsignedByte(0); // flags
    writer.writeStringByte(track.name, 40);
    writer.writeInt(tuning.length);
    for (let s = 0; s < 7; s += 1) {
      writer.writeInt(tuning[s] ?? 0);
    }
    writer.writeInt(1); // port
    writer.writeInt(index + 1); // primary channel (1-based)
    writer.writeInt(index + 1); // effects channel
    writer.writeInt(24); // frets
    writer.writeInt(track.capo ?? 0);
    writer.writeZeros(4); // color
  });

  // Measures interleaved by measure then track
  for (let measureIndex = 0; measureIndex < measureCount; measureIndex += 1) {
    for (const track of spec.tracks) {
      const beats = track.measures[measureIndex] ?? [{ notes: [] }];
      writer.writeInt(beats.length);
      for (const beat of beats) {
        const beatNote = spec.version === 'gp3' ? beat.notes[0] : undefined;
        const isTapped = beat.notes.some((note) => note.tap);
        const beatEffects = (beatNote?.vibrato ? 0x01 : 0)
          | (beat.barVibrato ? 0x02 : 0)
          | (isTapped || beat.dip ? 0x20 : 0)
          | (beatNote?.harmonic === 1 ? 0x04 : beatNote?.harmonic ? 0x08 : 0);
        writer.writeUnsignedByte((beat.tempoChange ? 0x10 : 0) | (beatEffects || beat.bar ? 0x08 : 0)); // beat flags
        writer.writeByte(beat.durationByte ?? 0); // quarter note default
        if (beatEffects || beat.bar) {
          writer.writeUnsignedByte(beatEffects);
          if (spec.version === 'gp4') writer.writeUnsignedByte(beat.bar ? 0x04 : 0);
          if (isTapped || beat.dip) writer.writeUnsignedByte(isTapped ? 1 : 0);
          if (spec.version === 'gp3' && (isTapped || beat.dip)) writer.writeInt(beat.dip ?? 0);
          if (beat.bar) writeBendPoints(writer, beat.bar);
        }
        if (beat.tempoChange) {
          for (let value = 0; value < 7; value += 1) writer.writeByte(-1); // unchanged mix values
          writer.writeInt(beat.tempoChange);
          writer.writeByte(0); // transition length
          if (spec.version === 'gp4') writer.writeByte(0); // apply to all tracks
        }

        let stringFlags = 0;
        const notesByBit = new Map<number, SyntheticGpNoteSpec>();
        for (const note of beat.notes) {
          const bit = 7 - note.string;
          stringFlags |= 1 << bit;
          notesByBit.set(bit, note);
        }
        writer.writeUnsignedByte(stringFlags);

        for (let bit = 6; bit >= 0; bit -= 1) {
          const note = notesByBit.get(bit);
          if (!note) continue;
          const hasEffects = Boolean(
            note.bend || note.hammerPull || note.slide || note.grace
            || (spec.version === 'gp4' && (note.vibrato || note.harmonic || note.palmMute || note.trill)),
          );
          writer.writeUnsignedByte(0x20 | (hasEffects ? 0x08 : 0)); // note type + fret present
          writer.writeUnsignedByte(note.dead ? 0x03 : note.tied ? 0x02 : 0x01);
          writer.writeByte(note.fret);
          if (!hasEffects) continue;
          writer.writeUnsignedByte(
            (note.bend ? 0x01 : 0)
            | (note.hammerPull ? 0x02 : 0)
            | (note.slide && spec.version === 'gp3' ? 0x04 : 0)
            | (note.grace ? 0x10 : 0),
          );
          if (spec.version === 'gp4') {
            writer.writeUnsignedByte(
              (note.palmMute ? 0x02 : 0)
              | (note.slide ? 0x08 : 0)
              | (note.harmonic ? 0x10 : 0)
              | (note.trill ? 0x20 : 0)
              | (note.vibrato ? 0x40 : 0),
            );
          }
          if (note.bend) {
            writeBendPoints(writer, note.bend);
          }
          if (note.grace) {
            writer.writeByte(note.grace[0]);
            writer.writeByte(6); // loudness
            writer.writeByte(note.grace[1]);
            writer.writeByte(note.grace[2] ?? 1);
          }
          if (note.slide && spec.version === 'gp4') writer.writeByte(note.slide);
          if (note.harmonic && spec.version === 'gp4') writer.writeByte(note.harmonic);
          if (spec.version === 'gp4') note.trill?.forEach((value) => writer.writeByte(value));
        }
      }
    }
  }

  return writer.toArrayBuffer();
}

function writeBendPoints(writer: BinaryBuilder, points: NonNullable<SyntheticGpNoteSpec['bend']>): void {
  writer.writeByte(1); // bend type
  writer.writeInt(100); // height
  writer.writeInt(points.length);
  points.forEach(([position, value]) => {
    writer.writeInt(position);
    writer.writeInt(value);
    writer.writeByte(0); // vibrato
  });
}

export function createSyntheticGp3MultiTrackBuffer(): ArrayBuffer {
  return buildSyntheticGuitarProBinary({
    version: 'gp3',
    title: 'Synthetic GP3 Suite',
    artist: 'TabRebel Tests',
    tempo: 112,
    timeSignatures: [
      { measure: 1, numerator: 4, denominator: 4 },
      { measure: 2, numerator: 3, denominator: 4 },
    ],
    tracks: [
      {
        name: 'Guitar 1 (Lead)!',
        program: 27, // Clean electric guitar
        measures: [
          [
            { notes: [{ string: 6, fret: 0 }, { string: 5, fret: 2 }] },
            { notes: [{ string: 4, fret: 2 }] },
            { notes: [{ string: 3, fret: 1 }] },
            { notes: [{ string: 2, fret: 0 }] },
          ],
          [
            { notes: [{ string: 1, fret: 0 }] },
            { notes: [{ string: 1, fret: 3 }] },
            { notes: [{ string: 1, fret: 5 }] },
          ],
        ],
      },
      {
        name: 'Guitar 2',
        program: 25, // Acoustic steel guitar
        measures: [
          [{ notes: [{ string: 5, fret: 3 }] }, { notes: [{ string: 4, fret: 2 }] }],
          [{ notes: [{ string: 3, fret: 0 }] }],
        ],
      },
      {
        name: 'Bass',
        program: 33, // Electric bass (non-guitar)
        tuning: [43, 38, 33, 28],
        measures: [[{ notes: [{ string: 4, fret: 0 }] }], [{ notes: [{ string: 4, fret: 3 }] }]],
      },
      {
        name: 'Synth Pad',
        program: 89, // Pad (non-guitar)
        measures: [[{ notes: [{ string: 1, fret: 0 }] }], [{ notes: [{ string: 1, fret: 2 }] }]],
      },
    ],
  });
}

export function createSyntheticGp3NoGuitarBuffer(): ArrayBuffer {
  return buildSyntheticGuitarProBinary({
    version: 'gp3',
    title: 'Piano Only',
    tempo: 100,
    tracks: [
      {
        name: 'Acoustic Grand Piano',
        program: 0,
        measures: [[{ notes: [{ string: 1, fret: 0 }] }]],
      },
    ],
  });
}

export function createSyntheticGp4SingleTrackBuffer(measureCount = 12): ArrayBuffer {
  const measures: SyntheticGpBeatSpec[][] = Array.from({ length: measureCount }, (_, measureIndex) => [
    { notes: [{ string: 6, fret: measureIndex % 12 }] },
    { notes: [{ string: 5, fret: (measureIndex + 2) % 12 }] },
    { notes: [{ string: 4, fret: 0, dead: true }] },
    { notes: [{ string: 3, fret: (measureIndex + 4) % 12 }] },
    { notes: [{ string: 2, fret: (measureIndex + 5) % 12 }] },
    { notes: [{ string: 1, fret: (measureIndex + 7) % 12 }] },
  ]);
  return buildSyntheticGuitarProBinary({
    version: 'gp4',
    title: 'Synthetic GP4 Study',
    artist: 'TabRebel Tests',
    tempo: 124,
    tracks: [
      {
        name: 'Lead Guitar',
        program: 29, // Overdriven guitar
        measures,
      },
    ],
  });
}

export function createSyntheticGp4MultiTrackBuffer(): ArrayBuffer {
  const rhythmMeasures: SyntheticGpBeatSpec[][] = Array.from({ length: 4 }, () => [
    { notes: [{ string: 6, fret: 3 }, { string: 5, fret: 5 }] },
    { notes: [{ string: 6, fret: 0, dead: true }] },
    { notes: [{ string: 4, fret: 5 }] },
  ]);
  const harmonicsMeasures: SyntheticGpBeatSpec[][] = [
    [
      { notes: [{ string: 1, fret: 12 }] },
      { notes: [{ string: 2, fret: 12 }] },
      { notes: [{ string: 3, fret: 12 }] },
      { notes: [{ string: 4, fret: 12 }] },
    ],
    [
      { notes: [{ string: 1, fret: 7 }] },
      { notes: [{ string: 2, fret: 7 }] },
      { notes: [{ string: 3, fret: 7 }] },
      { notes: [{ string: 4, fret: 7 }] },
    ],
  ];
  const supportMeasures: SyntheticGpBeatSpec[][] = Array.from({ length: 4 }, (_, index) => [
    { notes: [{ string: 3, fret: index + 2 }] },
    { notes: [{ string: 2, fret: index + 3 }] },
    { notes: [{ string: 1, fret: index + 5 }] },
  ]);

  return buildSyntheticGuitarProBinary({
    version: 'gp4',
    title: 'Synthetic Multi-Track GP4',
    artist: 'TabRebel Tests',
    tempo: 118,
    tracks: [
      { name: 'Rhythm Guitar', program: 27, measures: rhythmMeasures },
      { name: 'Harmonics', program: 31, measures: harmonicsMeasures },
      { name: 'Support Arrangement', program: 24, measures: supportMeasures },
      { name: 'Bass', program: 33, tuning: [43, 38, 33, 28], measures: [[{ notes: [{ string: 4, fret: 0 }] }]] },
      { name: 'Drums', program: 0, measures: [[{ notes: [{ string: 6, fret: 0 }] }]] },
    ],
  });
}

export function createSyntheticAlphaTabGpBuffer(tempo = 128): ArrayBuffer {
  return buildAlphaTabGpBuffer([
    '\\title "Synthetic AlphaTab Study"',
    '\\artist "TabRebel Tests"',
    `\\tempo ${tempo}`,
    '\\instrument 25',
    '\\tuning E4 B3 G3 D3 A2 E2',
    '.',
    '0.6 2.5 2.4 1.3 | 0.2 0.1 3.1 5.1',
  ].join('\n'));
}

/** Values in a GP file that alphaTab does not write like Guitar Pro. */
export interface GpFileLengths {
  /** Writes tremolo bar moves as properties of the beat, as in GPX files. */
  hasBarProperties?: boolean;
  /** Value halfway through every bend, as 100 for a whole step. */
  bendMiddle?: number;
  /** How long the grace notes before each main note take together, as a note value, dots, and a tuplet. */
  grace?: { duration: number; dots?: number; tuplet?: [number, number] };
  /** Speed of every trill, as 480 for quarter notes. */
  trill?: number;
}

export function buildAlphaTabGpBuffer(tex: string, { grace = { duration: 32 }, trill, hasBarProperties, bendMiddle }: GpFileLengths = {}): ArrayBuffer {
  const importer = new alphaTab.importer.AlphaTexImporter();
  const settings = new alphaTab.Settings();
  importer.initFromString(tex, settings);
  const score = importer.readScore();
  const exporter = new alphaTab.exporter.Gp7Exporter();
  const bytes = Uint8Array.from(exporter.export(score, settings));
  return editGpScore(bytes, (xml) => {
    const edited = setGpFileLengths(xml, grace, trill).replace(
      /(<Property name="BendMiddleValue">\s*<Float>)[^<]*/g,
      (property, start: string) => (bendMiddle === undefined ? property : start + bendMiddle),
    );
    return hasBarProperties ? moveBarsToProperties(edited) : edited;
  });
}

function moveBarsToProperties(xml: string): string {
  return xml.replace(/<Beat\s[\s\S]*?<\/Beat>/g, (beat) => {
    const bar = beat.match(/<Whammy\s([^>]*?)\/?>(?:\s*<\/Whammy>)?/);
    if (!bar) return beat;
    const values = [...bar[1].matchAll(/(\w)(\w*)="([^"]*)"/g)].map(([, first, rest, value]) => (
      `<Property name="WhammyBar${first.toUpperCase()}${rest}"><Float>${value}</Float></Property>`
    ));
    const properties = `<Properties><Property name="WhammyBar"><Enable/></Property>${values.join('')}</Properties>`;
    return beat.replace(bar[0], '').replace('</Beat>', `${properties}</Beat>`);
  });
}

function setGpFileLengths(xml: string, grace: Required<GpFileLengths>['grace'], trill?: number): string {
  const { duration, dots, tuplet } = grace;
  const noteValue = duration === 8 ? 'Eighth' : `${duration}${duration === 32 ? 'nd' : 'th'}`;
  const rhythm = [
    `<Rhythm id="grace"><NoteValue>${noteValue}</NoteValue>`,
    dots ? `<AugmentationDot count="${dots}"/>` : '',
    tuplet ? `<PrimaryTuplet num="${tuplet[0]}" den="${tuplet[1]}"/>` : '',
    '</Rhythm></Rhythms>',
  ].join('');
  const speed = `<XProperties><XProperty id="688062467"><Int>${trill}</Int></XProperty></XProperties>`;
  return xml
    .replace('</Rhythms>', rhythm)
    .replace(/<Beat\s[\s\S]*?<\/Beat>/g, (beat) => (
      beat.includes('<GraceNotes>') ? beat.replace(/<Rhythm\s[^>]*>/, (tag) => tag.replace(/ref="[^"]*"/, 'ref="grace"')) : beat
    ))
    .replace(/<\/Trill>/g, (end) => (trill === undefined ? end : end + speed));
}

/** Changes the score inside a GP file, which is a zip file. */
function editGpScore(file: Uint8Array, edit: (xml: string) => string): ArrayBuffer {
  const headerLength = 30;
  const input = Buffer.from(file);
  const output: Buffer[] = [];
  let offset = 0;
  while (input.readUInt32LE(offset) === 0x04034b50) {
    const header = Buffer.from(input.subarray(offset, offset + headerLength));
    const nameStart = offset + headerLength;
    const dataStart = nameStart + header.readUInt16LE(26) + header.readUInt16LE(28);
    const dataEnd = dataStart + header.readUInt32LE(18);
    const name = input.subarray(nameStart, dataStart);
    let data = inflateRawSync(input.subarray(dataStart, dataEnd));
    if (name.toString().endsWith('score.gpif')) data = Buffer.from(edit(data.toString('utf8')));
    header.writeUInt16LE(0, 8);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    output.push(header, name, data);
    offset = dataEnd;
  }
  // alphaTab stops at the first record that is not a file.
  return Uint8Array.from(Buffer.concat([...output, input.subarray(offset)])).buffer;
}
