import { clamp, distanceField, graphemes, hash, isCjk, layoutText, measurer, fontAt, noise1, smooth, type InputTrack, type TextBlock } from '../../core';

/**
 * The wall of discs: where every disc is hinged, which ones belong to the word, and how each of them moves.
 * One unit is the distance between two neighbours in a row, so nothing here knows how large the canvas is.
 */

/** Radius of a disc, distance from its hinge to its centre, distance between rows, gap to the panel behind. */
export const SEQUIN_R = 0.655;
export const SEQUIN_ARM = 0.385;
export const SEQUIN_ROW = Math.sqrt(3) / 2;
export const SEQUIN_DEEP = 0.42;
/** Resting on its neighbours a disc never lies quite flat, radians. */
export const SEQUIN_LEAN = 0.165;
export const SEQUIN_DT = 1 / 240;
/** Most discs one wall carries. */
const MOST = 6200;

export interface SequinField {
  count: number;
  /** Stage in units, and pixels per unit. */
  wide: number;
  tall: number;
  unit: number;
  /** Direction a disc points in when it is turned over, and the hinge line. */
  nap: [number, number];
  axis: [number, number];
  /** Per disc: hinge. */
  x: Float32Array;
  y: Float32Array;
  /** Per disc: part of the word? */
  ink: Uint8Array;
  /** Per disc: the four neighbours in the rows beside it (up left, up right, down left, down right), or itself. */
  near: Int32Array;
  /** Place of every disc in a grid the shader can look things up in. */
  cell: Int32Array;
  cols: number;
  rows: number;
  /** Row and column of the grid that sit at the middle of the stage. */
  col0: number;
  row0: number;
}

interface Setting { size: number; turned: boolean; blocks: { block: TextBlock; x: number; y: number }[] }

/** Lines share one size and are as large as the stage allows. On a tall stage a Latin word runs upwards, Chinese is stacked. */
function setText(source: string, font: string, W: number, H: number): Setting | null {
  const text = source.trim();
  if (!text) return null;
  const ways: { lines: string[]; turned: boolean }[] = [];
  const given = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length > 1) ways.push({ lines: given, turned: false });
  else {
    const chars = graphemes(text);
    const loose = chars.some(isCjk);
    const parts = loose ? chars.filter((c) => c.trim()) : text.split(/\s+/);
    for (let rows = 1; rows <= Math.min(7, parts.length); rows++) {
      const lines: string[] = [];
      const total = parts.reduce((a, q) => a + graphemes(q).length, 0);
      let used = 0, line: string[] = [];
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        const left = parts.length - 1 - i;
        if ((used >= (total * (lines.length + 1)) / rows - 0.5 || left === rows - lines.length - 1) && lines.length < rows - 1) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push({ lines, turned: false });
      if (!loose && H > W * 1.15 && rows < 4) ways.push({ lines, turned: true });
    }
  }
  const P = 100;
  const ctx = measurer(font, P);
  let best: Setting | null = null, score = 0;
  for (const way of ways) {
    const set = way.lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.012 });
      measurer(font, P);
      let l0 = 1e9, r0 = -1e9, up = 0, down = 0;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l0 = Math.min(l0, q.x - m.actualBoundingBoxLeft);
        r0 = Math.max(r0, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent);
        down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, l: l0, r: r0, up, down };
    }).filter((q) => q.r > q.l);
    if (!set.length) continue;
    const w = Math.max(...set.map((q) => q.r - q.l));
    const gap = P * 0.15;
    const h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const [bw, bh] = way.turned ? [H, W] : [W, H];
    const k = Math.min((bw * 0.9) / w, (bh * (set.length > 1 ? 0.84 : 0.8)) / h);
    // Chinese in even rows; a longer line in the middle looks like an accident.
    const long = way.lines.map((l) => l.length), uneven = way.lines.some((l) => isCjk(l[0])) && long.some((n) => n > long[0]);
    const worth = k * (way.turned ? 0.8 : 1) * (uneven ? 0.75 : 1);
    if (worth <= score * 1.02) continue;
    score = worth;
    let y = -h / 2;
    best = {
      size: P * k, turned: way.turned,
      blocks: set.map((q) => {
        const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up };
        y += q.up + q.down + gap;
        return at;
      }),
    };
  }
  return best;
}

