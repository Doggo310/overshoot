import { at, clamp, mix, smooth, type InputTrack, type Score } from '../../core';
import { SLIP_RIP, slipTearAt } from './score';
import { SLIP_WANDER } from './type';

/**
 * The paper is a ladder: stiff rungs across, two rails along. It bends and twists the way a strip of paper
 * can, remembers the roll it comes from, and does not stretch. Everything is in paper widths; the middle of
 * the cutter's edge is 0, 0, 0, y points up and z towards the eye.
 */
export interface SlipStrip {
  /** Rung i, side e (0 left, 1 right): x, y, z at (i * 2 + e) * 3. Rung 0 is the lower end. */
  p: Float64Array;
  v: Float64Array;
  /** The speed over the last moments: what a shutter sees of a jolt. */
  m: Float64Array;
  n: number;
  /** How much of it is below the teeth. */
  out: number;
  /** Where it was torn off; -1 while it hangs from the slot. */
  cut: number;
}
export interface SlipState {
  hung: SlipStrip;
  loose: SlipStrip | null;
  torn: boolean;
  /** What the outside is told. */
  value: boolean;
  /** Since when it has been printing, or since when the slot has been empty. */
  since: number;
  printing: boolean;
  /** Another one was asked for while this one was tearing. */
  next: boolean;
  hand: { on: boolean; ghost: boolean; loose: boolean; s: number; u: number; x: number; y: number; z: number; at: number[]; from: number; radius: number; turn: number; /** How far the fingers were beyond the paper when it gave way. */ beyond: number[]; gave: number };
  /** 0 slack, 1 about to tear. */
  strain: number;
  /** The edge that gives first: -1 left, 1 right. */
  side: number;
  rip: number;
  /** When it last began to tear; -9 never. */
  began: number;
  give: number;
  freed: number;
  pressed: boolean;
}
export interface SlipEye {
  eye: number[]; right: number[]; up: number[]; ahead: number[];
  /** Screen position of a point `far` away: (mid + zoom * x / far) in stage fractions. */
  mid: [number, number]; zoom: [number, number];
}
export interface SlipSetup {
  stops: number[];
  length: number;
  curl: number;
  pull: number;
  live: boolean;
  score: Score;
  wall: number;
  look(t: number): SlipEye;
}

export const SLIP_DT = 1 / 240;
export const SLIP_OUT = 0.2;                 // the paper leaves the slot leaning towards the eye
const SLIP_PARTS = 4;
const SLIP_G = 44;                           // slower than the real thing, which would be gone before one saw it
const SLIP_STIFF = 0.44;                     // the length of paper that can carry itself
const slipExit = [0, -Math.cos(SLIP_OUT), Math.sin(SLIP_OUT)];

export function slipSeen(e: SlipEye, x: number, y: number, z: number): [number, number, number] {
  const dx = x - e.eye[0], dy = y - e.eye[1], dz = z - e.eye[2];
  const far = dx * e.ahead[0] + dy * e.ahead[1] + dz * e.ahead[2];
  return [
    e.mid[0] + (e.zoom[0] * (dx * e.right[0] + dy * e.right[1] + dz * e.right[2])) / far,
    e.mid[1] - (e.zoom[1] * (dx * e.up[0] + dy * e.up[1] + dz * e.up[2])) / far,
    far,
  ];
}
/** The point under the finger at depth z. */
const slipReach = (e: SlipEye, sx: number, sy: number, z: number) => {
  const a = (sx - e.mid[0]) / e.zoom[0], b = -(sy - e.mid[1]) / e.zoom[1];
  const d = [0, 1, 2].map((k) => e.ahead[k] + e.right[k] * a + e.up[k] * b), far = (z - e.eye[2]) / d[2];
  return [e.eye[0] + d[0] * far, e.eye[1] + d[1] * far, z];
};

