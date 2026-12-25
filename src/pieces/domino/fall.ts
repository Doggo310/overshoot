import type { InputTrack } from '../../core';
import { DOMINO_LANE, type DominoField } from './field';

/**
 * Every slab is a rigid body on a hinge: it rocks on its foot, tips over its front edge once its weight is past it, and
 * whoever stands in the way takes the blow. Nothing says how fast the front runs; that is what comes out.
 */
export const DOMINO_DT = 1 / 240;

export interface DominoState {
  /** Lean from upright, forwards positive, and how fast it changes. */
  a: Float32Array;
  v: Float32Array;
  /** Steps it has been lying still; past 24 it sleeps until somebody touches it. */
  z: Uint8Array;
  /** Steps until the spring of a slab that was knocked over takes hold again. */
  w: Uint8Array;
  /** The slab a hand holds, or -1, how far the hand was from it, and when it let go. */
  held: number;
  off: number;
  sx: number;
  sy: number;
  last: number;
}

export interface DominoCue {
  /** How far the first slab has been pushed, 0..1; the moment it crosses 0.5 is the push. */
  push: number;
  /** Springs under the word, 0..1: they let go from left to right. */
  rise: number;
  /** Row the lifting has reached, counted from the front, in rows. */
  lift: number;
}
export interface DominoSpec {
  field: DominoField;
  /** Thickness of a slab; its height is 1. */
  thick: number;
  /** Heights per second squared. */
  gravity: number;
  /** Strength of the hinges, 1 = usual. */
  spring: number;
  /** Seconds the first slab takes to make up its mind. */
  teeter: number;
  cue: (t: number) => DominoCue;
  /** From when on a slab that a hand has set up falls again. */
  loose: number;
  /** Where on the floor a point of the stage is, and how much the camera looks down (cotangent). */
  pick: (x: number, y: number, t: number) => [number, number, number];
}

const HALF = Math.PI / 2, DOZE = 24, STUN = 130, KNOCK = 0.22;

