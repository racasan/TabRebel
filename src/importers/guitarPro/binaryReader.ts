export class BinaryReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  private offset = 0;

  constructor(buffer: ArrayBuffer) {
    this.view = new DataView(buffer);
    this.bytes = new Uint8Array(buffer);
  }

  get position(): number {
    return this.offset;
  }

  readUnsignedByte(): number {
    this.require(1);
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  readByte(): number {
    this.require(1);
    const value = this.view.getInt8(this.offset);
    this.offset += 1;
    return value;
  }

  readBoolean(): boolean {
    return this.readUnsignedByte() === 1;
  }

  readInt(): number {
    this.require(4);
    const value = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return value;
  }

  readString(size: number, length = size): string {
    this.require(size);
    const usableLength = Math.max(0, Math.min(length, size));
    const slice = this.bytes.slice(this.offset, this.offset + usableLength);
    this.offset += size;
    return decodeBytes(slice).replace(/\0+$/g, '');
  }

  readStringByte(size: number): string {
    const length = this.readUnsignedByte();
    return this.readString(size, length);
  }

  readStringInteger(): string {
    const length = this.readInt();
    return this.readString(Math.max(0, length), length);
  }

  readStringByteSizeOfInteger(): string {
    const size = this.readInt() - 1;
    return this.readStringByte(Math.max(0, size));
  }

  skip(bytes: number): void {
    this.require(bytes);
    this.offset += bytes;
  }

  private require(bytes: number): void {
    if (!Number.isFinite(bytes) || bytes < 0 || this.offset + bytes > this.view.byteLength) {
      throw new Error('Unexpected end of Guitar Pro file.');
    }
  }
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

function decodeBytes(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes).trimEnd();
}
