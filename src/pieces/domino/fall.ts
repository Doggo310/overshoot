import type { InputTrack } from '../../core';
import type { DominoField } from './field';

/**
 * Every slab is a rigid body on a hinge: it rocks on its foot, tips over its front edge once its weight is past it, and
 * whoever stands in the way takes the blow. Nothing says how fast the front runs; that is what comes out.
 */
export const DOMINO_DT = 1 / 240;

export interface DominoState {
  /** Lean from upright, forwards positive, and how fast it changes, per second of the slabs' own time. */
  a: Float32Array;
  v: Float32Array;
  /** Steps it has been lying still; past 24 it sleeps until somebody touches it. */
  z: Uint8Array;
  /** Steps for which one that a hand stood up still stands firm once the hand has gone. */
  w: Uint8Array;
  /** What a hand does: 0 = none, 1 = pushes over, -1 = stands them up; where it is, when it came and when it was last seen. */
  hand: number;
  came: number;
  hx: number;
  hy: number;
  last: number;
}

export interface DominoCue {
  /** How far the first slab has been pushed, 0..1; the moment it crosses 0.5 is the push. */
  push: number;
  /** The same for the first slab of every stroke of letter i. */
  write: (i: number) => number;
  /** How far setting them all up again has come, 0..1. */
  lift: number;
  /** How fast time runs for the slabs, 1 = full speed. */
  pace: number;
}
export interface DominoSpec {
  field: DominoField;
  /** Thickness of a slab; its height is 1. */
  thick: number;
  /** Heights per second squared at full speed. */
  gravity: number;
  /** The same in letters, for a slab of the same size. */
  brisk: number;
  /** Seconds the first slab takes to make up its mind, in slab time. */
  teeter: number;
  cue: (t: number) => DominoCue;
  /** From when on a slab that a hand has set up falls again. */
  loose: number;
  /** Where on the floor a point of the stage is. */
  pick: (x: number, y: number, t: number) => [number, number];
}

const HALF = Math.PI / 2, DOZE = 24;