export function slipWorld(c: SlipSetup) {
  const ds = c.length / Math.max(6, Math.round(c.length / 0.08)), n = Math.round(c.length / ds) + 3;
  const h = SLIP_DT / SLIP_PARTS, ih2 = 1 / (h * h);
  const bendy = ds ** 4 * ih2 / (4 * SLIP_G * SLIP_STIFF ** 3);
  const tearAt = slipTearAt(c.score);
  const last = c.stops.length - 1, tongue = c.stops[0];
  const row = (v: number) => { const i = clamp(Math.floor(v), 0, last - 1); return mix(c.stops[i], c.stops[i + 1], clamp(v - i)); };
  /** Behind a torn-off slip the head feeds a blank tongue; in the film also the next title. */
  const afterwards = (v: number) => (v < 0 ? mix(tongue, SLIP_WANDER, -v) : c.live ? tongue : row(v));
  const rate = c.live ? 1.35 : 1;

  /** Memory of the roll: the free end curls most. In a product it lies flatter, so that the last line can be read. */
  const roll = tongue * 0.4, tip = c.live ? 1.2 : 3;
  const rest = (s: number) => -c.curl * (c.live ? 1.1 : 1.5) - (c.curl * tip / roll) * Math.exp(-s / roll);

  const strip = (out: number, size = n): SlipStrip => {
    const s: SlipStrip = { p: new Float64Array(size * 6), v: new Float64Array(size * 6), m: new Float64Array(size * 6), n: size, out, cut: -1 };
    for (let i = 0; i < size; i++) place(s, i, out);
    return s;
  };
  /** Rung i where the slot holds it. */
  function place(s: SlipStrip, i: number, out: number) {
    const far = out - i * ds;
    for (let e = 0; e < 2; e++) {
      const o = (i * 2 + e) * 3;
      s.p[o] = e - 0.5; s.p[o + 1] = slipExit[1] * far; s.p[o + 2] = slipExit[2] * far;
    }
  }

  const old = new Float64Array(n * 6);
  interface Tug { s: number; u: number; to: number[]; soft: number }
  const nrm = [0, 0, 0];
  /** One short step. `out` paper widths are below the teeth when it is over. */
  function push(b: SlipStrip, out: number, tugs: Tug[], loosen: number, calm: number) {
    const { p, v } = b, hung = b.cut < 0;
    const held = hung ? Math.min(b.n, Math.max(1, Math.ceil(out / ds - 1e-6))) : b.n;   // rungs from here up are in the slot
    const slow = Math.exp(-calm * h), move = out - b.out;
    b.out = out;
    old.set(p.subarray(0, b.n * 6));
    for (let i = 0; i < b.n; i++) {
      if (i >= held) { place(b, i, out); for (let k = 0; k < 6; k++) v[i * 6 + k] = (slipExit[k % 3] * move) / h; continue; }
      const a = i * 6, lo = Math.max(0, i - 1) * 6, hi = Math.min(b.n - 1, i + 1) * 6;
      // air: broadside it resists, edge on it hardly does
      const ax = p[a + 3] - p[a], ay = p[a + 4] - p[a + 1], az = p[a + 5] - p[a + 2];
      const tx = p[hi] - p[lo], ty = p[hi + 1] - p[lo + 1], tz = p[hi + 2] - p[lo + 2];
      let nx = ay * tz - az * ty, ny = az * tx - ax * tz, nz = ax * ty - ay * tx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      for (let e = 0; e < 2; e++) {
        const o = a + e * 3;
        const vn = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz, drag = Math.min(0.5, 2 * (Math.abs(vn) + 0.8) * h) * vn;
        v[o] = (v[o] - drag * nx) * slow;
        v[o + 1] = (v[o + 1] - drag * ny) * slow - SLIP_G * h;
        v[o + 2] = (v[o + 2] - drag * nz) * slow;
        p[o] += v[o] * h; p[o + 1] += v[o + 1] * h; p[o + 2] += v[o + 2] * h;
      }
    }
    const w = (i: number) => (i < held ? 1 : 0);
    const link = (i: number, j: number, wi: number, wj: number, len: number, give: number, slack: number) => {
      const x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.hypot(x, y, z) || 1e-9, off = l - len;
      const sum = wi + wj + (off < 0 ? slack : give);
      if (!(wi + wj)) return;
      const k = off / l / sum;
      p[i] += x * k * wi; p[i + 1] += y * k * wi; p[i + 2] += z * k * wi;
      p[j] -= x * k * wj; p[j + 1] -= y * k * wj; p[j + 2] -= z * k * wj;
    };
    const skew = Math.hypot(1, ds);
    for (let sweep = 0; sweep < 2; sweep++) {
      for (let q = 0; q < b.n; q++) {
        const i = sweep ? b.n - 1 - q : q, a = i * 6, wi = w(i);
        if (wi) link(a, a + 3, 1, 1, 1, 0, 0);
        const near = hung ? loosen * Math.exp(-(out - i * ds) / 0.24) : 0;
        if (i < Math.min(held, b.n - 1)) {
          const wj = w(i + 1), up = a + 6;
          link(a, up, wi, wj, ds, 0, near * 14); link(a + 3, up + 3, wi, wj, ds, 0, near * 14);
          link(a, up + 3, wi, wj, skew, 0.05 + near * 14, 0.05 + near * 14); link(a + 3, up, wi, wj, skew, 0.05 + near * 14, 0.05 + near * 14);
          // twist
          for (let k = 0; k < 3; k++) {
            const d = (p[up + 3 + k] - p[up + k]) - (p[a + 3 + k] - p[a + k]), m = d / (2 * wi + 2 * wj + 6 + near * 20);
            p[a + 3 + k] += m * wi; p[a + k] -= m * wi; p[up + 3 + k] -= m * wj; p[up + k] += m * wj;
          }
        }
        if (i > 0 && i < b.n - 1 && i <= held) {
          const lo = a - 6, hi = a + 6, wl = w(i - 1), wh = w(i + 1), sum = 0.25 * (wl + wh) + wi;
          if (!sum) continue;
          const ax = p[a + 3] - p[a], ay = p[a + 4] - p[a + 1], az = p[a + 5] - p[a + 2];
          const tx = p[hi] + p[hi + 3] - p[lo] - p[lo + 3], ty = p[hi + 1] + p[hi + 4] - p[lo + 1] - p[lo + 4], tz = p[hi + 2] + p[hi + 5] - p[lo + 2] - p[lo + 5];
          nrm[0] = ay * tz - az * ty; nrm[1] = az * tx - ax * tz; nrm[2] = ax * ty - ay * tx;
          const nl = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
          for (let k = 0; k < 3; k++) nrm[k] /= nl;
          const bow = (rest(i * ds) * ds * ds) / 2;
          for (let e = 0; e < 2; e++) {
            const o = e * 3, r = [0, 1, 2].map((k) => (p[lo + o + k] + p[hi + o + k]) / 2 - p[a + o + k]);
            const rn = r[0] * nrm[0] + r[1] * nrm[1] + r[2] * nrm[2];
            const kn = (rn + bow) / (sum + bendy), ki = 1 / (sum + 0.03 + near * 20);
            for (let k = 0; k < 3; k++) {
              const m = kn * nrm[k] + ki * (r[k] - rn * nrm[k]);
              p[lo + o + k] -= 0.5 * m * wl; p[hi + o + k] -= 0.5 * m * wh; p[a + o + k] += m * wi;
            }
          }
        }
      }
      for (const g of tugs) {
        const j = clamp(Math.floor(g.s / ds), 0, b.n - 2), f = clamp(g.s / ds - j, 0, 1.2), a = j * 6;
        const part = [(1 - f) * (1 - g.u), (1 - f) * g.u, f * (1 - g.u), f * g.u];
        let sum = g.soft;
        for (let k = 0; k < 4; k++) sum += part[k] * part[k] * w(j + (k >> 1));
        for (let k = 0; k < 3; k++) {
          let here = 0;
          for (let m = 0; m < 4; m++) here += part[m] * p[a + m * 3 + k];
          const d = (g.to[k] - here) / sum;
          for (let m = 0; m < 4; m++) p[a + m * 3 + k] += d * part[m] * w(j + (m >> 1));
        }
      }
    }
    for (let i = 0; i < held; i++) for (let k = 0; k < 6; k++) {
      const o = i * 6 + k;
      if (k % 3 === 2 && p[o] < c.wall + 0.01) p[o] = c.wall + 0.01;
      v[o] = (p[o] - old[o]) / h;
    }
    // a little of every wrinkle is lost inside the paper
    for (let i = 1; i < held; i++) for (let k = 0; k < 6; k++) {
      const o = i * 6 + k, d = (v[o] - v[o - 6]) * 0.012;
      v[o] -= d; v[o - 6] += d;
    }
  }

  const spot = (b: SlipStrip, s: number, u: number) => {
    const j = clamp(Math.floor(s / ds), 0, b.n - 2), f = s / ds - j, a = j * 6;
    return [0, 1, 2].map((k) => mix(mix(b.p[a + k], b.p[a + 3 + k], u), mix(b.p[a + 6 + k], b.p[a + 9 + k], u), f));
  };

  /** Which place on the hanging paper is under this point of the stage? */
  function pick(b: SlipStrip, t: number, x: number, y: number, slop = 0.06): [number, number] | null {
    const e = c.look(t), top = Math.min(b.n - 2, Math.floor(b.out / ds));
    const size = e.zoom[1] / e.zoom[0];                // stage fractions to equal units
    let best: [number, number] | null = null, miss = 1e9;
    for (let i = 0; i <= top; i++) {
      const at4 = [0, 1, 2, 3].map((k) => { const o = i * 6 + k * 3, q = slipSeen(e, b.p[o], b.p[o + 1], b.p[o + 2]); return [q[0] * size, q[1]]; });
      const lo = [(at4[0][0] + at4[1][0]) / 2, (at4[0][1] + at4[1][1]) / 2], hi = [(at4[2][0] + at4[3][0]) / 2, (at4[2][1] + at4[3][1]) / 2];
      const ax = at4[1][0] - at4[0][0], ay = at4[1][1] - at4[0][1], bx = hi[0] - lo[0], by = hi[1] - lo[1], det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-9) continue;
      const dx = x * size - lo[0], dy = y - lo[1];
      const u = (dx * by - dy * bx) / det, f = (ax * dy - ay * dx) / det;
      const over = Math.max(0, Math.abs(u) - 0.5) + Math.max(0, -f, f - 1) * ds;
      if (over < miss - 1e-9) { miss = over; best = [clamp((i + f) * ds, 0.02, b.out), clamp(u + 0.5, 0.02, 0.98)]; }
    }
    return miss <= slop ? best : null;
  }

  /** Hangs still, after everything has died down. */
  const settled = (out: number) => {
    const b = strip(out);
    for (let k = 0; k < 1.6 / h; k++) push(b, out, [], 0, k * h < 1.1 ? 7 : 25);
    b.v.fill(0);
    b.m.fill(0);
    return b;
  };
  let full: SlipStrip | null = null, empty: SlipStrip | null = null;
  const copy = (b: SlipStrip): SlipStrip => ({ ...b, p: b.p.slice(), v: b.v.slice(), m: b.m.slice() });
  const clone = (s: SlipState): SlipState => ({ ...s, hung: copy(s.hung), loose: s.loose && copy(s.loose), hand: { ...s.hand, at: s.hand.at.slice(), beyond: s.hand.beyond.slice() } });

  const init = (value: boolean) => (): SlipState => {
    const stands = c.live && !value;
    const hung = stands ? (full ??= settled(c.length)) : (empty ??= settled(c.live ? tongue : row(at(c.score, 'feed', 0))));
    return {
      hung: copy(hung), loose: null, torn: c.live && value, value: c.live && value, since: stands ? -1e3 : c.live ? -1e3 : 0, printing: !(c.live && value), next: false,
      hand: { on: false, ghost: false, loose: false, s: 0, u: 0.5, x: 0, y: 0, z: 0, at: [0, 0, 0], from: 0, radius: 0, turn: 0, beyond: [0, 0, 0], gave: -9 },
      strain: 0, side: -1, rip: -1, began: -9, give: 0, freed: -1, pressed: false,
    };
  };

  function advance(s: SlipState, t: number, input: InputTrack) {
    const { hand } = s, dt = SLIP_DT;
    const again = () => { s.torn = s.value = s.next = false; s.printing = true; s.since = t; };
    /* ---- what has been asked for ---- */
    for (const m of input.sent(t - dt, t)) {
      if (m.value && !s.torn && s.rip < 0) {
        if (m.page) s.value = true;                                          // a key has done it when the paper has given way
        if (!hand.on) {
          const u = 0.76, reach = clamp(s.hung.out * 0.2, 0.08, 0.3), g = spot(s.hung, reach, u);
          Object.assign(hand, { on: true, ghost: true, loose: false, s: reach, u, at: g, x: g[0], y: g[1], z: g[2], from: t, radius: Math.hypot(g[0], g[1]), turn: Math.atan2(g[0], -g[1]) });
        }
      } else if (!m.value && m.page && s.value) {
        s.value = false;
        if (s.torn) again();
        else if (s.rip >= 0) s.next = true;                              // too late to keep this one
        else if (hand.ghost) { hand.on = false; hand.ghost = false; }    // let go before it tears
      }
    }
    const f = input.at(t);
    if (f.down && !s.pressed && !s.torn && s.rip < 0) {
      const hit = pick(s.hung, t, f.x, f.y);
      if (hit) {
        const g = spot(s.hung, hit[0], hit[1]);
        Object.assign(hand, { on: true, ghost: false, loose: false, s: hit[0], u: hit[1], at: g, x: g[0], y: g[1], z: g[2], from: t });
      }
    }
    s.pressed = f.down;
    let far = 0;
    if (hand.on && !hand.ghost) {
      if (!f.down) { hand.on = false; if (hand.loose) s.freed = t; }
      else {
        const flat = slipReach(c.look(t), f.x, f.y, hand.at[2]), away = Math.hypot(flat[0] - hand.at[0], flat[1] - hand.at[1]);
        const to = slipReach(c.look(t), f.x, f.y, hand.at[2] + 0.1 * smooth(0, 0.3, away));
        [hand.x, hand.y, hand.z] = to;
      }
    } else if (hand.on) {
      const hold = c.score.tracks.pull.keys[0].t;
      far = at(c.score, 'pull', hold + (t - hand.from) * (c.live ? 1.7 : 1));
      const p = Math.min(far, 1), q = Math.max(0, far - 1);
      const turn = hand.turn + p * 0.13, reach = hand.radius * (1 + 0.03 * p) + 0.2 * c.pull * p * p;
      hand.x = Math.sin(turn) * reach - 0.1 * smooth(0, 1, q);
      hand.y = -Math.cos(turn) * reach + 0.95 * q;
      hand.z = hand.at[2] + 0.2 * p + 0.3 * q;
      if (far > 1.96) { hand.on = false; s.freed = t; if (!hand.loose) s.strain = 0; }
    }

    /* ---- the motor ---- */
    let want = s.hung.out - s.give;
    if (s.rip < 0) {
      want = s.torn ? afterwards(at(c.score, 'next', tearAt + t - s.since)) : row(at(c.score, 'feed', (t - s.since) * rate));
    }
    const fed = s.hung.out - s.give, moved = fed + clamp(want - fed, 0, (s.torn ? 6 : 3.2) * dt);

    /* ---- the pull, and when it is too much ---- */
    const pulls = hand.on && !hand.loose && s.rip < 0;
    let strain = 0, down = 0;
    if (pulls) {
      // Paper does not stretch: the fingers come no further than its length, and what they want beyond that is pull.
      const bx = hand.u - 0.5, free = Math.max(0.04, s.hung.out - hand.s), dx = hand.x - bx, reach = Math.hypot(dx, hand.y, hand.z);
      const k = Math.min(1, free / reach), over = Math.max(0, reach - free) / 0.17, askew = (bx + dx * k - hand.at[0]) / 0.24;
      const held = [bx + dx * k, hand.y * k, hand.z * k];
      hand.beyond = [held[0] - hand.x, held[1] - hand.y, held[2] - hand.z];
      hand.gave = t;
      [hand.x, hand.y, hand.z] = held;
      strain = Math.hypot(over, askew) / c.pull;
      down = Math.min(1, over);
      const lever = askew - bx * over;                 // which edge carries it
      if (Math.abs(lever) > 0.05) s.side = lever > 0 ? -1 : 1;
    }
    s.strain += (strain - s.strain) * (1 - Math.exp(-dt / (strain > s.strain ? 0.02 : 0.05)));
    const givesTo = pulls ? 0.05 * down : 0;
    s.give += (givesTo - s.give) * (1 - Math.exp(-dt / 0.035));
    const out = moved + s.give;
    if (pulls && (s.strain >= 1 || (hand.ghost && far >= 1))) {
      const cut = out, size = Math.min(n, Math.floor(cut / ds) + 2);
      s.loose = { p: s.hung.p.slice(0, size * 6), v: s.hung.v.slice(0, size * 6), m: s.hung.m.slice(0, size * 6), n: size, out: cut, cut };
      s.hung = strip(SLIP_WANDER);
      hand.loose = true;
      s.rip = s.began = t;
      s.give = 0;
      s.freed = -1;
    }

    /* ---- the tear runs from one edge to the other; what still holds is a hinge ---- */
    if (hand.on && hand.loose) {                      // a hand that suddenly meets nothing still needs a moment
      const left = Math.exp(-(t - hand.gave) / 0.07);
      hand.x += hand.beyond[0] * left; hand.y += hand.beyond[1] * left; hand.z += hand.beyond[2] * left;
    }
    const tugs: Tug[] = [];
    if (hand.on) tugs.push({ s: hand.s, u: hand.u, to: [hand.x, hand.y, hand.z], soft: 2 });
    if (s.loose) {
      const run = s.rip >= 0 ? (t - s.rip) / SLIP_RIP : 2;
      if (run < 1) {
        const w = mix(slipRun(run), 1, 0.55), u = s.side < 0 ? w : 1 - w;
        tugs.push({ s: s.loose.cut, u, to: [u - 0.5, 0, 0], soft: 0.02 });
      } else if (s.rip >= 0) { s.rip = -1; s.torn = s.value = true; s.printing = false; s.since = t; s.strain = 0; if (s.next) again(); }
      for (let k = 0; k < SLIP_PARTS; k++) push(s.loose, s.loose.out, tugs, 0, 0.15);
      if (s.freed >= 0 && !hand.on) {
        let top = -1e9;
        for (let i = 1; i < s.loose.p.length; i += 3) top = Math.max(top, s.loose.p[i]);
        if (top < -4 || t - s.freed > 2.6) s.loose = null;
      }
    }
    for (const b of s.loose ? [s.hung, s.loose] : [s.hung]) for (let i = 0; i < b.v.length; i++) b.m[i] += (b.v[i] - b.m[i]) * 0.3;
    const from = s.hung.out, to = s.rip === t ? from : out;
    const mine = hand.on && !hand.loose ? tugs : [];
    for (let k = 1; k <= SLIP_PARTS; k++) push(s.hung, mix(from, to, k / SLIP_PARTS), mine, clamp(s.strain), 1.6);
  }
  return { ds, n, init, clone, advance, pick };
}
/** The tear starts with a jerk, sticks for a moment and runs through. */
export const slipRun = (p: number) => clamp(p < 0.4 ? 0.1 * smooth(0, 0.14, p) + 0.03 * p : 0.112 + 0.888 * ((p - 0.4) / 0.6) ** 1.3);
export type SlipWorld = ReturnType<typeof slipWorld>;
