import type { NestLetter, NestLines } from './word';

export type NestKind = 'hole' | 'dot' | 'stroke' | 'door' | 'bare';
/** Where the next poster lies in this one. */
export interface NestOpening {
  kind: NestKind;
  /** The letter it lies in, and the outline of a dot within that letter. */
  letter: number;
  dot: number;
  /** Which outlines of that letter bound the region; none for a door. */
  parts: number[];
  /** Everything here has the colour of the next poster's ground. */
  region: NestLines;
  /** Centre, scale and turn of the next poster. */
  x: number;
  y: number;
  scale: number;
  turn: number;
}

/** Is the point inside? Outlines within outlines count as holes. */
function nestInside(region: NestLines, x: number, y: number): boolean {
  let odd = false;
  for (const l of region) {
    for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
      if (l[i + 1] > y !== l[j + 1] > y && x < ((l[j] - l[i]) * (y - l[i + 1])) / (l[j + 1] - l[i + 1]) + l[i]) odd = !odd;
    }
  }
  return odd;
}

/**
 * The largest rectangle of the given half size, centre and turn that stays inside: as a factor, 0 when its centre lies
 * outside. Seen from the centre, with the rectangle scaled to a square, this is how near the outline comes in the
 * maximum norm, and along a straight piece that can only happen at an end, on an axis or on a diagonal.
 */
export function nestRoom(region: NestLines, x: number, y: number, turn: number, halfW: number, halfH: number): number {
  if (!nestInside(region, x, y)) return 0;
  const c = Math.cos(turn), s = Math.sin(turn);
  let near = Infinity;
  for (const l of region) {
    const n = l.length;
    let dx = l[n - 2] - x, dy = l[n - 1] - y;
    let u0 = (dx * c + dy * s) / halfW, v0 = (dy * c - dx * s) / halfH;
    for (let i = 0; i < n; i += 2) {
      dx = l[i] - x; dy = l[i + 1] - y;
      const u1 = (dx * c + dy * s) / halfW, v1 = (dy * c - dx * s) / halfH;
      const du = u1 - u0, dv = v1 - v0;
      near = Math.min(near, Math.max(Math.abs(u1), Math.abs(v1)));
      for (let k = 0; k < 4; k++) {
        const slope = k === 0 ? du : k === 1 ? dv : k === 2 ? du - dv : du + dv;
        const from = k === 0 ? u0 : k === 1 ? v0 : k === 2 ? u0 - v0 : u0 + v0;
        const t = -from / slope;
        if (t > 0 && t < 1) near = Math.min(near, Math.max(Math.abs(u0 + du * t), Math.abs(v0 + dv * t)));
      }
      u0 = u1; v0 = v1;
    }
  }
  return near;
}

/** The place where a poster of this shape fits largest. */
function nestPlace(region: NestLines, turn: number, halfW: number, halfH: number): { x: number; y: number; room: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of region) for (let i = 0; i < l.length; i += 2) {
    x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]);
  }
  const N = 15;
  const seeds: { x: number; y: number; room: number }[] = [];
  for (let i = 0; i < N * N; i++) {
    const x = x0 + ((x1 - x0) * ((i % N) + 0.5)) / N, y = y0 + ((y1 - y0) * (Math.floor(i / N) + 0.5)) / N;
    const room = nestRoom(region, x, y, turn, halfW, halfH);
    if (room > 0) seeds.push({ x, y, room });
  }
  // In a long slot every place is as large as the next: then rather the middle.
  const mid = (p: { x: number; y: number; room: number }) => p.room * (1 - 0.06 * (Math.abs(p.x - (x0 + x1) / 2) / (x1 - x0) + Math.abs(p.y - (y0 + y1) / 2) / (y1 - y0)));
  seeds.sort((a, b) => mid(b) - mid(a));
  let best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, room: 0 };
  for (const seed of seeds.slice(0, 4)) {
    let at = seed, sx = (x1 - x0) / N, sy = (y1 - y0) / N;
    for (let k = 0; k < 26; k++) {
      let next = at, good = mid(at) * 1.0001;
      for (let q = 0; q < 8; q++) {
        const a = (q * Math.PI) / 4, x = at.x + Math.cos(a) * sx, y = at.y + Math.sin(a) * sy;
        const p = { x, y, room: nestRoom(region, x, y, turn, halfW, halfH) }, m = mid(p);
        if (m > good) { next = p; good = m; }
      }
      if (next === at) { sx *= 0.55; sy *= 0.55; } else at = next;
    }
    if (!best.room || mid(at) > mid(best)) best = at;
  }
  return best;
}

/** Round the counter there is ink on all sides: there the poster may come closer to the edge. */
const nestSmall = (kind: NestKind, small: number) => (kind === 'hole' ? small ** 0.6 : small);

