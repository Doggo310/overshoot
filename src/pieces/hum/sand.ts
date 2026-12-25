import type { InputTrack } from '../../core';
import type { HumPlate } from './plate';

export const HUM_DT = 1 / 60;
/** Steps between two snapshots. */
const HUM_EVERY = 45;
/** Cells to a side of a block of the flow that evens the letters out. */
const HUM_BLOCK = 8;
/** Gravity in plate units: the plate is about 30 cm across, so one unit is 15 cm. */
export const HUM_G = 65;
/** Numbers per grain: from x, y; to x, y; when it left; how long it flies; layer it left and layer it lands on. */
export const HUM_N = 8;

export interface HumState {
  g: Float32Array;
  /** Grains stacked in every cell, those still on their way included. */
  pile: Uint8Array;
  /** The finger: where it is, how fast, whether it is down; and the figure it makes. */
  hx: number;
  hy: number;
  hvx: number;
  hvy: number;
  hand: number;
  turn: number;
  /** Seconds it has been down without a break. */
  held: number;
  /** Seconds since the last note was asked for again, after a finger spoilt the word; -1 when nobody did. */
  again: number;
  /** Has the plate been struck? */
  struck: boolean;
  /** When the last grain is down again. */
  calm: number;
  /** Which way sand is short, block by block, while the word is played: two numbers each, replaced and never changed. */
  way: Float32Array | null;
  /** Counts the steps in which anything moved. */
  rev: number;
}

export interface HumCue {
  /** Which figure, and how hard the plate is driven, 0..1. Between two figures the plate only rattles, 0..1. */
  mode: number;
  rattle: number;
  drive: number;
  struck: boolean;
}
export interface HumWorldSpec {
  plate: HumPlate;
  power: number;
  tidy: number;
  seed: number;
  /** Time in the sand's own seconds. */
  cue: (t: number) => HumCue;
  /** When the last note starts and how long it sounds. */
  last: [number, number];
  pick: (x: number, y: number, t: number) => [number, number];
}

const humCos = Float32Array.from({ length: 1024 }, (_, i) => Math.cos((i / 512) * Math.PI)), humSin = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 512) * Math.PI));

/**
 * Sand on a plate. A grain lies still until the plate under it accelerates harder than gravity holds it down; then it
 * is thrown, flies its parabola, and lands. Where the plate stands still nothing throws it again: that is all there is
 * to a Chladni figure, and to the word. A cell holds one grain per layer and a pile only stands as steep as sand does.
 */