export function sequinField(text: string, font: string, W: number, H: number, size: number, napDegrees: number): SequinField {
  const set = setText(text, font, W, H);
  /** The word painted at `k` pixels per CSS pixel, middle of the stage in the middle. */
  const paint = (k: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(W * k));
    c.height = Math.max(2, Math.ceil(H * k));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (set) {
      ctx.translate(c.width / 2, c.height / 2);
      if (set.turned) ctx.rotate(-Math.PI / 2);
      ctx.scale((k * set.size) / 100, (k * set.size) / 100);
      ctx.font = fontAt(font, 100);
      for (const b of set.blocks) for (const q of b.block.glyphs) ctx.fillText(q.ch, b.x + q.x, b.y);
    }
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
    const data = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    return { data, width: c.width, height: c.height };
  };
  /* How thick are the strokes? Thin ones need smaller discs, or the word falls apart. */
  const rough = Math.min(1, 420 / Math.max(W, H));
  const probe = paint(rough);
  const sd = distanceField(probe);
  const ridge: number[] = [];
  for (let y = 1; y < probe.height - 1; y++) for (let x = 1; x < probe.width - 1; x++) {
    const i = y * probe.width + x, d = -sd[i];
    if (d > 0.7 && ((d >= -sd[i - 1] && d >= -sd[i + 1]) || (d >= -sd[i - probe.width] && d >= -sd[i + probe.width]))) ridge.push(d);
  }
  ridge.sort((a, b) => a - b);
  const stem = ridge.length ? (2 * ridge[Math.floor(ridge.length * 0.6)]) / rough : 1e9;
  const area = W * H * 1.16;
  const unit = Math.max(Math.sqrt(area / SEQUIN_ROW / MOST), Math.min(Math.sqrt(area / SEQUIN_ROW / 2700) * size, stem / 3.6));

  const wide = W / unit, tall = H / unit;
  const a = (napDegrees * Math.PI) / 180;
  const nap: [number, number] = [Math.cos(a), Math.sin(a)], axis: [number, number] = [Math.sin(a), -Math.cos(a)];
  const halfX = wide * 0.535 + 1, halfY = tall * 0.535 + 1;
  const reach = (v: [number, number]) => Math.abs(v[0]) * halfX + Math.abs(v[1]) * halfY;
  const col0 = Math.ceil(reach(axis)) + 2, row0 = Math.ceil(reach(nap) / SEQUIN_ROW) + 2;
  const cols = col0 * 2 + 2, rows = row0 * 2 + 1;
  const index = new Int32Array(cols * rows).fill(-1);
  const xs: number[] = [], ys: number[] = [], cells: number[] = [];
  // From the top of the nap downwards: at rest the upper rows lie over the lower ones, so they are drawn first.
  for (let r = rows - 1; r >= 0; r--) for (let c = 0; c < cols; c++) {
    const u = c - col0 + (r & 1 ? 0.5 : 0), v = (r - row0) * SEQUIN_ROW;
    const x = u * axis[0] + v * nap[0], y = u * axis[1] + v * nap[1];
    if (Math.abs(x) > halfX || Math.abs(y) > halfY) continue;
    index[r * cols + c] = xs.length;
    xs.push(x); ys.push(y); cells.push(r * cols + c);
  }
  const count = xs.length;
  const near = new Int32Array(count * 4);
  const ink = new Uint8Array(count);
  const k = Math.min(1, 5 / unit) * Math.min(1, 1800 / Math.max(W, H)), art = paint(k), px = unit * k;
  const at = (x: number, y: number) => {
    const X = Math.floor(art.width / 2 + x * px), Y = Math.floor(art.height / 2 - y * px);
    return X < 0 || Y < 0 || X >= art.width || Y >= art.height ? 0 : art.data[Y * art.width + X];
  };
  for (let i = 0; i < count; i++) {
    const r = Math.floor(cells[i] / cols), c = cells[i] % cols, odd = r & 1;
    [[1, odd - 1], [1, odd], [-1, odd - 1], [-1, odd]].forEach(([dr, dc], e) => {
      const R = r + dr, C = c + dc;
      const j = R < 0 || R >= rows || C < 0 || C >= cols ? -1 : index[R * cols + C];
      near[i * 4 + e] = j < 0 ? i : j;
    });
    // A disc belongs to the word when more than half of what it covers, once turned over, is ink.
    const x = xs[i] + nap[0] * SEQUIN_ARM, y = ys[i] + nap[1] * SEQUIN_ARM;
    let sum = 0;
    for (let q = 0; q < 19; q++) {
      const d = q ? (q < 7 ? 0.25 : 0.5) : 0, w = q < 7 ? (q / 6) * 2 * Math.PI : ((q - 7) / 12) * 2 * Math.PI;
      sum += at(x + Math.cos(w) * d, y + Math.sin(w) * d);
    }
    ink[i] = sum > 19 * 127 ? 1 : 0;
  }
  return { count, wide, tall, unit, nap, axis, x: Float32Array.from(xs), y: Float32Array.from(ys), ink, near, cell: Int32Array.from(cells), cols, rows, col0, row0 };
}

