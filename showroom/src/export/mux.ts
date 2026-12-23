/**
 * Encoded frames in, a playable file out. Only what one constant-frame-rate video track needs:
 * MP4 (H.264) with the index up front, and WebM (VP9 / VP8) with cues, so both can be scrubbed.
 */
export interface Sample {
  data: Uint8Array<ArrayBuffer>;
  key: boolean;
  /** Which frame of the film this is. Encoders may deliver out of order. */
  frame: number;
}
export interface Track {
  width: number;
  height: number;
  fps: number;
  /** avcC for H.264, from the encoder's decoderConfig. */
  description?: Uint8Array;
  /** WebCodecs codec string. */
  codec: string;
  color?: VideoColorSpaceInit | null;
}

/* Colour code points (ITU-T H.273), the same numbers in both containers. */
const primaries: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const transfer: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 };
const matrix: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
const code = (c: Track['color']) => ({
  p: primaries[c?.primaries ?? 'bt709'] ?? 1,
  t: transfer[c?.transfer ?? 'bt709'] ?? 1,
  m: matrix[c?.matrix ?? 'bt709'] ?? 1,
  full: c?.fullRange ?? false,
});

type Bytes = Uint8Array<ArrayBuffer>;
type Piece = number | string | Uint8Array | readonly Piece[];
function bytes(...parts: Piece[]): Bytes {
  const flat = parts.map((p): Uint8Array => (typeof p === 'number' ? Uint8Array.of(p) : typeof p === 'string' ? Uint8Array.from(p, (c) => c.charCodeAt(0)) : p instanceof Uint8Array ? p : bytes(...p)));
  const out = new Uint8Array(flat.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of flat) { out.set(p, at); at += p.length; }
  return out;
}
/** Big-endian unsigned integer of n bytes. */
function big(v: number, n: number): Bytes {
  const out = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
  return out;
}
const u16 = (v: number) => big(v, 2);
const u32 = (v: number) => big(v < 0 ? v + 2 ** 32 : v, 4);
/** A long table of 32-bit numbers. */
function table(rows: readonly number[]): Bytes {
  const v = new DataView(new ArrayBuffer(rows.length * 4));
  rows.forEach((x, i) => v.setInt32(i * 4, x | 0));
  return new Uint8Array(v.buffer);
}

/* ------------------------------------------------------------------ MP4 */

const box = (type: string, ...parts: Piece[]): Bytes => { const b = bytes(...parts); return bytes(u32(b.length + 8), type, b); };
const full = (type: string, version: number, flags: number, ...parts: Piece[]) => box(type, version, big(flags, 3), ...parts);

export function mp4(track: Track, samples: readonly Sample[]): Blob {
  const { width, height, fps } = track;
  const n = samples.length;
  const unit = 512; // ticks per frame
  const scale = fps * unit;
  const length = n * unit;
  const color = code(track.color);
  const identity = table([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const reordered = samples.some((s, i) => s.frame !== i);
  const name = 'Overshoot';

  const entry = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1),
    name.length, name, new Uint8Array(31 - name.length), u16(24), u16(0xffff),
    box('avcC', track.description!),
    box('colr', 'nclx', u16(color.p), u16(color.t), u16(color.m), color.full ? 0x80 : 0),
    box('pasp', u32(1), u32(1)));
  const moov = (offset: number) => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(scale), u32(length), u32(0x10000), u16(0x100), new Uint8Array(10), identity, new Uint8Array(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(length), new Uint8Array(8), u16(0), u16(0), u16(0), u16(0), identity, u32(width * 65536), u32(height * 65536)),
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(length), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), 'vide', new Uint8Array(12), 'Video\0'),
        box('minf',
          full('vmhd', 0, 1, new Uint8Array(8)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), entry),
            full('stts', 0, 0, u32(1), u32(n), u32(unit)),
            reordered ? full('ctts', 1, 0, u32(n), table(samples.flatMap((s, i) => [1, (s.frame - i) * unit]))) : [],
            full('stss', 0, 0, u32(keys.length), table(keys)),
            full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), // everything in one chunk
            full('stsz', 0, 0, u32(0), u32(n), table(samples.map((s) => s.data.length))),
            full('stco', 0, 0, u32(1), u32(offset)))))));
  const head = box('ftyp', 'isom', u32(0x200), 'isomiso2avc1mp41');
  const size = samples.reduce((a, s) => a + s.data.length, 0);
  const at = head.length + moov(0).length + 8; // the offset has a fixed width, so the size is known
  return new Blob([head, moov(at), u32(size + 8), bytes('mdat'), ...samples.map((s) => s.data)], { type: 'video/mp4' });
}