export function humWorld(s: HumWorldSpec) {
  const { plate: p } = s, { nx, ny, hx, hy, cx, cy, grain, count, round, strewn, heap } = p;
  const sx = (nx - 1) / (2 * hx), sy = (ny - 1) / (2 * hy), mixed = new Float32Array(nx * ny);
  const inX = hx - 2.5 * grain, inY = hy - 2.5 * grain, inR = 1 - 2.5 * grain;
  /* the four cells beside a cell, twice over, so that one can start with any of them */
  const around = Int32Array.of(1, -cx, -1, cx, 1, -cx, -1);
  let mixKey = NaN, mixMode = -1;

  const init = (): HumState => {
    const g = new Float32Array(count * HUM_N), pile = new Uint8Array(cx * cy);
    for (let i = 0, k = 0; i < count; i++, k += HUM_N) {
      const x = strewn[i * 3], y = strewn[i * 3 + 1], z = strewn[i * 3 + 2];
      g[k] = g[k + 2] = x; g[k + 1] = g[k + 3] = y; g[k + 4] = -1; g[k + 5] = 0; g[k + 6] = g[k + 7] = z;
      pile[Math.floor((y + hy) / grain) * cx + Math.floor((x + hx) / grain)]++;
    }
    return { g, pile, hx: 0, hy: 0, hvx: 0, hvy: 0, hand: 0, turn: 0, held: 0, again: -1, struck: false, calm: 0, way: null, rev: 0 };
  };
  const clone = (a: HumState): HumState => ({ ...a, g: a.g.slice(), pile: a.pile.slice() });

  /** The figure of a pair: the two waves have the same pitch, so any mixture of them sounds, and a finger picks the one that is still under it. */
  const figure = (mode: number, turn: number) => {
    if (mode === mixMode && turn === mixKey) return mixed;
    mixMode = mode; mixKey = turn;
    const { a, b } = p.modes[mode], u = Math.cos(turn), v = Math.sin(turn), A = a.w, B = b.w, most = round ? 1 : Math.max(0.5, Math.abs(u) + Math.abs(v)), m = 1 / most;
    for (let i = 0; i < mixed.length; i++) mixed[i] = (A[i] * u + B[i] * v) * m;
    return mixed;
  };
  const read = (w: Float32Array, x: number, y: number) => {
    const u = (x + hx) * sx, v = (y + hy) * sy, i = Math.min(nx - 2, Math.max(0, u | 0)), j = Math.min(ny - 2, Math.max(0, v | 0)), n = j * nx + i;
    return (w[n] * (1 - u + i) + w[n + 1] * (u - i)) * (1 - v + j) + (w[n + nx] * (1 - u + i) + w[n + nx + 1] * (u - i)) * (v - j);
  };

  /** What the plate does to a grain, cell by cell: how hard it throws, and which way it leans there. */
  const kept = new Map<number, Float32Array>(), spare = new Float32Array(cx * cy * 3);
  let spareKey = '';
  const survey = (w: Float32Array, tilt: number, out: Float32Array, k = 0) => {
    const lastX = 2 * hx * sx - 1e-3, lastY = 2 * hy * sy - 1e-3;
    for (let y = 0, i = 0; y < cy; y++) {
      const v = Math.min(lastY, (y + 0.5) * grain * sy), b = v | 0, fv = v - b;
      for (let x = 0; x < cx; x++, i += 3) {
        const u = Math.min(lastX, (x + 0.5) * grain * sx), a = u | 0, fu = u - a, n = b * nx + a, w0 = w[n], w1 = w[n + 1], w2 = w[n + nx], w3 = w[n + nx + 1];
        const at = (w0 * (1 - fu) + w1 * fu) * (1 - fv) + (w2 * (1 - fu) + w3 * fu) * fv, sign = at < 0 ? 1 : -1;
        const gx = ((w1 - w0) * (1 - fv) + (w3 - w2) * fv) * sx * sign, gy = ((w2 - w0) * (1 - fu) + (w3 - w1) * fu) * sy * sign, gl = Math.sqrt(gx * gx + gy * gy) + 1e-6, flat = k ? Math.max(0, 1 - (gl / k) * 5) : 0, lean = Math.min(1, gl * tilt + flat * Math.min(1, gl * 12)) / gl;
        /* where many still lines meet the plate is level, not still: the least draught clears it towards the lines */
        out[i] = Math.abs(at) + 0.04 * flat; out[i + 1] = gx * lean; out[i + 2] = gy * lean;
      }
    }
    return out;
  };

  /**
   * Where the letters still want sand and where there is too much of it: a flow from one to the other that never crosses
   * itself, solved coarsely from the piles as they stand. The plate leans that way.
   */
  const bw = Math.ceil(cx / HUM_BLOCK), bh = Math.ceil(cy / HUM_BLOCK), over = new Float32Array(bw * bh), level = new Float32Array(bw * bh);
  const conduct = (pile: Uint8Array) => {
    const out = new Float32Array(bw * bh * 2);
    over.fill(0); level.fill(0);
    for (let y = 0, i = 0; y < cy; y++) for (let x = 0, b = ((y / HUM_BLOCK) | 0) * bw; x < cx; x++, i++) over[b + ((x / HUM_BLOCK) | 0)] += pile[i] - heap[i];
    let rest = 0;
    for (const v of over) rest += v;
    rest /= over.length;
    for (let k = 0; k < 44; k++) for (let y = 0; y < bh; y++) for (let x = (y + k) & 1, i = y * bw + x; x < bw; x += 2, i += 2) {
      const l = x ? level[i - 1] : level[i], r = x < bw - 1 ? level[i + 1] : level[i], d = y ? level[i - bw] : level[i], u = y < bh - 1 ? level[i + bw] : level[i];
      level[i] += 1.7 * ((l + r + d + u + (over[i] - rest) / (HUM_BLOCK * HUM_BLOCK)) * 0.25 - level[i]);
    }
    for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) {
      const gx = level[x ? i - 1 : i] - level[x < bw - 1 ? i + 1 : i], gy = level[y ? i - bw : i] - level[y < bh - 1 ? i + bw : i], m = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 0.8) / (Math.sqrt(gx * gx + gy * gy) + 1e-6);
      out[i * 2] = gx * m; out[i * 2 + 1] = gy * m;
    }
    return out;
  };

  /** One blow from below: every grain leaves at once and comes down as it was first strewn. */
  function strike(st: HumState, t: number) {
    const { g } = st, slab = Math.round(Math.sqrt(count) / 2.2);
    /* who goes where: strip by strip and then along the strip, so that paths open like a fan and hardly cross */
    const order = (from: Float32Array, stride: number, at: number) => {
      /* sort by counting: which strip first, then the place along it */
      const sort = (ids: Uint32Array, e: number, reach: number, lo: number, hi: number) => {
        const n = 2048, tally = new Uint32Array(n + 1), out = new Uint32Array(hi - lo), key = (i: number) => Math.min(n - 1, Math.max(0, ((from[i * stride + at + e] + reach) / (2 * reach)) * n | 0));
        for (let q = lo; q < hi; q++) tally[key(ids[q]) + 1]++;
        for (let q = 0; q < n; q++) tally[q + 1] += tally[q];
        for (let q = lo; q < hi; q++) out[tally[key(ids[q])]++] = ids[q];
        ids.set(out, lo);
      };
      const ids = new Uint32Array(count), per = Math.ceil(count / slab);
      for (let i = 0; i < count; i++) ids[i] = i;
      sort(ids, 0, hx, 0, count);
      for (let q = 0; q < count; q += per) sort(ids, 1, hy, q, Math.min(count, q + per));
      return ids;
    };
    const here = order(g, HUM_N, 2), there = order(strewn, 3, 0);
    st.pile.fill(0);
    for (let q = 0; q < count; q++) {
      /* neighbours swap places at random: a crowd, not a grid being stretched */
      const h = Math.imul(q + 1, 0x9e3779b1) ^ (s.seed * 7919), r1 = ((Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 8) & 0xffff) / 65536, r2 = ((Math.imul(h ^ (h >>> 13), 0x297a2d39) >>> 7) & 0xffff) / 65536;
      const i = here[q], j = there[q], k = i * HUM_N, x = g[k + 2], y = g[k + 3];
      /* the plate swings most in its middle, and no two handfuls lie equally loose: a crown with jets in it, not a slab */
      const swell = Math.exp(((x * x) / (hx * hx) + (y * y) / (hy * hy)) * -1.5), clod = 0.5 + 0.5 * Math.sin(x * 9.1 + 1.7 * Math.sin(y * 5.3 + s.seed)) * Math.sin(y * 7.7 + 1.3 * Math.sin(x * 6.1));
      const v = HUM_G * 0.5 * ((0.5 + 0.5 * swell) * (0.76 + 0.24 * clod) * (0.17 + 0.27 * r1 * Math.sqrt(r1)));
      g[k] = x; g[k + 1] = y; g[k + 2] = strewn[j * 3]; g[k + 3] = strewn[j * 3 + 1];
      g[k + 4] = t + r2 * 0.006; g[k + 5] = (2 * v) / HUM_G; st.calm = Math.max(st.calm, g[k + 4] + g[k + 5]);
      g[k + 6] = g[k + 7]; g[k + 7] = strewn[j * 3 + 2];
    }
    for (let i = 0; i < count; i++) st.pile[Math.floor((strewn[i * 3 + 1] + hy) / grain) * cx + Math.floor((strewn[i * 3] + hx) / grain)]++;
  }

  function advance(st: HumState, t: number, input: InputTrack) {
    const { g, pile } = st;
    const f = input.at(t + HUM_DT * 0.5), was = st.hand;
    if (f.down) {
      const [x, y] = s.pick(f.x, f.y, t);
      if (was > 0) { st.hvx += ((x - st.hx) / HUM_DT - st.hvx) * 0.5; st.hvy += ((y - st.hy) / HUM_DT - st.hvy) * 0.5; } else st.hvx = st.hvy = 0;
      st.hx = x; st.hy = y;
    }
    st.hand = f.down ? Math.min(1, was + HUM_DT / 0.05) : Math.max(0, was - HUM_DT / 0.12);
    if (f.down) st.again = -1;
    else if (st.held > 0 && t > s.last[0] + 0.25) st.again = 0;
    else if (st.again >= 0) st.again += HUM_DT;
    st.held = f.down ? st.held + HUM_DT : 0;
    const c = s.cue(st.again >= 0 ? s.last[0] + Math.min(st.again, s.last[1]) : t);
    if (c.struck && !st.struck) { st.struck = true; st.rev++; strike(st, t); return; }
    if (st.struck) return;

    let mode = c.mode, drive = c.drive, field: Float32Array, k: number, turn = 0;
    const touched = f.down;
    if (touched) {
      /* The plate answers a finger with a figure of its own, one that is still exactly where it is held. */
      mode = Math.min(mode, 2);
      const { a, b } = p.modes[mode];
      const wa = read(a.w, st.hx, st.hy), wb = read(b.w, st.hx, st.hy), want = Math.atan2(-wa, wb);
      let by = want - st.turn;
      by -= Math.round(by / Math.PI) * Math.PI; // a figure and its negative are the same figure
      st.turn += was > 0 ? by * 0.35 : by;
      turn = st.turn; drive = Math.max(drive, 0.95 * st.hand);
    } else if (mode < 3) turn = p.modes[mode].turn;
    const isWord = mode >= 3 && p.word.w.length > 0;
    if (isWord) { field = p.word.w; k = p.word.k; } else { field = figure(Math.min(3, mode), mode >= 3 ? p.modes[3].turn : turn); k = p.modes[Math.min(3, mode)].a.k; }
    if (drive < 0.02 && !touched) return;
    st.rev++;

    const rattle = touched ? Number(st.held < 0.13) * st.hand : c.rattle * drive, loose = 0.34 * Math.sqrt(s.power), high = Math.max(0, drive - 0.6) / 0.4, boil = 0.04 + 1.2 * high;
    const gamma = (isWord ? 40 : 75) * s.power, reach = (isWord ? 0.3 : 1.9 / k) * (0.6 + 0.4 * s.power), pull = 0.5 + 0.6 * s.tidy, wild = 1.15 - 0.6 * s.tidy, vmax = HUM_G * 0.5 * (rattle > 0 ? 0.17 : isWord ? 0.1 : 0.085) * Math.sqrt(s.power);
    const tiltBy = isWord ? 6 : 3.2 / k, step = Math.round(t / HUM_DT) + s.seed * 7919, push = Math.hypot(st.hvx, st.hvy), nearHand = touched ? 0.1 * 0.1 : 0;
    if (isWord && (!st.way || Math.round(t / HUM_DT) % 5 === 0)) st.way = conduct(pile);
    const flow = isWord ? st.way : null;
    let plan: Float32Array;
    if (touched) {
      if (spareKey !== `${mode} ${turn}`) { spareKey = `${mode} ${turn}`; survey(field, tiltBy, spare, k); }
      plan = spare;
    } else kept.set(mode, plan = kept.get(mode) ?? survey(field, tiltBy, new Float32Array(cx * cy * 3), isWord ? 0 : k));
    /* every grain is asked every other step: the plate swings a hundred times in between */
    for (let i = step & 1, q = i * HUM_N; i < count; i += 2, q += 2 * HUM_N) {
      if (g[q + 4] + g[q + 5] > t) continue;
      const x = g[q + 2], y = g[q + 3];
      const cell = ((y + hy) / grain | 0) * cx + ((x + hx) / grain | 0), stack = pile[cell], w = plan[cell * 3];
      let amp = w * drive, shoved = false;
      /* what is heaped higher than its neighbours lies looser, and travels until the letter is level */
      const heaped = isWord && w < 0.06 && stack > heap[cell];
      if (heaped) amp = Math.min(0.8, amp + boil * (stack - heap[cell]));
      /* a plate that only rattles is quietest at its stem */
      const wander = rattle > 0 ? rattle * (0.92 - 0.5 * Math.exp((x * x + y * y) * -1.6)) : 0;
      if (wander > 0) amp = wander;
      if (nearHand && push > 0.25) { const dx = x - st.hx, dy = y - st.hy; shoved = dx * dx + dy * dy < nearHand; }
      if (amp * gamma < 1 && !shoved) continue;
      const over = stack - 1 - g[q + 7];
      if (over > 0 && amp * gamma < 1 + 1.6 * over) continue; // others lie on top of it: it takes more to throw the lot
      /* two numbers out of one hash */
      let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(step, 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
      if (amp < 0.2 && !wander && (h >>> 21) > 1000 + amp * 7000) continue; // the least throws come less often than the hardest
      const way = h & 0x3ff, r1 = way / 1024, r2 = ((h >>> 10) & 0x3ff) / 1024, r3 = ((h >>> 20) & 0x7ff) / 2048;
      let tx: number, ty: number, vz: number;
      if (shoved) {
        const e = 0.05 + 0.05 * r1;
        tx = x + st.hvx * e + (x - st.hx) * 0.5; ty = y + st.hvy * e + (y - st.hy) * 0.5; vz = vmax * (0.25 + 0.5 * r2);
      } else {
        /* the swinging plate leans away from its loud places, and throws the way it leans */
        const d = (wander || heaped ? loose : reach) * (heaped ? Math.max(amp, 0.5 * high) : amp) * (0.35 + 0.65 * r3), lean = wander || heaped ? 0 : pull;
        let ax = plan[cell * 3 + 1] * lean, ay = plan[cell * 3 + 2] * lean;
        if (flow) { const b = ((((y + hy) / grain | 0) / HUM_BLOCK | 0) * bw + (((x + hx) / grain | 0) / HUM_BLOCK | 0)) * 2; ax += flow[b] * 1.1; ay += flow[b + 1] * 1.1; }
        tx = x + d * (humCos[way] * wild + ax); ty = y + d * (humSin[way] * wild + ay);
        vz = vmax * (0.12 + 0.88 * amp) * (0.45 + 0.55 * r2);
      }
      /* the machined lip sends a grain back */
      if (round) { const r = Math.sqrt(tx * tx + ty * ty); if (r > inR) { const m = Math.max(0.2, (2 * inR - r) / r); tx *= m; ty *= m; } }
      else {
        if (tx > inX) tx = Math.max(-inX, 2 * inX - tx); else if (tx < -inX) tx = Math.min(inX, -2 * inX - tx);
        if (ty > inY) ty = Math.max(-inY, 2 * inY - ty); else if (ty < -inY) ty = Math.min(inY, -2 * inY - ty);
      }
      pile[cell]--;
      const X = (tx + hx) / grain | 0, Y = (ty + hy) / grain | 0;
      /* a grain that lands on a slope steeper than sand can stand rolls down it */
      for (let roll = 0, at = Y * cx + X; roll < 14; roll++) {
        const top = pile[at];
        if (top < 2) break;
        const m = (h >>> roll) & 3, a = around[m], b = around[m + 1], c = around[m + 2], e = around[m + 3];
        let low = top - 1, go = 0, z = pile[at + a];
        if (z < low) { low = z; go = a; }
        if ((z = pile[at + b]) < low) { low = z; go = b; }
        if ((z = pile[at + c]) < low) { low = z; go = c; }
        if ((z = pile[at + e]) < low) { low = z; go = e; }
        if (!go) break;
        at += go;
        if (go === 1) tx += grain; else if (go === -1) tx -= grain; else if (go > 0) ty += grain; else ty -= grain;
        if (Math.abs(tx) > inX - grain || Math.abs(ty) > inY - grain) break;
      }
      tx = Math.fround(tx); ty = Math.fround(ty); // the cell is found again from what is stored
      const land = ((ty + hy) / grain | 0) * cx + ((tx + hx) / grain | 0);
      g[q] = x; g[q + 1] = y; g[q + 2] = tx; g[q + 3] = ty;
      g[q + 4] = t + r2 * HUM_DT * 1.8; g[q + 5] = (2 * vz) / HUM_G;
      g[q + 6] = g[q + 7]; g[q + 7] = pile[land]++;
    }
  }
  return { init, clone, advance };
}
export type HumWorld = ReturnType<typeof humWorld>;

