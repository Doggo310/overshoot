/** A ZIP that only stores. PNGs are compressed already, so there is nothing left to squeeze. */
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export class Zip {
  private parts: BlobPart[] = [];
  private index: BlobPart[] = [];
  private at = 0;
  private count = 0;
  private readonly stamp: [number, number];

  constructor(when = new Date()) {
    this.stamp = [(when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()];
  }
  get size() { return this.at; }

  async add(name: string, file: Blob) {
    const crc = crc32(new Uint8Array(await file.arrayBuffer()));
    if (this.at + file.size > 0xf0000000) throw new Error('zip-full'); // the plain format ends at 4 GB
    const label = new TextEncoder().encode(name);
    const common = [20, 0x800, 0, ...this.stamp];
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    common.forEach((v, i) => head.setUint16(4 + i * 2, v, true));
    [crc, file.size, file.size].forEach((v, i) => head.setUint32(14 + i * 4, v, true));
    head.setUint16(26, label.length, true);
    const row = new DataView(new ArrayBuffer(46));
    row.setUint32(0, 0x02014b50, true);
    row.setUint16(4, 20, true);
    common.forEach((v, i) => row.setUint16(6 + i * 2, v, true));
    [crc, file.size, file.size].forEach((v, i) => row.setUint32(16 + i * 4, v, true));
    row.setUint16(28, label.length, true);
    row.setUint32(42, this.at, true);
    this.parts.push(head.buffer, label, file);
    this.index.push(row.buffer, label);
    this.at += 30 + label.length + file.size;
    this.count++;
  }

  close(): Blob {
    const length = this.index.reduce((n, p) => n + (p as ArrayBuffer).byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, this.count, true);
    end.setUint16(10, this.count, true);
    end.setUint32(12, length, true);
    end.setUint32(16, this.at, true);
    return new Blob([...this.parts, ...this.index, end.buffer], { type: 'application/zip' });
  }
}