export function dominoFall(spec: DominoSpec) {
  const { field, thick: d, cue } = spec, { count: n, next, dist, word, rank, start, glyph, size, x, y } = field;
  const arm = 0.5 * Math.hypot(1, d), tip = Math.atan(d);
  const pull = Float32Array.from(size, (h, i) => (word[i] ? spec.brisk : spec.gravity) / h);
  const swing = (G: number) => (3 * G) / (4 * arm);
  /** The push that just gets a slab over its own edge: it hangs there for a while before it goes. */
  const nudge = (G: number, wait: number) => {
    const k = swing(G), dt = DOMINO_DT / 2;
    let lo = Math.sqrt(2 * k * (1 - Math.cos(tip))) * 0.9, hi = lo * 3;
    for (let turn = 0; turn < 30; turn++) {
      const mid = (lo + hi) / 2;
      let q = 0, w = mid, t = 0;
      while (t < 3 && q >= 0 && q < tip * 1.8) { w += k * Math.sin(q - tip) * dt; q += w * dt; t += dt; }
      if (q < 0 || t > wait) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const first = nudge(spec.gravity, spec.teeter), small = word.indexOf(1), begin = small < 0 ? 0 : nudge(pull[small], 0.07);
  const prev = new Int32Array(n).fill(-1);
  for (let e = 0; e < n * 2; e++) if (next[e] >= 0) prev[next[e]] = e >> 1;
  const cos = new Float32Array(n).fill(1), sin = new Float32Array(n), from = new Float32Array(n), angle = new Float32Array(n), busy = new Int32Array(n);

  const init = (): DominoState => ({ a: new Float32Array(n), v: new Float32Array(n), z: new Uint8Array(n).fill(DOZE), w: new Uint8Array(n), hand: 0, came: 0, hx: 0, hy: 0, last: -9 });
  const clone = (s: DominoState): DominoState => ({ ...s, a: s.a.slice(), v: s.v.slice(), z: s.z.slice(), w: s.w.slice() });

  function step(s: DominoState, dt: number, lift: number, idle: boolean, reach: number, firm: number) {
    const { a, v, z } = s, G0 = spec.gravity;
    /* weight, springs, the hand */
    for (let i = 0; i < n; i++) {
      const q = a[i], w = v[i], up = lift > 0 ? Math.min(1, Math.max(0, (lift * 1.12 - rank[i]) * 12)) : 0;
      let near = 0;
      if (s.hand) { const dx = x[i] - s.hx, dy = y[i] - s.hy, e = dx * dx + dy * dy; if (e < reach * reach) near = 1 - e / (reach * reach); }
      if (near > 0 && s.hand < 0) s.w[i] = firm;
      if (s.w[i] && up === 0) {
        // Stood up from below, as if by a palm under the floor.
        z[i] = 0;
        v[i] = w + Math.max(-260 * dt, Math.min(260 * dt, -q * 18 - w));
        continue;
      }
      if (near > 0 && s.hand > 0 && q < 0.5) { z[i] = 0; v[i] = Math.max(w, 5 * near); }
      if (z[i] >= DOZE) { if ((up > 0 && q !== 0) || (idle && q > -0.3 && q < 0.3)) z[i] = 0; else continue; }
      if (q === 0 && w === 0 && !idle) continue;
      const G = up > 0 ? G0 : pull[i], k = swing(G);
      let f = q > 0 || (q === 0 && w > 0) ? k * Math.sin(q - tip) : q < 0 || w < 0 ? k * Math.sin(q + tip) : 0;
      if (up > 0) {
        f -= G * up * 1.15 * (q > 0 ? 2.2 + 0.4 * q + 6 * Math.max(0, 1 - q * 2.5) : q < 0 ? 0.4 * q - 2 : 0);
        v[i] = w * (1 - Math.min(1, 6 * up * dt));
      } else if (idle && q < tip + 0.06) {
        // Set up by a hand and left alone: whoever has nobody standing behind goes first, the rest is pushed.
        const p = prev[i];
        if (q < -0.01) f += G * 1.7; else if (p < 0 || a[p] > 0.9 || a[p] < -0.5) f += G * 0.3 + k * tip;
      }
      // The finger goes along until the first one leans on the next.
      if (start[i] && q > tip && q < 0.8 && !up) f += G * 0.45;
      v[i] += f * dt;
    }
    let m = 0;
    for (let i = 0; i < n; i++) {
      const p = next[i * 2], q = next[i * 2 + 1];
      // Whoever leaned on one that has moved away wakes up.
      if (z[i] >= DOZE && a[i] > 0.5 && a[i] < HALF - 0.05) for (let e = i * 2; e < i * 2 + 2; e++) {
        const j = next[e];
        if (j >= 0 && z[j] < DOZE && dist[e] * Math.cos(a[j]) - d - Math.sin(a[i] - a[j]) > 0.03) z[i] = 0;
      }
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
        const l = (-near * 1.02) / (ji * ji + jj * jj + 1e-6);
        v[i] += ji * l;
        v[j] += jj * l;
        // One that lies is not woken by the mere weight of another.
        const calm = 0.03 + 2.4 * pull[i] * dt;
        if (z[j] >= DOZE && Math.abs(v[j]) > (a[j] > 0.9 ? calm : 0.03)) z[j] = 0;
        if (z[i] >= DOZE && Math.abs(v[i]) > (a[i] > 0.9 ? calm : 0.03)) z[i] = 0;
      }
    }

    /* move, and stop at the floor */
    for (let i = 0; i < n; i++) {
      if (z[i] >= DOZE) { v[i] = 0; continue; }
      const was = a[i], sprung = lift > 0;
      from[i] = was;
      let q = was + v[i] * dt;
      if ((was > 0 && q <= 0) || (was < 0 && q >= 0)) {
        // The foot slaps down flat and loses speed; one on a spring is pulled down and cannot rock over.
        v[i] *= sprung ? -0.22 : 0.62;
        q = v[i] * dt * 0.5;
        if (Math.abs(v[i]) < (sprung ? 1.2 : 0.35)) { q = 0; v[i] = 0; }
      } else if (q > HALF || q < -HALF) {
        // Weight alone adds this much in a step: slower than that is not a bounce.
        q = q > 0 ? HALF : -HALF;
        v[i] = Math.abs(v[i]) > 0.6 + 4.5 * pull[i] * dt ? -0.13 * v[i] : 0;
      }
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

  function advance(s: DominoState, t: number, input: InputTrack) {
    const c0 = cue(t), c1 = cue(t + DOMINO_DT), { v, z } = s;
    if (c0.push < 0.5 && c1.push >= 0.5) for (let i = 0; i < n; i++) if (start[i] === 1) { v[i] += first; z[i] = 0; }
    for (let i = 0; i < n; i++) if (start[i] === 2 && c0.write(glyph[i]) < 0.5 && c1.write(glyph[i]) >= 0.5) { v[i] += begin; z[i] = 0; }
    const touch = input.at(t);
    if (touch.down) {
      [s.hx, s.hy] = spec.pick(touch.x, touch.y, t);
      if (!s.hand) {
        // Whatever it touches first tells what it is there for.
        let best = 1e9, up = true;
        for (let i = 0; i < n; i++) { const e = (x[i] - s.hx) ** 2 + (y[i] - s.hy) ** 2; if (e < best) { best = e; up = Math.abs(s.a[i]) < 0.5; } }
        s.hand = up ? 1 : -1;
        s.came = t;
      }
      s.last = t;
    } else {
      s.hand = 0;
      for (let i = 0; i < n; i++) if (s.w[i]) s.w[i]--;
    }
    const idle = t > spec.loose && !touch.down && t - s.last > 0.35 && c0.lift === 0, fine = Math.max(1, Math.ceil(c0.pace * 2 - 0.01));
    for (let q = 0; q < fine; q++) step(s, (DOMINO_DT * c0.pace) / fine, c0.lift, idle, s.hand > 0 ? 0.6 : 1.9, Math.min(250, 70 + (t - s.came) * 110));
  }
  return { init, clone, advance };
}
