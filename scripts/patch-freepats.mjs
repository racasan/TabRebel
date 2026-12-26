import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const soundFontPath = resolve(
  process.argv[2] ??
    'src/assets/soundfonts/freepats-clean/EGuitarFSBS-bridge-clean-small-tabrebel.sf2',
);

const ORIGINAL_SHA256 =
  '7CB7D7BD109E618050D5622469723B192AD4B2587601CE7F7C98220017E984B8';
const GENERATOR_RECORD_SIZE = 4;
const ADDED_GENERATOR_COUNT = 3;
const TARGET_ENVELOPE = [
  { operator: 34, amount: -10_759 }, // 2 ms attack
  { operator: 36, amount: 2_400 }, // 4-second decay to -100 dB
  { operator: 37, amount: 1_000 }, // -100 dB sustain
  { operator: 38, amount: -2_400 }, // 250 ms release
];
const LEGATO_NAME = 'EGuitar Legato';
const LEGATO_PROGRAM = 1;
const LEGATO_SETTINGS = [
  { operator: 0, amount: 5_292 }, // Start 120 ms after the pick
  { operator: 8, amount: 9_908 }, // 2.5 kHz low-pass filter, against the rest of the pick's click
  { operator: 34, amount: -8_359 }, // 8 ms attack
  ...TARGET_ENVELOPE.slice(1),
  { operator: 48, amount: 30 }, // 3 dB quieter
];
/** Frames before the pick in each sample, so that every string sounds on time. */
const SILENT_STARTS = [352, 363, 0, 1_815, 946, 209, 352, 0, 154, 0, 0, 253, 352];
const START_OPERATOR = 0;
const INSTRUMENT_OPERATOR = 41;
const RECORD_SIZES = { phdr: 38, pbag: 4, pgen: 4, inst: 22, ibag: 4, igen: 4 };