/* ---- motion ---- */

export interface SequinFeel { weight: number; bounce: number; disorder: number; seed: number }
/** What the score says at one moment: how far each stroke of the hand has come (0..1 crosses the stage), the draught from below, and how firmly every disc is led back to where the film began. */
export interface SequinCue { up: number; down: number; gust: number; home: number }
export interface SequinState {
  /** Angle: 0 = hanging, dark side out; π = turned over. And its speed. */
  a: Float32Array;
  v: Float32Array;
  /** The visitor's hand: where it is on the wall, its speed, how hard it presses. */
  hx: number;
  hy: number;
  hu: number;
  hv: number;
  press: number;
  down: boolean;
}

/** Direction of the hand's two strokes, degrees, and how far the front bends. */
const UP = 14, DOWN = 194;
/** Discs answer a stroke or a draught a little late, each by its own number of steps. */
const LAGS = 24;
/** Half the width of the ridge of discs under a resting hand; 1 crosses the stage. */
const GRIP = 0.042;

export function sequinWorld(f: SequinField, feel: SequinFeel, cue: (t: number) => SequinCue, pick: (x: number, y: number, t: number) => [number, number]) {
  const { count: N } = f;
  const dt = SEQUIN_DT;
  const low = new Float32Array(N), high = new Float32Array(N), spring = new Float32Array(N), jump = new Float32Array(N), keep = new Float32Array(N);
  const c1 = new Float32Array(N), c2 = new Float32Array(N);
  const lag = new Uint8Array(N), late = new Uint8Array(N);
  const reach = Math.hypot(f.wide, f.tall) / 2;
  const front = (x: number, y: number, deg: number, seed: number) => {
    const a = (deg * Math.PI) / 180, u = (x * Math.cos(a) + y * Math.sin(a)) / reach, w = (y * Math.cos(a) - x * Math.sin(a)) / reach;
    // An arm swings, so the front is an arc; and fingers are not all the same length.
    return 0.5 + 0.5 * (u + 0.28 * w * w) - 0.012 * Math.cos(w * 11 + seed) - 0.009 * noise1(w * 9 + 4, seed);
  };
  for (let i = 0; i < N; i++) {
    const h = (k: number) => hash(i, feel.seed, k);
    const g = (h(1) + h(2) + h(3) - 1.5) / 1.5; // most are nearly straight, a few are not
    low[i] = Math.max(0.03, SEQUIN_LEAN + g * 0.19 * feel.disorder);
    high[i] = Math.PI - Math.max(0.03, SEQUIN_LEAN + ((h(4) + h(5) + h(6) - 1.5) / 1.5) * 0.19 * feel.disorder);
    spring[i] = (0.72 + 0.56 * h(7)) / feel.weight;
    jump[i] = 6.2 * Math.sqrt(spring[i]); // never enough to jump back over
    keep[i] = feel.bounce * (0.35 + 0.65 * h(8));
    c1[i] = front(f.x[i], f.y[i], UP, 1.3) + (h(9) - 0.5) * 0.03;
    c2[i] = front(f.x[i], f.y[i], DOWN, 4.1) + (h(10) - 0.5) * 0.03;
    // The draught climbs the wall in patches.
    const rise = f.y[i] / f.tall + 0.5;
    lag[i] = clamp(Math.round((rise * 0.62 + 0.22 * noise1(f.x[i] / f.tall * 3.1, 7) + 0.16 * h(11)) * (LAGS - 1)), 0, LAGS - 1);
    // Two in a hundred stick, and come loose a moment after everybody else.
    late[i] = !f.ink[i] && h(12) < 0.02 ? 1 + Math.floor(h(13) * 3) : 0;
  }
  /** Where a disc stands while the hand of the first stroke rests at `e` past it: behind the hand turned over, ahead of it not yet, under it half way. */
  const under = (i: number, e: number) => low[i] + (high[i] - low[i]) * smooth(-GRIP, GRIP, e);
  const first = new Float32Array(N), start = cue(0).up;
  for (let i = 0; i < N; i++) first[i] = under(i, start - c1[i]);
  const inch = 2 * reach;
  const ups = new Float64Array(4), upV = new Float64Array(4), downs = new Float64Array(4), downV = new Float64Array(4), gusts = new Float64Array(LAGS);
  const swift = 27 / Math.sqrt(feel.weight);
  const catchAt = (v: number) => (swift * v) / (Math.abs(v) + 0.75);
  /** A slow hand slips off a disc before it stands upright, and the disc falls back. */
  const slip = (want: number) => 1.02 + 0.95 * smooth(0.3, 0.52, Math.abs(want) / swift);
  const hold = 1 - Math.exp(-230 * dt);
  const palm = Math.min(f.wide, f.tall) * 0.13;

  return {
    low, high,
    init: (): SequinState => ({ a: first.slice(), v: new Float32Array(N), hx: 0, hy: 0, hu: 0, hv: 0, press: 0, down: false }),
    clone: (s: SequinState): SequinState => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s: SequinState, t: number, input: InputTrack) {
      for (let k = 0; k < 4; k++) {
        const q = t - k * 0.11, p = cue(q - dt), n = cue(q);
        ups[k] = n.up; upV[k] = (n.up - p.up) / dt;
        downs[k] = n.down; downV[k] = (n.down - p.down) / dt;
      }
      let blowing = false;
      for (let k = 0; k < LAGS; k++) { gusts[k] = cue(t - (k / LAGS) * 0.3).gust; blowing ||= gusts[k] > 0; }
      // The hand rests on the wall before it strokes.
      const rest = 1 - smooth(0.35, 0.9, Math.abs(upV[0])), home = cue(t).home;
      /* the visitor's hand */
      const touch = input.at(t);
      const from: [number, number] = [s.hx, s.hy];
      if (touch.down) {
        const [X, Y] = pick(touch.x, touch.y, t);
        if (!s.down) { s.hx = from[0] = X; s.hy = from[1] = Y; s.hu = s.hv = 0; }
        else {
          // Pointer events come 60 times a second, steps 240 times: glide between them.
          const nx = s.hx + (X - s.hx) * 0.22, ny = s.hy + (Y - s.hy) * 0.22;
          s.hu += ((nx - s.hx) / dt - s.hu) * 0.25;
          s.hv += ((ny - s.hy) / dt - s.hv) * 0.25;
          s.hx = nx; s.hy = ny;
        }
        s.press += (1 - s.press) * 0.12;
      } else {
        // Letting go does not stop a hand.
        s.hu *= 1 - 3.4 * dt; s.hv *= 1 - 3.4 * dt;
        s.hx += s.hu * dt; s.hy += s.hv * dt;
        s.press *= 1 - 5 * dt;
        if (s.press < 0.004) s.press = 0;
      }
      s.down = touch.down;
      const pace = Math.hypot(s.hu, s.hv);
      const active = s.press > 0.12 && pace > 0.5;
      const along = pace > 0 ? clamp(((s.hu * f.nap[0] + s.hv * f.nap[1]) / pace) * 1.7, -1, 1) : 0;
      const push = active ? catchAt((pace / inch) * along * 1.6) : 0;
      const limit = slip(push);
      const sx = s.hx - from[0], sy = s.hy - from[1], sl = sx * sx + sy * sy + 1e-9;

      const { a, v } = s;
      const drag = 1 - 2.6 * dt;
      for (let i = 0; i < N; i++) {
        let q = a[i], w = v[i];
        const g = gusts[lag[i]];
        if (w === 0 && g <= 0 && !active && home === 0) {
          // Asleep, unless a stroke is passing.
          const k = late[i];
          if (Math.abs(ups[k] - c1[i]) > 0.05 && Math.abs(downs[k] - c2[i]) > 0.05) continue;
        }
        const k = late[i];
        const e1 = ups[k] - c1[i], e2 = downs[k] - c2[i];
        if (e1 > -0.03 && e1 < 0.03 && upV[k] !== 0) {
          const want = catchAt(upV[k]);
          if (want > 0 ? q < slip(want) : q > 3.2 - slip(want)) w += (want - w) * hold;
        }
        if (e2 > -0.03 && e2 < 0.03 && downV[k] !== 0) {
          // What belongs to the word is sewn tighter: it lifts, and falls back.
          const want = -catchAt(downV[k]) * (f.ink[i] ? 0.34 : 1);
          if (want < 0 ? q > (f.ink[i] ? 2.55 : 1.2) : q < 1.95) w += (want - w) * hold;
        }
        if (active) {
          const px = f.x[i] - from[0], py = f.y[i] - from[1];
          const p = clamp((px * sx + py * sy) / sl), d = Math.hypot(px - sx * p, py - sy * p);
          const room = push > 0 ? limit - q : q - 3.2 + limit;
          if (room > 0 && d < palm * (0.72 + 0.28 * spring[i] * feel.weight)) {
            w += (push * (limit < 1.9 ? Math.min(1, room * 2.5) : 1) - w) * hold * Math.min(1, (1 - d / palm) * 3 + 0.25);
          }
        }
        const e0 = ups[0] - c1[i];
        if (rest > 0 && home === 0 && e0 > -GRIP && e0 < GRIP) {
          const want = under(i, e0);
          w += dt * rest * (2600 * (want - q) - 95 * w);
        }
        const sn = Math.sin(q), cs = Math.cos(q);
        // The thread holds a disc at either end, its weight pulls it down.
        w += dt * spring[i] * (1 - home) * (-84 * cs - 30 * sn);
        if (blowing && g > 0) {
          const flutter = 0.13 * Math.sin(t * (23 + 17 * spring[i]) + i * 2.4) + 0.1 * Math.sin(t * 9 + f.x[i] * 0.35 + f.y[i] * 0.22);
          w += dt * g * (900 * (1.42 + flutter - q) - 34 * w);
        }
        if (home > 0) {
          // Whatever a disc weighs and wherever the draught has left it, it is back before the film starts over.
          const pull = home * home * home;
          w += dt * pull * (2600 * (first[i] - q) - 95 * w);
        }
        w *= drag;
        q += w * dt;
        if (home >= 1) { q = first[i]; w = 0; }
        if (q < low[i]) { q = low[i]; w = w < -1.1 ? Math.min(-w * keep[i], jump[i]) : 0; }
        else if (q > high[i]) { q = high[i]; w = w > 1.1 ? Math.max(-w * keep[i], -jump[i]) : 0; }
        a[i] = q;
        v[i] = w;
      }
    },
  };
}