const nestOnPoster = (g: NestLetter, lines: NestLines): NestLines => lines.map((l) => l.map((v, i) => v * g.size + (i % 2 ? g.y : g.x)));

/** A full stop, the dot of an i: small, compact, and not the whole of a letter unless it is a stop. */
function nestDots(g: NestLetter): number[] {
  const { lines, hole, box } = g.type;
  return lines.map((_, i) => i).filter((i) => {
    if (hole[i]) return false;
    const l = lines[i], xs = l.filter((_, k) => !(k % 2)), ys = l.filter((_, k) => k % 2);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    let area = 0;
    for (let a = 0, b = l.length - 2; a < l.length; b = a, a += 2) area += l[b] * l[a + 1] - l[a] * l[b + 1];
    return Math.abs(area) / 2 > w * h * 0.7 && w / h > 0.55 && w / h < 1.8 && h < 0.34 && (h < (box[3] - box[1]) * 0.34 || lines.length === 1);
  });
}

/** The region of an opening, read again from another cut of the same letter. */
export function nestRegion(g: NestLetter, parts: readonly number[]): NestLines {
  if (parts.length) return nestOnPoster(g, parts.map((k) => g.type.lines[k]));
  const [l, t, r, b] = g.type.box, x0 = g.x + l * g.size, x1 = g.x + r * g.size, y0 = g.y + t * g.size, y1 = g.y + b * g.size;
  return [[x0, y0, x1, y0, x1, y1, x0, y1]];
}

/** The same opening in another cut of the word: same letter, same outlines, a place of its own. */
export function nestAgain(o: NestOpening, letters: NestLetter[], width: number, height: number, small: number): NestOpening {
  if (o.letter < 0) return o;
  const region = nestRegion(letters[o.letter], o.parts), at = nestPlace(region, o.turn, width / 2, height / 2);
  return at.room > 0 ? { ...o, region, x: at.x, y: at.y, scale: at.room * nestSmall(o.kind, small) } : { ...o, region };
}

/** Look through the kinds in order and take the first that this word has to offer. */
export function nestOpen(letters: NestLetter[], kinds: readonly NestKind[], width: number, height: number, small: number, turn: number): NestOpening {
  const hw = width / 2, hh = height / 2;
  // A long line has plenty of places; a dozen letters are enough to choose from.
  const step = Math.max(1, Math.ceil(letters.length / 12));
  for (const kind of kinds) {
    let best: (NestOpening & { room: number }) | null = null;
    const offer = (letter: number, dot: number, parts: number[], at: { x: number; y: number; room: number }, a: number) => {
      if (at.room > (best?.room ?? 0.004)) best = { kind, letter, dot, parts, region: nestRegion(letters[letter], parts), x: at.x, y: at.y, scale: at.room * nestSmall(kind, small), turn: a, room: at.room };
    };
    letters.forEach((g, i) => {
      if (i % step) return;
      const { lines, hole, box, picture } = g.type;
      if (kind === 'hole') {
        lines.forEach((l, k) => {
          if (!hole[k]) return;
          // The counter, less whatever stands in it.
          const parts = [k, ...lines.map((_, q) => q).filter((q) => !hole[q] && nestInside([l], lines[q][0], lines[q][1]))];
          offer(i, -1, parts, nestPlace(nestRegion(g, parts), turn, hw, hh), turn);
        });
      } else if (kind === 'dot' && !picture) {
        for (const k of nestDots(g)) offer(i, k, [k], nestPlace(nestRegion(g, [k]), turn, hw, hh), turn);
      } else if (kind === 'stroke' && !picture) {
        const parts = lines.map((_, k) => k);
        offer(i, -1, parts, nestPlace(nestRegion(g, parts), 0, hw, hh), 0);
      } else if (kind === 'door') {
        const x0 = g.x + box[0] * g.size, x1 = g.x + box[2] * g.size, y0 = g.y + box[1] * g.size, y1 = g.y + box[3] * g.size;
        const room = Math.min((x1 - x0) / width, (y1 - y0) / height);
        // Of equals, neither the first letter nor the last: a door has wall on both sides.
        offer(i, -1, [], { x: (x0 + x1) / 2, y: (y0 + y1) / 2, room: room * (i && i < letters.length - 1 ? 1 : 0.7) }, 0);
      }
    });
    if (best) return best;
  }
  const a = hw * 0.2, b = hh * 0.2;
  return { kind: 'bare', letter: -1, dot: -1, parts: [], region: [[-a, -b, a, -b, a, b, -a, b]], x: 0, y: 0, scale: 0.2 * small, turn: 0 };
}