function digest(buffer) {
  return createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

function readChunks(buffer) {
  const chunks = [];

  function visit(start, end, parent) {
    let offset = start;
    while (offset + 8 <= end) {
      const id = buffer.toString('ascii', offset, offset + 4);
      const size = buffer.readUInt32LE(offset + 4);
      const dataStart = offset + 8;
      const dataEnd = dataStart + size;

      if (dataEnd > buffer.length) {
        throw new Error(`Invalid ${id} chunk size.`);
      }

      const type = id === 'RIFF' || id === 'LIST'
        ? buffer.toString('ascii', dataStart, dataStart + 4)
        : undefined;
      const chunk = {
        dataEnd,
        dataStart,
        headerStart: offset,
        id,
        parent,
        size,
        type,
      };
      chunks.push(chunk);

      if (type) {
        visit(dataStart + 4, dataEnd, chunk);
      }

      offset = dataEnd + (size % 2);
    }
  }

  visit(0, buffer.length, undefined);
  return chunks;
}

function findChunk(chunks, id, type) {
  const chunk = chunks.find((entry) =>
    entry.id === id && (type === undefined || entry.type === type));
  if (!chunk) throw new Error(`Missing ${type ?? id} chunk.`);
  return chunk;
}

function readInstrumentGlobalEnvelope(buffer, chunks) {
  const ibag = findChunk(chunks, 'ibag');
  const igen = findChunk(chunks, 'igen');
  const firstGeneratorIndex = buffer.readUInt16LE(ibag.dataStart);
  const nextGeneratorIndex = buffer.readUInt16LE(ibag.dataStart + 4);
  const generators = [];

  for (let index = firstGeneratorIndex; index < nextGeneratorIndex; index += 1) {
    const offset = igen.dataStart + index * GENERATOR_RECORD_SIZE;
    generators.push({
      amount: buffer.readInt16LE(offset + 2),
      operator: buffer.readUInt16LE(offset),
    });
  }

  return generators;
}

function matchesTargetEnvelope(generators) {
  return TARGET_ENVELOPE.every((target) =>
    generators.some((generator) =>
      generator.operator === target.operator && generator.amount === target.amount));
}

function createGeneratorBuffer(generators) {
  const result = Buffer.alloc(generators.length * GENERATOR_RECORD_SIZE);
  generators.forEach((generator, index) => {
    const offset = index * GENERATOR_RECORD_SIZE;
    result.writeUInt16LE(generator.operator, offset);
    result.writeInt16LE(generator.amount, offset + 2);
  });
  return result;
}

function patchEnvelope(original) {
  const chunks = readChunks(original);
  const currentEnvelope = readInstrumentGlobalEnvelope(original, chunks);
  if (matchesTargetEnvelope(currentEnvelope)) return original;

  if (
    digest(original) !== ORIGINAL_SHA256 ||
    currentEnvelope.length !== 1 ||
    currentEnvelope[0].operator !== 38 ||
    currentEnvelope[0].amount !== 165
  ) {
    throw new Error('The SoundFont does not match the verified FreePats source bank.');
  }

  const working = Buffer.from(original);
  const pdta = findChunk(chunks, 'LIST', 'pdta');
  const igen = findChunk(chunks, 'igen');
  const ibag = findChunk(chunks, 'ibag');
  const riff = findChunk(chunks, 'RIFF', 'sfbk');
  const addedBytes = ADDED_GENERATOR_COUNT * GENERATOR_RECORD_SIZE;

  for (let offset = ibag.dataStart; offset < ibag.dataEnd; offset += 4) {
    const generatorIndex = working.readUInt16LE(offset);
    if (generatorIndex > 0) {
      working.writeUInt16LE(generatorIndex + ADDED_GENERATOR_COUNT, offset);
    }
  }

  working.writeUInt32LE(igen.size + addedBytes, igen.headerStart + 4);
  working.writeUInt32LE(pdta.size + addedBytes, pdta.headerStart + 4);
  working.writeUInt32LE(riff.size + addedBytes, riff.headerStart + 4);

  const patched = Buffer.concat([
    working.subarray(0, igen.dataStart),
    createGeneratorBuffer(TARGET_ENVELOPE),
    working.subarray(igen.dataStart + GENERATOR_RECORD_SIZE),
  ]);
  if (!matchesTargetEnvelope(readInstrumentGlobalEnvelope(patched, readChunks(patched)))) {
    throw new Error('The revised envelope could not be verified.');
  }
  return patched;
}

/**
 * Skips the silence before the pick in each sample, and adds a second program that plays the same samples from just after the pick, for notes that
 * are not picked. It copies the first instrument's zones and changes only their shared settings.
 */
function trimStartsAndAddLegato(original) {
  const chunks = readChunks(original);
  const records = Object.fromEntries(Object.entries(RECORD_SIZES).map(([id, size]) => {
    const { dataStart, dataEnd } = findChunk(chunks, id);
    const items = [];
    for (let offset = dataStart; offset < dataEnd; offset += size) {
      items.push(Buffer.from(original.subarray(offset, offset + size)));
    }
    // The last record of each list only marks its end.
    return [id, { items: items.slice(0, -1), end: items.at(-1) }];
  }));
  if (records.phdr.items.length === 2 && records.inst.items.length === 2) return original;
  if (records.phdr.items.length !== 1 || records.inst.items.length !== 1) {
    throw new Error('The SoundFont does not have the expected single program.');
  }

  const { phdr, pbag, pgen, inst, ibag, igen } = records;
  const zoneCount = ibag.items.length;
  if (zoneCount !== SILENT_STARTS.length + 1) throw new Error('The SoundFont does not have the expected samples.');
  // The first zone holds the shared settings. In the others the key range has to stay first.
  SILENT_STARTS.forEach((amount, index) => {
    const keyRangeIndex = ibag.items[index + 1].readUInt16LE(0) + index;
    igen.items.splice(keyRangeIndex + 1, 0, createGeneratorBuffer([{ operator: START_OPERATOR, amount }]));
    ibag.items[index + 1].writeUInt16LE(keyRangeIndex, 0);
  });
  const [generatorCount, instrumentGeneratorCount] = [pgen.items.length, igen.items.length];
  const firstZoneGenerators = ibag.items[1].readUInt16LE(0);

  const program = Buffer.from(phdr.items[0]);
  program.fill(0, 0, 20).write(LEGATO_NAME, 0, 'ascii');
  program.writeUInt16LE(LEGATO_PROGRAM, 20);
  program.writeUInt16LE(pbag.items.length, 24);
  pbag.items.push(Buffer.from(pbag.end));
  pgen.items.slice(0, generatorCount).forEach((generator) => {
    const copy = Buffer.from(generator);
    if (copy.readUInt16LE(0) === INSTRUMENT_OPERATOR) copy.writeUInt16LE(1, 2);
    pgen.items.push(copy);
  });
  phdr.items.push(program);

  const instrument = Buffer.from(inst.items[0]);
  instrument.fill(0, 0, 20).write(LEGATO_NAME, 0, 'ascii');
  instrument.writeUInt16LE(zoneCount, 20);
  inst.items.push(instrument);
  igen.items.push(createGeneratorBuffer(LEGATO_SETTINGS), ...igen.items.slice(firstZoneGenerators));
  ibag.items.slice(0, zoneCount).forEach((zone, index) => {
    const copy = Buffer.from(zone);
    copy.writeUInt16LE(index === 0
      ? instrumentGeneratorCount
      : instrumentGeneratorCount + LEGATO_SETTINGS.length + zone.readUInt16LE(0) - firstZoneGenerators, 0);
    ibag.items.push(copy);
  });

  phdr.end.writeUInt16LE(pbag.items.length, 24);
  pbag.end.writeUInt16LE(pgen.items.length, 0);
  inst.end.writeUInt16LE(ibag.items.length, 20);
  ibag.end.writeUInt16LE(Buffer.concat(igen.items).length / GENERATOR_RECORD_SIZE, 0);

  const pdta = findChunk(chunks, 'LIST', 'pdta');
  const lists = chunks.filter((chunk) => chunk.parent === pdta).map((chunk) => {
    const list = records[chunk.id];
    const data = list
      ? Buffer.concat([...list.items, list.end])
      : original.subarray(chunk.dataStart, chunk.dataEnd);
    const header = Buffer.alloc(8);
    header.write(chunk.id, 0, 'ascii');
    header.writeUInt32LE(data.length, 4);
    return Buffer.concat([header, data]);
  });
  const patched = Buffer.concat([original.subarray(0, pdta.dataStart + 4), ...lists]);
  patched.writeUInt32LE(patched.length - pdta.dataStart, pdta.headerStart + 4);
  patched.writeUInt32LE(patched.length - 8, 4);
  return patched;
}

const original = await readFile(soundFontPath);
const patched = trimStartsAndAddLegato(patchEnvelope(original));
if (patched.equals(original)) {
  console.log(`FreePats SoundFont already patched: ${digest(original)}`);
} else {
  await writeFile(soundFontPath, patched);
  console.log(`Patched FreePats SoundFont: ${digest(patched)}`);
}
