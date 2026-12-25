import { clamp, hash, mix, smooth, type InputTrack } from '../../core';
import type { SwarmWord } from './setting';

/**
 * The flock. Every bird is a body with a speed it cannot change at once. It answers its neighbours (how fast they fly,
 * how close they are, whether they are startled), the falcon, and one place of its own: in the moving body of the flock,
 * or in a letter. Neighbours are read from a coarse grid of the air, so thousands of birds cost a few milliseconds a step.
 */
export const SWARM_DT = 1 / 25;
/** Steps over which the way out melts into the way in. */
const SWARM_HOME = 22;

/** Eddies the falcon leaves in the word when it goes through: x in half widths, y, size, strength (positive = anticlockwise). */
const SWARM_WAKE = [[0.62, 0.42, 0.34, -2.5], [0.3, -0.12, 0.36, 2.9], [-0.12, 0.4, 0.34, -2.7], [-0.52, -0.06, 0.34, 2.4], [-0.86, 0.36, 0.3, -1.8]];

/** What the score says at one moment. */
export interface SwarmCue {
  /** Falcon's place on its round. */
  round: number;
  /** How far the word has been written, and let go again, 0..1. */
  write: number;
  pour: number;
  /** A start that goes through the flock when it passes 0.5. */
  ripple: number;
  /** Time of the flock's own body: 0 = first frame. */
  body: number;
  /** How far the word is turned away from us, in degrees. */
  turn: number;
}
export interface SwarmFeel { loose: number; fear: number; wave: number; seed: number; end: number }

/** The wind. Birds that hold their place in the sky fly against it. */
const SWARM_WIND = [0.42, 0.1];

/** Sine from a table: it is asked for some ten million times. */
const swarmSines = Float32Array.from({ length: 2048 }, (_, i) => Math.sin((i / 2048) * 2 * Math.PI));
const swarmSin = (a: number) => swarmSines[(a * 325.94932345220167 + 1048576.5) & 2047];
const swarmCos = (a: number) => swarmSines[(a * 325.94932345220167 + 1049088.5) & 2047];

/** Fields of the state, one number per bird each. */
const swarmField = { x: 0, y: 1, z: 2, u: 3, v: 4, w: 5, px: 6, py: 7, pz: 8, pu: 9, pv: 10, pw: 11, ax: 12, ay: 13, az: 14, p: 15, lost: 16 };
const SWARM_FIELDS = 17;

export interface SwarmState {
  n: Float32Array;
  /** The falcon: place, speed, the same one step ago, and how much it still belongs to the hand. */
  f: Float64Array;
  hand: number;
  down: boolean;
}

/* ---- the body of the flock: a flat tube of air, bent, twisted along its length and rolling ---- */

const SWARM_SLICES = 48;
/** For every slice: middle, long half axis, short half axis. `drawn` = pulled together into one twisted band. */
function swarmBody(out: Float32Array, time: number, wide: number, drawn = 0) {
  const t = time + 0.5;   // the film opens on one of its better shapes
  const land = clamp((wide - 0.6) / 0.7), tilt = mix(1.0, 0.13, land), long = mix(0.58, Math.min(1.14, wide * 0.74), land), fat = mix(0.205, 0.4, land);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let k = 0; k <= SWARM_SLICES; k++) {
    const u = (k / SWARM_SLICES) * 2 - 1, r = Math.sqrt(Math.max(0, 1 - u * u)) ** 0.85;
    const bend = 0.19 * Math.sin(2.1 * u + 0.75 * t + 0.4) - 0.05 * Math.cos(5.2 * u - 1.3 * t), deep = 0.36 * Math.sin(1.7 * u - 0.5 * t + 1.1);
    const along = long * (u + 0.07 * Math.sin(2.6 * u + 0.9 * t));
    const th = 0.62 + 2.15 * u + 0.62 * t + 0.35 * Math.sin(2.4 * u - 1.6 * t) + drawn * (2.3 * u + 0.5), breath = 1 + 0.07 * Math.sin(1.9 * t + u * 2);
    const A = fat * r * breath * (1.08 - 0.26 * u) * (1 - 0.3 * drawn), B = 0.105 * r * (1.1 + 0.3 * Math.sin(3 * u + t));
    const c = Math.cos(th), s = Math.sin(th), o = k * 9;
    out[o] = along * ct - bend * st * mix(0.75, 1, land) + mix(-0.05, 0.03, land); out[o + 1] = along * st + bend * ct + 0.13; out[o + 2] = deep;
    out[o + 3] = -st * c * A; out[o + 4] = ct * c * A; out[o + 5] = s * A * 1.15;
    out[o + 6] = st * s * B; out[o + 7] = -ct * s * B; out[o + 8] = c * B * 1.15;
  }
}

/* ---- the falcon's round ---- */