export function dominoFall(spec: DominoSpec) {
  const { field, thick: d, gravity: G, cue } = spec, SPRING = 1.15 * spec.spring;
  const { count: n, next, word, row, rows, y, x } = field;
  const arm = 0.5 * Math.hypot(1, d), tip = Math.atan(d), k = (3 * G) / (4 * arm);
  /** The push that just gets the first slab over its own edge: it hangs there for `teeter` seconds before it goes. */
  let nudge = 0;
  for (let lo = Math.sqrt(2 * k * (1 - Math.cos(tip))) * 0.9, hi = lo * 3, turn = 0; turn < 30; turn++) {
    nudge = (lo + hi) / 2;
    let q = 0, w = nudge, t = 0;
    while (t < 3 && q >= 0 && q < tip * 1.8) { w += k * Math.sin(q - tip) * DOMINO_DT; q += w * DOMINO_DT; t += DOMINO_DT; }
    if (q < 0 || t > spec.teeter) lo = nudge; else hi = nudge;
  }
  const dist = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) for (let q = 0; q < 2; q++) { const j = next[i * 2 + q]; dist[i * 2 + q] = j < 0 ? 0 : y[j] - y[i]; }
  /** Reading order, 0..1. */
  const [left, , right] = field.box, order = x.map((v) => Math.min(1, Math.max(0, (v - left) / (right - left))));
  const cos = new Float32Array(n).fill(1), sin = new Float32Array(n), from = new Float32Array(n), angle = new Float32Array(n), pulled = new Uint8Array(n), busy = new Int32Array(n);
  const middle = (field.first - 1) / 2;

  const init = (): DominoState => ({ a: new Float32Array(n), v: new Float32Array(n), z: new Uint8Array(n).fill(DOZE), w: new Uint8Array(n), held: -1, off: 0, sx: 0, sy: 0, last: -9 });
  const clone = (s: DominoState): DominoState => ({ ...s, a: s.a.slice(), v: s.v.slice(), z: s.z.slice(), w: s.w.slice() });

  /** The slab under a finger: the one in front wins. */
  function under(s: DominoState, fx: number, fy: number, cot: number) {
    let best = -1, far = 0.12;
    for (let i = 0; i < n; i++) {
      const dx = Math.abs(fx - x[i]) - 0.27;
      if (dx > 0.1) continue;
      // Foot and tip as the camera sees them on the floor.
      const top = y[i] + Math.sin(s.a[i]) - Math.cos(s.a[i]) * cot, lo = Math.min(y[i], top), hi = Math.max(y[i], top);
      const e = Math.max(dx, 0) + Math.max(lo - fy, fy - hi, 0);
      if (e <= far + (Math.cos(s.a[i]) > 0.6 ? 0.02 : 0)) { far = Math.min(far, e); best = i; }
    }
    return best;
  }
  const byTip = (s: DominoState, i: number, fy: number, cot: number) => {
    const R = Math.hypot(1, cot), e = (fy - y[i]) / R;
    return Math.atan(cot) + Math.asin(Math.max(-1, Math.min(1, e)));
  };

  function advance(s: DominoState, t: number, input: InputTrack) {
    const { a, v, z } = s, dt = DOMINO_DT, c0 = cue(t), c1 = cue(t + dt);
    if (c0.push < 0.5 && c1.push >= 0.5) for (let i = 0; i < field.first; i++) { v[i] += nudge * (1 + 0.04 * Math.abs(i - middle)); z[i] = 0; }

    /* the hand */
    const touch = input.at(t);
    let aim = 0;
    if (touch.down) {
      const [fx, fy, cot] = spec.pick(touch.x, touch.y, t);
      const slid = s.held >= 0 && Math.abs(fx - x[s.held]) > 0.36;
      if (s.held < 0 || slid) {
        const i = under(s, fx, fy, cot);
        if (i >= 0) {
          const was = s.held;
          s.held = i;
          if (was < 0) { s.sx = fx; s.sy = fy; }
          // Pressing alone already leans it a little.
          s.off = a[i] - byTip(s, i, fy, cot) + (was < 0 ? 0.07 : a[was] - a[i] > 0.05 ? a[was] - a[i] : 0);
        } else if (slid) s.held = -1;
      }
      if (s.held >= 0) aim = byTip(s, s.held, fy, cot) + s.off;
      s.last = t;
    } else if (s.held >= 0) { s.held = -1; s.last = t; }
    const held = s.held, idle = t > spec.loose && !touch.down && t - s.last > 0.9;

    /** A hand is wider than one slab: the ones beside it that stand or lie alike go along. */
    const hand = (i: number) => held >= 0 && (i === held || (row[i] === row[held] && word[i] === word[held] && Math.abs(x[i] - x[held]) < 1.7 * DOMINO_LANE && Math.abs(a[i] - a[held]) < 0.5));
    /* weight, springs */
    if (held >= 0) z[held] = 0;
    for (let i = 0; i < n; i++) {
      const up = c0.lift > 0 ? Math.min(1, Math.max(0, (c0.lift - (rows - 1 - row[i])) * 0.5)) : 0;
      if (s.w[i]) s.w[i]--;
      const spring = word[i] && !s.w[i] ? Math.max(Math.min(1, Math.max(0, (c0.rise * 1.3 - order[i]) / 0.3)), up) : up;
      const q = a[i], w = v[i];
      pulled[i] = spring > 0 ? 1 : 0;
      if (held >= 0 && hand(i)) {
        z[i] = 0; s.w[i] = 0; v[i] = w + Math.max(-90 * dt, Math.min(90 * dt, (Math.max(-1.5, Math.min(HALF, aim)) - q) * 30 - w));
        continue;
      }
      if (z[i] >= DOZE) {
        if ((spring > 0 && q !== 0) || (idle && !word[i] && q < 0.3)) z[i] = 0; else continue;
      }
      if (q === 0 && w === 0 && (!idle || word[i])) continue;
      let f = q > 0 || (q === 0 && w > 0) ? k * Math.sin(q - tip) : q < 0 || w < 0 ? k * Math.sin(q + tip) : 0;
      if (spring > 0) {
        f -= G * spring * SPRING * (q > 0 ? 2.2 + 0.4 * q + 6 * Math.max(0, 1 - q * 2.5) : q < 0 ? 0.4 * q - 2 : 0);
        v[i] = w * (1 - Math.min(1, 6 * spring * dt));
      } else if (idle && !word[i]) {
        // Set up by a hand and left alone: it does not stay.
        if (q < -0.01) f += G * 1.7; else if (q < tip + 0.06) f += G * 0.3 + k * tip;
      }
      // The finger that pushed the first one goes along until it leans on the next.
      if (row[i] === 0 && q > tip && q < 0.8 && c0.push >= 0.5 && t < spec.loose) f += G * 0.45;
      v[i] += f * dt;
    }
    let m = 0;
    for (let i = 0; i < n; i++) {
      const p = next[i * 2], q = next[i * 2 + 1];
      if (z[i] >= DOZE && (p < 0 || z[p] >= DOZE) && (q < 0 || z[q] >= DOZE)) continue;
      busy[m++] = i;
    }
    if (m) for (let i = 0; i < n; i++) if (angle[i] !== a[i]) { angle[i] = a[i]; cos[i] = Math.cos(a[i]); sin[i] = Math.sin(a[i]); }

    /* blows: whoever would be entered within this step is pushed ahead, and the one behind pays for it */
    for (let turn = 0; turn < 5; turn++) for (let e = 0; e < m; e++) {
      const i = busy[turn & 1 ? m - 1 - e : e];
      for (let q = 0; q < 2; q++) {
        const j = next[i * 2 + q];
        if (j < 0) continue;
        const fore = a[j] >= 0, S = dist[i * 2 + q], rel = cos[i] * cos[j] + sin[i] * sin[j];
        const room = S * (fore ? cos[j] : cos[i]) - d - (sin[i] * cos[j] - cos[i] * sin[j]);
        if (room > 0.12) continue;
        const ji = fore ? -rel : -rel - S * sin[i], jj = fore ? rel - S * sin[j] : rel;
        const near = ji * v[i] + jj * v[j] + Math.max(0, room) / dt;
        if (near >= 0) continue;
        const mi = held >= 0 && hand(i) ? 0.03 : 1, mj = held >= 0 && hand(j) ? 0.03 : 1;
        const l = (-near * 1.02) / (ji * ji * mi + jj * jj * mj + 1e-6);
        v[i] += ji * l * mi;
        v[j] += jj * l * mj;
        if (z[j] >= DOZE && Math.abs(v[j]) > 0.03) z[j] = 0;
        if (z[i] >= DOZE && Math.abs(v[i]) > 0.03) z[i] = 0;
      }
    }

    /* move, and stop at the floor */
    for (let i = 0; i < n; i++) {
      if (z[i] >= DOZE) { v[i] = 0; continue; }
      const was = a[i];
      from[i] = was;
      let q = was + v[i] * dt;
      if ((was > 0 && q <= 0) || (was < 0 && q >= 0)) {
        // The foot slaps down flat and loses speed; one on a spring is pulled down and cannot rock over.
        v[i] *= pulled[i] ? -0.22 : 0.62;
        q = v[i] * dt * 0.5;
        if (Math.abs(v[i]) < (pulled[i] ? 1.2 : 0.35)) { q = 0; v[i] = 0; }
      } else if (q > HALF) { q = HALF; v[i] = v[i] > 0.6 ? -0.13 * v[i] : 0; }
      else if (q < -HALF) { q = -HALF; v[i] = v[i] < -0.6 ? -0.13 * v[i] : 0; }
      if (word[i] && was < KNOCK && q >= KNOCK && v[i] > 1.6) s.w[i] = STUN;
      a[i] = q;
    }
    /* what is still inside another one is laid onto it */
    for (let e = m - 1; e >= 0; e--) for (let q = 0; q < 2; q++) {
      const i = busy[e], j = next[i * 2 + q];
      if (j < 0) continue;
      const S = dist[i * 2 + q];
      if (a[j] >= 0) {
        if (a[i] <= 0.2) continue;
        const most = a[j] + Math.asin(Math.max(-1, Math.min(1, S * Math.cos(a[j]) - d)));
        if (a[i] > most) { if (z[i] >= DOZE && a[i] - most > 0.002) z[i] = 0; a[i] = most; if (v[i] > 0 && Math.abs(v[j]) < 0.12 && v[i] < 0.6) v[i] = 0; }
      } else {
        const least = a[i] - Math.asin(Math.max(-1, Math.min(1, S * Math.cos(a[i]) - d)));
        if (a[j] < least) a[j] = least;
      }
    }
    /* whoever has not moved for a while falls asleep */
    for (let i = 0; i < n; i++) if (z[i] < DOZE) z[i] = Math.abs(a[i] - from[i]) < 0.0004 && (a[i] === 0 ? v[i] === 0 : Math.abs(a[i]) > 0.6) ? z[i] + 1 : 0;
  }
  return { init, clone, advance, tip, nudge };
}