/* ------------------------------------------------------------------ WebM */

/** Element: id, 8-byte size, payload. */
const el = (id: number, ...parts: Piece[]): Bytes => {
  const b = bytes(...parts);
  return bytes(idBytes(id), 0x01, big(b.length, 7), b);
};
const idBytes = (id: number) => big(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1);
const uint = (id: number, v: number, n = 4) => el(id, big(v, n));
const float = (id: number, v: number) => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); return el(id, new Uint8Array(d.buffer)); };

export function webm(track: Track, samples: readonly Sample[]): Blob {
  const { width, height, fps } = track;
  const ms = (frame: number) => Math.round((frame * 1000) / fps);
  const color = code(track.color);
  const codec = track.codec.startsWith('vp8') ? 'V_VP8' : track.codec.startsWith('av01') ? 'V_AV1' : 'V_VP9';
  const head = el(0x1a45dfa3, uint(0x4286, 1, 1), uint(0x42f7, 1, 1), uint(0x42f2, 4, 1), uint(0x42f3, 8, 1), el(0x4282, 'webm'), uint(0x4287, 4, 1), uint(0x4285, 2, 1));
  const info = el(0x1549a966, uint(0x2ad7b1, 1e6), el(0x4d80, 'Overshoot'), el(0x5741, 'Overshoot'), float(0x4489, (samples.length * 1000) / fps));
  const tracks = el(0x1654ae6b, el(0xae,
    uint(0xd7, 1, 1), uint(0x73c5, 1, 1), uint(0x83, 1, 1), uint(0x9c, 0, 1), el(0x86, codec), uint(0x23e383, Math.round(1e9 / fps)),
    el(0xe0, uint(0xb0, width, 2), uint(0xba, height, 2), uint(0x9a, 2, 1),
      el(0x55b0, uint(0x55b1, color.m, 1), uint(0x55b9, color.full ? 2 : 1, 1), uint(0x55ba, color.t, 1), uint(0x55bb, color.p, 1)))));
  const seek = (cues: number) => el(0x114d9b74, el(0x4dbb, el(0x53ab, idBytes(0x1c53bb6b)), uint(0x53ac, cues, 6)));

  // A cluster per key frame: that is where a player may jump to.
  let at = seek(0).length + info.length + tracks.length;
  const body: Bytes[] = [];
  const cues: Bytes[] = [];
  for (let i = 0; i < samples.length; ) {
    let j = i + 1;
    while (j < samples.length && !samples[j].key && ms(samples[j].frame) - ms(samples[i].frame) < 30000) j++;
    const base = ms(samples[i].frame);
    const cluster = el(0x1f43b675, uint(0xe7, base), samples.slice(i, j).map((s) => el(0xa3, 0x81, u16(ms(s.frame) - base), s.key ? 0x80 : 0, s.data)));
    if (samples[i].key) cues.push(el(0xbb, uint(0xb3, base), el(0xb7, uint(0xf7, 1, 1), uint(0xf1, at, 6))));
    body.push(cluster);
    at += cluster.length;
    i = j;
  }
  const index = el(0x1c53bb6b, cues);
  return new Blob([head, bytes(idBytes(0x18538067), 0x01, big(at + index.length, 7)), seek(at), info, tracks, ...body, index], { type: 'video/webm' });
}