/** Stops on the round: x in half widths, y, z. It hangs, stoops, turns low on the left, runs under the word, climbs, waits; turns, goes through the word, and climbs back over the top. */
const SWARM_STOPS = [
  [0.62, 0.72, -0.9], [0.36, 0.83, -0.75], [-0.02, 0.12, 0], [-0.5, -0.42, 0.45], [-0.62, -0.5, 0.95], [-0.45, -0.42, 1.05], [0.3, -0.36, 0.6], [0.7, 0.14, 0.95], [0.84, 0.7, -0.2],
  [0.6, 0.83, -0.95], [0.38, 0.72, -0.8], [0.52, 0.4, -0.35], [0.12, 0.08, 0], [-0.6, 0.12, 0.35], [-0.76, 0.56, 0.1], [-0.35, 0.9, -0.7], [0.4, 0.9, -1.25], [0.72, 0.8, -1.2],
];
export const SWARM_ROUND = SWARM_STOPS.length;
function swarmFalcon(v: number, wide: number, turn: number, lift: number, out: Float64Array) {
  const n = SWARM_STOPS.length, i = Math.floor(v), f = v - i, p = (k: number) => SWARM_STOPS[(((i + k) % n) + n) % n];
  const a = p(-1), b = p(0), c = p(1), d = p(2);
  for (let k = 0; k < 3; k++) {
    const m0 = (c[k] - a[k]) / 2, m1 = (d[k] - b[k]) / 2, g = c[k] - b[k];
    out[k] = b[k] + f * (m0 + f * (3 * g - 2 * m0 - m1 + f * (m0 + m1 - 2 * g)));
  }
  out[0] = out[0] * wide + 0.075 * Math.min(1, wide) * Math.cos(turn);
  out[1] += 0.05 * Math.sin(turn) + lift * smooth(7, 8.2, v) * (1 - smooth(10, 10.9, v));   // above a tall word it waits higher
}

/* ---- the world ---- */