/**
 * The sand's own film: any moment gives the same state whether it was played to, jumped to or gone back to. Like Sim in
 * core, and it can also be run ahead in small slices, so that a jump finds its way prepared.
 */
export class HumReel {
  private readonly world: HumWorld;
  private readonly input: InputTrack;
  private state: HumState;
  private step = 0;
  private saved: HumState[] = [];
  private scout: HumState | null = null;
  private far = 0;
  constructor(world: HumWorld, input: InputTrack) {
    this.world = world;
    this.input = input;
    this.state = world.init();
    this.saved[0] = world.clone(this.state);
  }
  /** Where nothing has moved since the last snapshot, the two share their grains. */
  private keep(s: HumState, step: number) {
    const slot = step / HUM_EVERY, last = this.saved[slot - 1];
    if (slot % 1 || this.saved[slot] || !last) return;
    this.saved[slot] = last.rev === s.rev ? { ...s, g: last.g, pile: last.pile } : this.world.clone(s);
  }
  at(t: number): HumState {
    const want = Math.max(0, Math.floor(t / HUM_DT + 1e-6)), slot = Math.min(Math.floor(want / HUM_EVERY), this.saved.length - 1) * HUM_EVERY;
    if (want < this.step || slot > this.step) { this.state = this.world.clone(this.saved[slot / HUM_EVERY]); this.step = slot; }
    while (this.step < want) { this.world.advance(this.state, this.step * HUM_DT, this.input); this.keep(this.state, ++this.step); }
    return this.state;
  }
  /** Work ahead for a few milliseconds; true while there is more to do before `until`. */
  ahead(ms: number, until: number): boolean {
    const from = (this.saved.length - 1) * HUM_EVERY, stop = performance.now() + ms;
    if (!this.scout || this.far < from) { this.scout = this.world.clone(this.saved[from / HUM_EVERY]); this.far = from; }
    while (this.far * HUM_DT < until) {
      if (performance.now() > stop) return true;
      this.world.advance(this.scout, this.far * HUM_DT, this.input);
      this.keep(this.scout, ++this.far);
    }
    this.scout = null;
    return false;
  }
  /** New input arrived at time t. */
  forget(t: number) {
    const step = Math.max(0, Math.floor(t / HUM_DT));
    this.scout = null;
    this.saved.length = Math.min(this.saved.length, Math.floor(step / HUM_EVERY) + 1);
    if (this.step > step) { const slot = this.saved.length - 1; this.state = this.world.clone(this.saved[slot]); this.step = slot * HUM_EVERY; }
  }
}
