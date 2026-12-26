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

function createTargetEnvelopeBuffer() {
  const result = Buffer.alloc(TARGET_ENVELOPE.length * GENERATOR_RECORD_SIZE);
  TARGET_ENVELOPE.forEach((generator, index) => {
    const offset = index * GENERATOR_RECORD_SIZE;
    result.writeUInt16LE(generator.operator, offset);
    result.writeInt16LE(generator.amount, offset + 2);
  });
  return result;
}

const original = await readFile(soundFontPath);
const originalChunks = readChunks(original);
const currentEnvelope = readInstrumentGlobalEnvelope(original, originalChunks);

if (matchesTargetEnvelope(currentEnvelope)) {
  console.log(`FreePats envelope already patched: ${digest(original)}`);
  process.exit(0);
}

if (
  digest(original) !== ORIGINAL_SHA256 ||
  currentEnvelope.length !== 1 ||
  currentEnvelope[0].operator !== 38 ||
  currentEnvelope[0].amount !== 165
) {
  throw new Error('The SoundFont does not match the verified FreePats source bank.');
}

const working = Buffer.from(original);
const pdta = findChunk(originalChunks, 'LIST', 'pdta');
const igen = findChunk(originalChunks, 'igen');
const ibag = findChunk(originalChunks, 'ibag');
const riff = findChunk(originalChunks, 'RIFF', 'sfbk');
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
  createTargetEnvelopeBuffer(),
  working.subarray(igen.dataStart + GENERATOR_RECORD_SIZE),
]);
const patchedEnvelope = readInstrumentGlobalEnvelope(patched, readChunks(patched));

if (!matchesTargetEnvelope(patchedEnvelope)) {
  throw new Error('The revised envelope could not be verified.');
}

await writeFile(soundFontPath, patched);
console.log(`Patched FreePats envelope: ${digest(patched)}`);