export function swarmWorld(word: SwarmWord, feel: SwarmFeel, cue: (t: number) => SwarmCue, pick: (x: number, y: number, t: number) => [number, number], eye: number) {
  const N = word.count, { wide } = word, dt = SWARM_DT, S = SWARM_FIELDS;
  const o = Object.fromEntries(Object.entries(swarmField).map(([k, i]) => [k, i * N])) as Record<keyof typeof swarmField, number>;

  /* where each bird belongs in the body: slice, and its place in the slice */
  const slice = new Float32Array(N), ca = new Float32Array(N), sa = new Float32Array(N), deep = new Float32Array(N), nerve = new Float32Array(N), late = new Float32Array(N), jx0 = new Float32Array(N), jy0 = new Float32Array(N), jz0 = new Float32Array(N);
  const table = new Float32Array((SWARM_SLICES + 1) * 9), before = new Float32Array((SWARM_SLICES + 1) * 9);
  const bodyAt = (i: number, tab: Float32Array, c: number, s: number, out: number[]) => {
    const k = Math.min(SWARM_SLICES - 1, Math.floor(slice[i])), f = slice[i] - k, q = k * 9, a = ca[i] * c - sa[i] * s, b = sa[i] * c + ca[i] * s;
    for (let e = 0; e < 3; e++) {
      const m = tab[q + e] + (tab[q + 9 + e] - tab[q + e]) * f, l = tab[q + 3 + e] + (tab[q + 12 + e] - tab[q + 3 + e]) * f, h = tab[q + 6 + e] + (tab[q + 15 + e] - tab[q + 6 + e]) * f;
      out[e] = m + l * a + h * b;
    }
  };
  for (let i = 0; i < N; i++) {
    // Evenly scattered (Roberts' sequence), denser towards the skin so that folds draw dark lines.
    const blur = 5 / Math.cbrt(N), shake = (e: number) => 1 + (hash(i, e, feel.seed) - 0.5) * blur;
    const q1 = (0.5 + (i + 1) * 0.8191725134 + shake(1)) % 1, q2 = (0.5 + (i + 1) * 0.6710436067 + shake(2)) % 1, q3 = (0.5 + (i + 1) * 0.5497004779 + shake(8)) % 1;
    let u = q1 * 2 - 1;
    for (let k = 0; k < 3; k++) { const g = (u * (3 - u * u)) / 2 - (q1 * 2 - 1), d = 1.5 * (1 - u * u) + 0.02; u = clamp(u - g / d, -1, 1); }   // even in volume: thin at the tips
    slice[i] = ((u + 1) / 2) * SWARM_SLICES * 0.99999;
    const r = q2 ** 0.42, a = q3 * 2 * Math.PI, stray = hash(i, 3, feel.seed) < 0.03 ? 1.25 + 0.5 * hash(i, 4) : 1;
    ca[i] = r * Math.cos(a) * stray; sa[i] = r * Math.sin(a) * stray;
    deep[i] = (hash(i, 5, feel.seed) - 0.5) * 0.16;
    nerve[i] = 0.75 + 0.5 * hash(i, 6, feel.seed);
    late[i] = hash(i, 7, feel.seed);
    // Everybody reads the grid from a slightly different spot, so its cells never show.
    jx0[i] = hash(i, 21, feel.seed); jy0[i] = hash(i, 22, feel.seed); jz0[i] = hash(i, 23, feel.seed);
  }
  /* who takes which place in the word: the flock keeps its order, left to right and top to bottom. The birds are numbered in this order too, so that neighbours in the air are neighbours in memory. */
  const seatX = new Float32Array(N), seatY = new Float32Array(N);
  {
    swarmBody(table, 2.2, wide);
    const at = new Float32Array(N * 2), out = [0, 0, 0], strip = Math.ceil(N / Math.max(4, Math.round(Math.sqrt(N) * 0.55)));
    for (let i = 0; i < N; i++) { bodyAt(i, table, 1, 0, out); at[i * 2] = out[0]; at[i * 2 + 1] = out[1]; }
    /* numbers sort faster than comparisons: the place in front, who it is behind */
    const sorted = (ids: ArrayLike<number>, p: Float32Array, e: number) => Float64Array.from(ids, (i) => Math.round((p[i * 2 + e] + 64) * 1e5) * 65536 + i).sort().map((k) => k % 65536);
    const order = (p: Float32Array) => {
      const ids = sorted(Array.from({ length: N }, (_, i) => i), p, 0);
      for (let k = 0; k < N; k += strip) ids.set(sorted(ids.slice(k, k + strip), p, 1), k);
      return ids;
    };
    const birds = order(at), seats = order(word.seat);
    for (const own of [slice, ca, sa]) { const was = own.slice(); for (let k = 0; k < N; k++) own[k] = was[birds[k]]; }
    for (let k = 0; k < N; k++) { seatX[k] = word.seat[seats[k] * 2]; seatY[k] = word.seat[seats[k] * 2 + 1]; }
  }
  /** When the word reaches this bird, and when it is let go, 0..1. */
  const writes = new Float32Array(N), pours = new Float32Array(N);
  let half = 0.1, foot = 1, head = -1;
  for (let i = 0; i < N; i++) { half = Math.max(half, Math.abs(seatX[i])); foot = Math.min(foot, seatY[i]); head = Math.max(head, seatY[i]); }
  for (let i = 0; i < N; i++) {
    const x = seatX[i] / half, y = seatY[i];
    writes[i] = clamp(0.5 + 0.4 * x + 0.2 * (late[i] - 0.5));
    pours[i] = clamp(0.5 - 0.36 * x - 0.22 * y + 0.24 * (late[i] - 0.5));
  }

  /* how deep in the stroke a bird sits: at its side everybody keeps the line, further in there is room to move */
  const core = new Float32Array(N), course = new Float32Array(N), outX = new Float32Array(N), outY = new Float32Array(N), rovers = 80 / N;
  for (let i = 0; i < N; i++) {
    const { cols, rows, cell } = word, j = Math.min(rows - 1, Math.max(0, ((word.top - seatY[i]) / cell) | 0)) * cols + Math.min(cols - 1, Math.max(0, ((seatX[i] - word.left) / cell) | 0));
    core[i] = smooth(0, 1, (-word.edge[j] - word.keep) / (word.deepest - word.keep));
    // Some twenty at the side leave the line now and then, fly a loop, and come back.
    if (core[i] < 0.25 && hash(i, 35, feel.seed) < rovers) { outX[i] = -word.inX[j]; outY[i] = -word.inY[j]; }
    // Who holds his place looks into the wind, and along his stroke.
    const ix = word.inX[j], iy = word.inY[j], side = -iy * SWARM_WIND[0] + ix * SWARM_WIND[1] < 0 ? -1.3 : 1.3;
    course[i] = Math.atan2(SWARM_WIND[1] + side * ix * 0.4, SWARM_WIND[0] - side * iy * 0.4) + (hash(i, 33, feel.seed) + hash(i, 34, feel.seed) - 1) * 0.6;
  }
  const windX = course.map((a) => 0.43 * Math.cos(a)), windY = course.map((a) => 0.43 * Math.sin(a));
  /* the band the flock lies in before the letters open: the same order, but evenly full, thin at both ends */
  const ribbonX = new Float32Array(N), ribbonY = new Float32Array(N), tall = Math.min(0.19, (head - foot) * 0.3), rank = Math.ceil(N / Math.max(4, Math.round(Math.sqrt(N) * 0.55)));
  Float64Array.from(seatX, (x, i) => Math.round((x + 64) * 1e5) * 65536 + i).sort().forEach((key, k) => {
    const i = key % 65536, strip = Math.floor(i / rank), here = Math.min(rank, N - strip * rank), e = ((k + 0.5) / N) * 2 - 1;
    ribbonX[i] = e * half; ribbonY[i] = (((i - strip * rank + 0.5) / here) * 2 - 1) * tall * Math.sqrt(1 - Math.abs(e) ** 3 * 0.9) * (0.9 + 0.2 * late[i]);
  });
  /* in thin strokes there is less room for everything */
  const slim = Math.min(1, (word.deepest * word.cell) / 0.075);

  /* the grid of the air */
  const h = 0.13, gx = Math.ceil((2 * wide + 0.9) / h), gy = Math.ceil(2.5 / h), gz = Math.ceil(2.1 / h), x0 = -wide - 0.45, y0 = -1.1, z0 = -1.05, K = 5;
  const cells = gx * gy * gz;
  let air = new Float32Array(cells * K), other = new Float32Array(cells * K);
  /* slow eddies in it: the curl of a few crossing waves */
  const eddy = new Float32Array(cells * 3);
  for (let k = 0; k < 9; k++) {
    const r = (e: number) => hash(k, e, feel.seed) * 2 - 1, f = k < 4 ? 3.2 : 7.5, kx = r(1) * f, ky = r(2) * f, kz = r(3) * f, a = r(4), b = r(5), c = r(6), s = (k < 4 ? 1 : 0.55) / Math.hypot(kx, ky, kz), phase = r(7) * 3.14;
    const ex = s * (ky * c - kz * b), ey = s * (kz * a - kx * c), ez = s * (kx * b - ky * a);
    for (let z = 0, i = 0; z < gz; z++) for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++, i += 3) {
      const q = swarmCos(kx * (x0 + x * h) + ky * (y0 + y * h) + kz * (z0 + z * h) + phase);
      eddy[i] += q * ex; eddy[i + 1] += q * ey; eddy[i + 2] += q * ez;
    }
  }
  const usual = (N * h * h * h) / 0.42;   // birds per cell in a flock at ease
  const strides = [K, gx * K, gx * gy * K];
  /** Every how-many-th bird flies: all of them, except in the rehearsal. */
  let pace = 1;
  let was = [0, 0, 0, 0, 0, 0];
  function settleAir(n: Float32Array) {
    /* wipe only what was written the last time */
    for (let z = Math.max(0, was[2] - 3); z <= Math.min(gz - 1, was[5] + 3); z++) for (let y = Math.max(0, was[1] - 3); y <= Math.min(gy - 1, was[4] + 3); y++) {
      const row = gx * (y + gy * z) * K, from = row + Math.max(0, was[0] - 3) * K, to = row + Math.min(gx, was[3] + 4) * K;
      air.fill(0, from, to); other.fill(0, from, to);
    }
    let lx = gx, ly = gy, lz = gz, mx = 0, my = 0, mz = 0;
    for (let i = 0; i < N; i += pace) {
      const cx = Math.min(gx - 2, Math.max(1, ((n[o.x + i] - x0) / h + jx0[i]) | 0)), cy = Math.min(gy - 2, Math.max(1, ((n[o.y + i] - y0) / h + jy0[i]) | 0)), cz = Math.min(gz - 2, Math.max(1, ((n[o.z + i] - z0) / h + jz0[i]) | 0));
      if (cx < lx) lx = cx; if (cx > mx) mx = cx;
      if (cy < ly) ly = cy; if (cy > my) my = cy;
      if (cz < lz) lz = cz; if (cz > mz) mz = cz;
      const c = (cx + gx * (cy + gy * cz)) * K, p = n[o.p + i];
      air[c]++; air[c + 1] += n[o.u + i]; air[c + 2] += n[o.v + i]; air[c + 3] += n[o.w + i];
      if (p > 0) air[c + 4]++;
    }
    was = [lx, ly, lz, mx, my, mz];
    /* spread it to the cells beside, only where there is anybody */
    for (const s of strides) {
      const from = air, to = other;
      for (let z = Math.max(1, lz - 2); z <= Math.min(gz - 2, mz + 2); z++) for (let y = Math.max(1, ly - 2); y <= Math.min(gy - 2, my + 2); y++) {
        const row = gx * (y + gy * z), end = (row + Math.min(gx - 1, mx + 3)) * K;
        for (let c = (row + Math.max(1, lx - 2)) * K; c < end; c++) to[c] = from[c] * 0.5 + (from[c - s] + from[c + s]) * 0.25;
      }
      air = to; other = from;
    }
  }

  const hover = (4 * Math.PI) / feel.end;   // twice round a small circle in the whole film
  const ride = new Float64Array(3), ride2 = new Float64Array(3);
  const middle = (foot + head) / 2, lift = clamp(head - 0.5, 0, 0.13);
  const snug = mix(0.62, 1, clamp((wide - 0.6) / 0.7)), radius = 0.43 * feel.fear * snug;
  const fine = 0.04, wx = Math.ceil((gx * h) / fine), wy = Math.ceil((gy * h) / fine), wake = new Float32Array(wx * wy * 2);
  for (const [ex, ey, long, spin] of SWARM_WAKE) for (let y = 0, i = 0; y < wy; y++) for (let x = 0; x < wx; x++, i += 2) {
    const size = long * snug, rx = x0 + (x + 0.5) * fine - ex * wide, ry = y0 + (y + 0.5) * fine - ey, b = (spin * Math.exp(-(rx * rx + ry * ry) / (size * size))) / long;
    wake[i] -= b * ry; wake[i + 1] += b * rx;
  }
  /* two slow swells that run through the letters: where they press, birds stand close and show their wings */
  const swell = [[0.95, 0.3, 0.92, 0.62], [-0.45, 0.9, 0.57, 0.4]].map(([kx, ky, long, speed]) => {
    const k = (2 * Math.PI) / long, d = Math.hypot(kx, ky);
    return { kx: (k * kx) / d, ky: (k * ky) / d, w: k * speed, x: (0.12 * slim * kx) / d / k, y: (0.12 * slim * ky) / d / k };
  }), [s1, s2] = swell;

  function step(s: SwarmState, t: number, input: Pick<InputTrack, 'at'> | null, says = cue) {
    const { x: X0, y: Y0, z: Z0, u: U0, v: V0, w: W0, ax: AX0, ay: AY0, az: AZ0, p: P0, lost: LOST0 } = o;
    const { n, f } = s, q = says(t + dt), last = says(t);
    n.copyWithin(o.px, 0, 6 * N);
    /* the falcon */
    for (let k = 0; k < 6; k++) f[6 + k] = f[k];
    swarmFalcon(q.round, wide, (t + dt) * hover, lift, ride);
    const touch = input?.at(t);
    if (touch?.down) {
      const [tx, ty] = pick(touch.x, touch.y, t), g = 1 / (1 + 34 * dt + 300 * dt * dt);
      f[3] = (f[3] + 300 * dt * (tx - f[0])) * g; f[4] = (f[4] + 300 * dt * (ty - f[1])) * g; f[5] = (f[5] + 300 * dt * (0 - f[2])) * g;
      s.hand = 1;
    } else if (s.hand > 0) {
      // Let go, it flies on, and finds its way back to its round.
      const w = 2.2 + 5 * (1 - s.hand), g = 1 / (1 + 1.7 * w * dt + w * w * dt * dt);
      for (let k = 0; k < 3; k++) f[3 + k] = (f[3 + k] + w * w * dt * (ride[k] - f[k])) * g;
      s.hand = Math.max(0.001, s.hand - dt / 1.6);
      if (Math.hypot(ride[0] - f[0], ride[1] - f[1], ride[2] - f[2]) < 0.02) s.hand = 0;
    }
    s.down = !!touch?.down;
    if (s.hand > 0) for (let k = 0; k < 3; k++) f[k] += f[3 + k] * dt;
    else {
      swarmFalcon(says(t + 2 * dt).round, wide, (t + 2 * dt) * hover, lift, ride2);
      for (let k = 0; k < 3; k++) { f[k] = ride[k]; f[3 + k] = (ride2[k] - ride[k]) / dt; }
    }
    const [fx, fy, fz, fu, fv, fw] = f, rush = Math.hypot(fu, fv, fw), menace = smooth(0.15, 1.5, rush), R = radius * (0.34 + 0.66 * menace);
    const dx = fu / (rush + 1e-6), dy = fv / (rush + 1e-6), dz = fw / (rush + 1e-6);

    settleAir(n);
    const roll = 1.35 * q.body, cr = Math.cos(roll), sr = Math.sin(roll), cr2 = Math.cos(roll + 1.35 * dt), sr2 = Math.sin(roll + 1.35 * dt);
    /* once the falcon is through, everybody closes up behind it */
    const drawn = q.pour > 0 ? 0 : smooth(2.2, 3.7, last.round) * (1 - smooth(7, 9, last.round)), drawn2 = q.pour > 0 ? 0 : smooth(2.2, 3.7, q.round) * (1 - smooth(7, 9, q.round));
    swarmBody(before, q.body, wide, drawn);
    swarmBody(table, q.body + dt, wide, drawn2);
    const start = q.ripple > 0.5 && last.ripple <= 0.5;
    /* a start comes from the birds nearest to the falcon */
    let edgeOf = -1e9, sx = 0, sy = 0, sz = 0;
    const fl = Math.hypot(fx, fy - 0.1) + 1e-6, ex = fx / fl, ey = (fy - 0.1) / fl;
    if (start) for (let i = 0; i < N; i += pace) if (ca[i] * ca[i] + sa[i] * sa[i] <= 1) {
      const reach = n[X0 + i] * ex + n[Y0 + i] * ey;
      if (reach > edgeOf) { edgeOf = reach; sx = n[X0 + i]; sy = n[Y0 + i]; sz = n[Z0 + i]; }
    }

    const writing = q.write > 0, pouring = q.pour > 0;
    const loose = (1 + 2.2 * drawn) / (0.35 + 0.65 * feel.loose), kb = 17 * loose, cb = 5.2 * Math.sqrt(loose), stir = (0.25 + 1.0 * (pouring ? 4 * q.pour * (1 - q.pour) : 0) + (writing && q.write < 1 ? 0.9 * Math.sin(Math.PI * q.write) : 0)) * (1 - 0.75 * drawn) * (0.3 + 0.7 * feel.loose);
    /* how strongly the wake of the falcon turns, while the word dissolves */
    const curl = pouring ? smooth(0.12, 0.45, q.pour) * (1 - smooth(-1.75, -0.95, q.body)) : 0;
    const sway = t + dt, tide = 0.35 + 0.65 * Math.min(1.5, feel.wave), bend = -3.55 - 1.9 * q.body, bent = 5.2 / SWARM_SLICES;
    /* the word stands in the air like a sheet, one end nearer to us */
    const yaw = (q.turn * Math.PI) / 180, cy1 = Math.cos(yaw), sy1 = Math.sin(yaw), shift = word.middle(sy1, cy1);
    /* before the letters open, the whole flock lies in one dark band as wide as the word */
    const band = writing && !pouring ? smooth(0, 0.42, q.write) : 0, band2 = writing && !pouring ? smooth(0, 0.42, says(t + 2 * dt).write) : 0;
    for (let i = 0; i < N; i += pace) {
      let x = n[X0 + i], y = n[Y0 + i], z = n[Z0 + i], u = n[U0 + i], v = n[V0 + i], w = n[W0 + i], p = n[P0 + i];
      let g = 0;
      if (writing) { g = clamp((q.write - 0.5 - 0.17 * writes[i]) / 0.33); g = g * g * (3 - 2 * g); }
      if (pouring) { const k = clamp((q.pour * 1.18 - pours[i]) / 0.18); g *= 1 - k * k * (3 - 2 * k); }
      // Scattered by the hand a bird forgets its letter, and remembers it a little later.
      let lost = n[LOST0 + i];
      const free = 1 - g, astray = Math.max(free, lost), mind = (1 - lost) * (1 - lost);
      let ax = 0, ay = 0, az = 0, stiff = 0, drag = 0.6;

      /* its neighbours */
      const X = (x - x0) / h, Y = (y - y0) / h, Z = (z - z0) / h;
      const cx = Math.min(gx - 2, Math.max(1, (X + jx0[i]) | 0)), cy = Math.min(gy - 2, Math.max(1, (Y + jy0[i]) | 0)), cz = Math.min(gz - 2, Math.max(1, (Z + jz0[i]) | 0)), at = cx + gx * (cy + gy * cz), c = at * K;
      const many = air[c] + 1e-3;
      if (astray > 0) {
        const along = 3.4 * astray, crowd = astray * 1.5 * Math.min(1.6, many / usual) / many, e = at * 3, wild = (stir * (0.12 + free) + lost) * 3.2;
        ax = along * (air[c + 1] / many - u) - crowd * (air[c + strides[0]] - air[c - strides[0]]) + wild * eddy[e];
        ay = along * (air[c + 2] / many - v) - crowd * (air[c + strides[1]] - air[c - strides[1]]) + wild * eddy[e + 1];
        az = along * (air[c + 3] / many - w) - crowd * (air[c + strides[2]] - air[c - strides[2]]) + wild * eddy[e + 2];
      }

      /* its place in the body */
      if (free > 0.001) {
        const k = slice[i] | 0, m = slice[i] - k, r = k * 9;
        const a1 = ca[i] * cr - sa[i] * sr, b1 = sa[i] * cr + ca[i] * sr, a2 = ca[i] * cr2 - sa[i] * sr2, b2 = sa[i] * cr2 + ca[i] * sr2;
        const c1 = bend + bent * slice[i], w1 = b1 + 1.9 * swarmSin(a1 * 2.9 + c1), w2 = b2 + 1.9 * swarmSin(a2 * 2.9 + c1 - 1.9 * dt);
        let hx = before[r] + (before[r + 9] - before[r]) * m + (before[r + 3] + (before[r + 12] - before[r + 3]) * m) * a1 + (before[r + 6] + (before[r + 15] - before[r + 6]) * m) * w1;
        let hy = before[r + 1] + (before[r + 10] - before[r + 1]) * m + (before[r + 4] + (before[r + 13] - before[r + 4]) * m) * a1 + (before[r + 7] + (before[r + 16] - before[r + 7]) * m) * w1;
        let hz = before[r + 2] + (before[r + 11] - before[r + 2]) * m + (before[r + 5] + (before[r + 14] - before[r + 5]) * m) * a1 + (before[r + 8] + (before[r + 17] - before[r + 8]) * m) * w1;
        let jx = table[r] + (table[r + 9] - table[r]) * m + (table[r + 3] + (table[r + 12] - table[r + 3]) * m) * a2 + (table[r + 6] + (table[r + 15] - table[r + 6]) * m) * w2;
        let jy = table[r + 1] + (table[r + 10] - table[r + 1]) * m + (table[r + 4] + (table[r + 13] - table[r + 4]) * m) * a2 + (table[r + 7] + (table[r + 16] - table[r + 7]) * m) * w2;
        let jz = table[r + 2] + (table[r + 11] - table[r + 2]) * m + (table[r + 5] + (table[r + 14] - table[r + 5]) * m) * a2 + (table[r + 8] + (table[r + 17] - table[r + 8]) * m) * w2;
        if (band > 0) {
          const e1 = ribbonX[i], wave = e1 * 2.5 - sway * 1.6, twist = e1 * 2.6 - sway * 1.1 + 0.5, across = ribbonY[i];
          const px = e1 * cy1 + shift, py = middle + 0.06 * swarmSin(wave) + across * (0.25 + 0.75 * Math.abs(swarmCos(twist))), pz = 0.12 * swarmCos(wave) - e1 * sy1 + 1.4 * across * swarmSin(twist) + deep[i];
          jx += (px - jx) * band2; jy += (py - 0.096 * dt * swarmCos(wave) - jy) * band2; jz += (pz - jz) * band2;
          hx += (px - hx) * band; hy += (py - hy) * band; hz += (pz - hz) * band;
        }
        const kk = kb * free * nerve[i] * (1 - 0.93 * curl), cc = cb * free * (1 - 0.8 * curl);
        // Far from its place a bird flies as fast as it can, no faster.
        const lx = hx - x, ly = hy - y, lz = hz - z, far = Math.sqrt(lx * lx + ly * ly + lz * lz), pull = kk / (1 + far * 1.6);
        ax += pull * lx + cc * (jx - hx) / dt; ay += pull * ly + cc * (jy - hy) / dt; az += pull * lz + cc * (jz - hz) / dt;
        drag += cc;
      }
      if (curl > 0 && free > 0) {
        const j = (Math.min(wx - 1, Math.max(0, ((x - x0) / fine) | 0)) + wx * Math.min(wy - 1, Math.max(0, ((y - y0) / fine) | 0))) * 2, c2 = 6.5 * curl * free;
        ax += c2 * (wake[j] - 0.3); ay += c2 * wake[j + 1]; drag += c2;   // and a drift after it
      }
      /* its place in the letter */
      let press = 0;
      if (g > 0) {
        const p1 = s1.kx * seatX[i] + s1.ky * seatY[i] - s1.w * sway, p2 = s2.kx * seatX[i] + s2.ky * seatY[i] - s2.w * sway;
        const c1 = swarmCos(p1), c2 = swarmCos(p2), e1 = swarmSin(p1), e2 = swarmSin(p2);
        press = -0.62 * c1 - 0.38 * c2;
        const give = core[i] * tide, qx = seatX[i] + (e1 * s1.x + e2 * s2.x) * give, qy = seatY[i] + (e1 * s1.y + e2 * s2.y) * give;
        const fu2 = -(c1 * s1.w * s1.x + c2 * s2.w * s2.x) * give, fv2 = -(c1 * s1.w * s1.y + c2 * s2.w * s2.y) * give;
        // Where there is room it circles, a little behind the bird on its left: the whole word turns over without moving.
        const room = (0.004 + 0.014 * core[i]) * slim, a = 2.3 * sway - qx * 2.6 - qy * 1.7, ox = room * swarmCos(a), oy = room * swarmSin(a);
        let wx = qx + ox, wy = qy + oy;
        if (outX[i] || outY[i]) {
          const turn = sway * 1.5 + late[i] * 40, off = (0.07 + 0.09 * nerve[i]) * Math.max(0, swarmSin(turn)), loop = 0.7 * off * swarmCos(turn);
          wx += outX[i] * off - outY[i] * loop; wy += outY[i] * off + outX[i] * loop;
        }
        const bow = 0.07 * swarmSin(qx * 2.3 - sway * 0.8 + 0.6), tx = wx * cy1 + bow * sy1 + shift, tz = bow * cy1 - wx * sy1, nearer = deep[i] + 0.03 * press, ray = nearer / (eye - tz);
        const kw = 130 * g * g * mind, cw = 17 * g * mind + 1.2 * lost;
        // Its own depth lies along our line of sight, so the letters keep their edges.
        ax += kw * (tx * (1 - ray) - x) + cw * (fu2 - 2.3 * oy); ay += kw * (wy * (1 - ray) - y) + cw * (fv2 + 2.3 * ox); az += kw * (tz + nearer - z);
        stiff = kw; drag += cw;
      }
      /* the falcon: away from its line of flight; behind it the air pulls everybody along */
      const rx = x - fx - fu * 0.05, ry = y - fy - fv * 0.05, rz = (z - fz - fw * 0.05) * 0.8, d2 = rx * rx + ry * ry + rz * rz;
      let fright = 0;
      if (d2 < R * R * 5) {
        const d = Math.sqrt(d2) + 1e-5, ahead = rx * dx + ry * dy + rz * dz;
        if (d < R) {
          const near = 1 - d / R, force = (26 + 60 * menace) * near * (1 + 0.25 * nerve[i]) / d, turnOut = 0.55 * menace;
          ax += force * (rx - dx * ahead * turnOut); ay += force * (ry - dy * ahead * turnOut); az += force * (rz - dz * ahead * turnOut);
          fright = near * menace;
          if (s.hand > 0) lost = Math.max(lost, Math.min(1, near * 2.2) * menace * (0.7 + 0.3 * late[i]));
        } else if (ahead < 0) { const draw = 2.4 * menace * (1 - Math.sqrt(d2 / (R * R * 5))); ax += draw * fu; ay += draw * fv; az += draw * fw; }
      }
      if (lost > 0) lost = Math.max(0, lost - dt * (0.75 + 0.5 * nerve[i]));
      if (y < -0.2) { const low = -0.2 - y; ay += low * (9 + 40 * low) * (0.6 + 0.8 * late[i]) - v * low * 7; }   // the lower, the less they like it

      /* a start: seen in the neighbours, passed on, then a rest before the next one */
      if (p > 0) {
        p -= dt / 0.23;
        if (p <= 0) p = -1;
        const jolt = Math.sin(Math.PI * clamp(p)) * feel.wave * (0.25 + 0.75 * free) * 8, ga = air[c + 4 + strides[0]] - air[c + 4 - strides[0]], gb = air[c + 4 + strides[1]] - air[c + 4 - strides[1]], gl = Math.sqrt(ga * ga + gb * gb) + 0.5;
        ax -= (jolt * ga) / gl; ay -= (jolt * gb) / gl;
      } else if (p < 0) p = Math.min(0, p + dt / 0.2);
      else if (fright > 0.12 || air[c + 4] / many > 0.16 + 0.12 * late[i] || (start && (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2 < 0.075)) p = 1;

      const den = 1 / (1 + dt * drag + dt * dt * stiff);
      let nu = (u + dt * ax) * den, nv = (v + dt * ay) * den, nw = (w + dt * az) * den;
      const fast = Math.sqrt(nu * nu + nv * nv + nw * nw), top = 3.4;
      if (fast > top) { nu *= top / fast; nv *= top / fast; nw *= top / fast; }
      /* a turning bird leans into the turn and shows its wings */
      const heave = (fast > 1e-4 ? ((nu - u) * nu + (nv - v) * nv + (nw - w) * nw) / (fast * fast) : 0), lean = 0.045 / dt, show = p > 0 ? Math.sin(Math.PI * clamp(p)) : 0;
      const broad = clamp(0.58 + 0.26 * core[i] + 0.55 * press * tide + (nerve[i] - 1) * 0.7 + show * feel.wave), face = 0.12 + g * (0.2 + 2.0 * broad) + free * 3.4 * show * feel.wave, ease = p > 0 ? 0.55 : 0.3;
      // At ease it flies edge-on to us, whichever way it goes: hardly more than a line.
      const still = 1 - smooth(0.25, 0.9, fast), hu = nu + windX[i] * still, hv = nv + windY[i] * still, flat = (hu < 0 ? -1 : 1) / (Math.sqrt(hu * hu + hv * hv) + 1e-4);
      n[AX0 + i] += (lean * (nu - u - heave * nu) - hv * flat - n[AX0 + i]) * ease;
      n[AY0 + i] += (lean * (nv - v - heave * nv) + hu * flat - n[AY0 + i]) * ease;
      n[AZ0 + i] += (lean * (nw - w - heave * nw) + face - n[AZ0 + i]) * ease;
      n[X0 + i] = x + nu * dt; n[Y0 + i] = y + nv * dt; n[Z0 + i] = z + nw * dt;
      n[U0 + i] = nu; n[V0 + i] = nv; n[W0 + i] = nw; n[P0 + i] = p; n[LOST0 + i] = lost;
    }
  }

  /* before the film starts the flock has been flying for a while; the way out ends in exactly this flight */
  const early = (t: number): SwarmCue => ({ ...cue(t + feel.end), write: 0, pour: 0, body: t });
  const lead = SWARM_HOME + 8, home = new Float32Array((SWARM_HOME + 1) * N * 3);
  const first: SwarmState = { n: new Float32Array(N * S), f: new Float64Array(12), hand: 0, down: false };
  {
    const t0 = -lead * dt, out = [0, 0, 0], ahead = [0, 0, 0], a = 1.35 * t0;
    swarmBody(before, t0, wide); swarmBody(table, t0 + dt, wide);
    for (let i = 0; i < N; i++) {
      bodyAt(i, before, Math.cos(a), Math.sin(a), out); bodyAt(i, table, Math.cos(a + 1.35 * dt), Math.sin(a + 1.35 * dt), ahead);
      for (let e = 0; e < 3; e++) { first.n[i + e * N] = out[e]; first.n[i + (3 + e) * N] = (ahead[e] - out[e]) / dt; }
      first.n[o.ay + i] = 1;
    }
    swarmFalcon(cue(t0 + feel.end).round, wide, t0 * hover, lift, first.f);
    /* A rehearsal with a hundred birds, hand and all. An engine that has seen every turn of the story once compiles the step once, instead of again at every turn. */
    const trial: SwarmState = { n: first.n.slice(), f: first.f.slice(), hand: 0, down: false }, hand = { at: (t: number) => ({ t, x: 0.5 + 0.3 * Math.sin(t * 5), y: 0.45, down: t > 4 && t < 4.4, over: true }) };
    pace = Math.ceil(N / 90);
    for (let t = 0; t < feel.end; t += 3 * dt) step(trial, t, hand);
    pace = 1;
    for (let k = 0; k < lead; k++) {
      const t = (k - lead) * dt;
      if (k >= lead - SWARM_HOME) home.set(first.n.subarray(0, N * 3), (k - lead + SWARM_HOME) * N * 3);
      step(first, t, null, early);
    }
    home.set(first.n.subarray(0, N * 3), SWARM_HOME * N * 3);
  }
  /** The finished word at time t, without the flight that led there: everybody exactly at his place. It takes a dozen steps to come alive. */
  function placed(t: number): SwarmState {
    const n = new Float32Array(N * S), yaw = (cue(t).turn * Math.PI) / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), shift = word.middle(sy, cy);
    for (let i = 0; i < N; i++) {
      n[i] = seatX[i] * cy + shift; n[N + i] = seatY[i]; n[2 * N + i] = -seatX[i] * sy + deep[i];
      n[o.ax + i] = -Math.sin(course[i]); n[o.ay + i] = Math.cos(course[i]); n[o.az + i] = 1;
    }
    return { n, f: new Float64Array(12), hand: 0, down: false };
  }
  const lastStep = Math.round(feel.end / dt);

  return {
    count: N,
    /** Which way each bird looks while it holds its place. */
    course,
    placed,
    init: (): SwarmState => ({ n: first.n.slice(), f: first.f.slice(), hand: 0, down: false }),
    clone: (s: SwarmState): SwarmState => ({ n: s.n.slice(), f: s.f.slice(), hand: s.hand, down: s.down }),
    advance(s: SwarmState, t: number, input: InputTrack) {
      step(s, t, input);
      const k = Math.round(t / dt) + 1 - lastStep + SWARM_HOME;
      if (k <= 0 || k > SWARM_HOME || cue(t).body > 0) return;
      const m2 = 1 - (1 - smooth(0, SWARM_HOME, k)) / (1 - smooth(0, SWARM_HOME, k - 1)), { n } = s, now = k * N * 3, was = now - N * 3;
      for (let i = 0; i < N * 3; i++) {
        n[i] += (home[now + i] - n[i]) * m2;
        n[3 * N + i] += ((home[now + i] - home[was + i]) / dt - n[3 * N + i]) * m2;
        n[o.ax + i] += (first.n[o.ax + i] - n[o.ax + i]) * m2;
      }
      if (m2 === 1) n.set(first.n.subarray(o.p, o.p + N), o.p);
    },
    /** Place, speed and back of every bird, three times four numbers, at `m` (0..1) between the last two steps. */
    pose(s: SwarmState, m: number, out: Float32Array) {
      const { n } = s, a = m * m * (3 - 2 * m), b = m * (1 - m) * (1 - m) * dt, c = m * m * (m - 1) * dt;
      for (let i = 0, j = 0; i < N; i++, j += 12) {
        const u0 = n[o.pu + i], u1 = n[o.u + i], v0 = n[o.pv + i], v1 = n[o.v + i], w0 = n[o.pw + i], w1 = n[o.w + i];
        const x = n[o.px + i], y = n[o.py + i], z = n[o.pz + i];
        out[j] = x + (n[o.x + i] - x) * a + b * u0 + c * u1;
        out[j + 1] = y + (n[o.y + i] - y) * a + b * v0 + c * v1;
        out[j + 2] = z + (n[o.z + i] - z) * a + b * w0 + c * w1;
        out[j + 4] = u0 + (u1 - u0) * m; out[j + 5] = v0 + (v1 - v0) * m; out[j + 6] = w0 + (w1 - w0) * m;
        out[j + 8] = n[o.ax + i]; out[j + 9] = n[o.ay + i]; out[j + 10] = n[o.az + i];
      }
    },
    falcon(s: SwarmState, m: number) {
      const { f } = s, a = m * m * (3 - 2 * m), b = m * (1 - m) * (1 - m) * dt, c = m * m * (m - 1) * dt;
      return [0, 1, 2].map((k) => f[6 + k] + (f[k] - f[6 + k]) * a + b * f[9 + k] + c * f[3 + k]).concat([0, 1, 2].map((k) => mix(f[9 + k], f[3 + k], m)), [0, 1, 2].map((k) => (f[3 + k] - f[9 + k]) / dt));
    },
  };
}
export type SwarmWorld = ReturnType<typeof swarmWorld>;
