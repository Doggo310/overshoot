import { clamp, type InputTrack, type SimSpec } from '../../core';
import type { TapeScale } from './scale';

export const TAPE_DT = 1 / 480;
/** Points along the blade, from the wire outwards, and how far apart (in blade widths). */
export const TAPE_NODES = 72;
export const TAPE_GAP = 0.2;

/** Who is moving the blade: nobody (it is on its way to a step), a hand, its own speed, the spring in the case. */
type TapeMode = 'step' | 'hand' | 'coast' | 'home';

export interface TapeState {
  /** Steps pulled out, and steps per second. */
  u: number;
  v: number;
  mode: TapeMode;
  target: number;
  /** The way to it: how fast (rad/s), how damped. */
  pace: number;
  damp: number;
  /** What the spring in the case pulls with, in steps/s². */
  pull: number;
  /** Where hand and blade were when they met. */
  handAt: number;
  bladeAt: number;
  since: number;
  strayed: number;
  down: boolean;
  /** Where the finger presses, in blade widths from the wire; below zero: nowhere. */
  press: number;
  /** The case on the table: how far it is pushed. */
  c: number;
  cv: number;
  /** The lock on the blade, 0..1. */
  lock: number;
  /** The last thing that made the wire tremble. */
  hit: number;
  force: number;
  /** Height of the blade above its place in the mouth, and its speed. */
  z: Float64Array;
  w: Float64Array;
  /** The hook rattling after a blow: slope of the short end that sticks out, and its speed. */
  r: number;
  rw: number;
}

/** What the film does at time t: where its hand holds the blade (steps), or that it has let go of everything. */
export interface TapeCue { hand: number; holds: boolean; home: boolean }

export interface TapeWorld {
  scale: TapeScale;
  /** Blade widths per step. */
  pitch: number;
  /** Steps under one whole stage, along the blade. */
  reach: number;
  /** Where the wire is, as a fraction of the stage along the blade. */
  wire: number;
  upright: boolean;
  /** Seconds a throw lasts. */
  glide: number;
  /** Stays where it is let go. */
  locks: boolean;
  /** Height of the mouth above the table. */
  mouth: number;
  /** How firmly it is kept at that height: in the film it may hang and whip, on a page it comes to rest at once. */
  firm: number;
  start: number;
  /** Blade widths per second: how fast the hook comes home at least, how fast it springs back at most, the shove the hardest blow gives the case; and how far moving the blade leans on the case. */
  home: number;
  bounce: number;
  jolt: number;
  heave: number;
  cue: ((t: number) => TapeCue) | null;
}

/** The value a state stands for: a hand and a throw carry it along, everything else has already decided. */
export const tapeValue = (s: TapeState, k: TapeScale) => k.value(s.mode === 'hand' || s.mode === 'coast' ? s.u : s.target);

export function tapeWorld(w: TapeWorld): SimSpec<TapeState> {
  const { scale: k, pitch } = w, N = TAPE_NODES, dx = TAPE_GAP, dt = TAPE_DT;
  const bend = new Float64Array(N);

  /** One step of the blade as a beam: stiff, heavy, held in the mouth, free or in somebody's hand at the other end. */
  const beam = (s: TapeState, held: boolean, t: number, drag: number) => {
    const { z, w: v } = s, long = s.u * pitch / dx, last = Math.min(N - 1, Math.floor(long));
    if (last < 2) { z.fill(0); v.fill(0); return; }
    const far = last === N - 1, rush = clamp(Math.abs(s.v) * pitch / 60);
    const Z = (i: number) => (i < 0 ? 0 : z[i]);
    for (let i = 1; i <= last; i++) {
      // Beyond a free end the blade would simply go straight on.
      const a = Z(i - 2), b = Z(i - 1), c = z[i], e1 = 2 * z[last] - z[last - 1], e2 = 3 * z[last] - 2 * z[last - 1];
      const d = i + 1 > last ? e1 : z[i + 1], e = i + 2 > last ? (i + 2 === last + 1 ? e1 : e2) : z[i + 2];
      const curve = (b - 2 * c + d) / (dx * dx), stiff = (a - 4 * b + 6 * c - 4 * d + e) / (dx ** 4);
      let f = -60 * stiff + 60 * curve - w.firm * c - (w.firm > 100 ? 40 : 1.5) - drag * v[i];
      // Air and the hook's own flutter, stronger the faster it goes.
      f += rush * rush * (held ? 120 : 900) * Math.sin(i * dx * 1.05 + t * 52) * Math.min(1, i / 9);
      if (s.press >= 0) { const g = i * dx - s.press; f -= 260 * Math.exp(-g * g * 5) * clamp((c + 0.16) / 0.1); }
      // Steel gives short ripples back as heat long before the long ones.
      const wa = i > 0 ? v[i - 1] : 0, wb = i < last ? v[i + 1] : v[i];
      bend[i] = f + (2.2 / (dx * dx)) * (wa - 2 * v[i] + wb);
    }
    if (held && last > 3) { const n = far ? N - 1 : last; bend[n] += (0.12 - z[n]) * 2600 - v[n] * 70; }
    for (let i = 1; i <= last; i++) {
      v[i] += bend[i] * dt;
      z[i] += v[i] * dt;
      const floor = 0.05 - w.mouth;
      if (z[i] < floor) { z[i] = floor; if (v[i] < 0) v[i] *= -0.25; }
    }
    z[0] = v[0] = 0;
    for (let i = last + 1; i < N; i++) { z[i] = Math.max(0.05 - w.mouth, z[last] + (z[last] - z[last - 1]) * (i - last)); v[i] = v[last]; }
  };

  /** Sets off for a step. Far ones take longer, but not in proportion; whatever the way, it goes over by a fraction of one step. */
  const leave = (s: TapeState, target: number) => {
    const way = Math.max(1, Math.abs(target - s.u) + Math.abs(s.v) / 30), over = Math.log(clamp(0.24 / way ** 0.85, 0.0006, 0.24)), end = target === k.total && way > 3;
    s.target = target;
    s.mode = target === 0 && s.u * pitch > 0.7 ? 'home' : 'step'; // all the way back is the spring's business
    s.pace = 47 / (1 + 0.2 * Math.log(way));
    s.damp = end ? 0.72 : -over / Math.hypot(Math.PI, over);
  };

  const init = (): TapeState => {
    const s: TapeState = {
      u: w.start, v: 0, mode: 'step', target: w.start, pace: 40, damp: 0.8, pull: 0, handAt: 0, bladeAt: 0, since: 0, strayed: 0, down: false, press: -1,
      c: 0, cv: 0, lock: 1, hit: -9, force: 0, z: new Float64Array(N), w: new Float64Array(N), r: 0, rw: 0,
    };
    // Let it hang before anybody looks.
    for (let i = 0; i < 1500; i++) beam(s, false, 0, 26);
    s.w.fill(0);
    return s;
  };

  const advance = (s: TapeState, t: number, input: InputTrack) => {
    const touch = input.at(t), before = Math.round(s.u), along = (w.upright ? touch.y : touch.x), owned = input.touches.length > 0 && t >= input.touches[0].t;
    const cue = !owned && w.cue ? w.cue(t) : null;

    for (const q of input.sent(t - dt, t)) {
      leave(s, k.steps(Number(q.value)));
      s.down = touch.down;
    }
    if (touch.down && !s.down) { s.mode = 'hand'; s.handAt = along; s.bladeAt = s.u; s.since = t; s.strayed = 0; }
    if (!touch.down && s.down && s.mode === 'hand') {
      const tap = s.strayed < 0.012 && t - s.since < 0.35;
      if (!w.locks) { s.mode = 'home'; s.target = 0; }
      else if (tap && along < w.wire) leave(s, clamp(Math.round(s.bladeAt + (along - w.wire) * w.reach), 0, k.total));
      else s.mode = 'coast';
    }
    s.down = touch.down;
    s.press = touch.down && s.mode === 'hand' ? (w.wire - along) * w.reach * pitch : -1;
    if (s.press < 0) s.press = -1;

    let push = 0; // what a hand asks for beyond the ends
    if (cue && cue.holds) { s.mode = 'hand'; }
    else if (cue && s.mode === 'hand') leave(s, clamp(Math.round(s.u), 0, k.total));
    if (cue?.home && s.mode !== 'home' && s.target !== 0) { s.mode = 'home'; s.target = 0; s.pull = 0; }

    const was_ = s.v, by = s.mode;
    if (s.mode === 'hand') {
      const raw = cue ? cue.hand : s.bladeAt - (along - s.handAt) * w.reach;
      s.strayed = Math.max(s.strayed, Math.abs(along - s.handAt));
      // The detent: near a step the blade holds back, between two it jumps.
      const want = raw - (cue ? 0 : 0.55 * Math.sin(raw * Math.PI * 2) / (Math.PI * 2)), was = s.u;
      s.u += (want - s.u) * (1 - Math.exp(-dt * (cue ? 400 : 130)));
      if (s.u < 0) { push = raw; s.u = 0; }
      if (s.u > k.total) { push = raw - k.total; s.u = k.total; }
      s.v += ((s.u - was) / dt - s.v) * (1 - Math.exp(-dt / 0.022));
      s.target = clamp(Math.round(s.u), 0, k.total);
    } else if (s.mode === 'coast') {
      s.v *= Math.exp(-dt * 3.4 / w.glide);
      s.v -= Math.sign(s.v) * Math.min(Math.abs(s.v), dt * 10 / w.glide);
      s.u += s.v * dt;
      if (Math.abs(s.v) * pitch < 1.7 || t - s.since > 9) leave(s, clamp(Math.round(s.u + s.v * 0.05), 0, k.total));
    } else if (s.mode === 'home') {
      // The spring pulls, the last windings rub: it comes in at a speed one can still follow.
      if (!s.pull) s.pull = Math.max(2 * s.u / 0.2 ** 2, 60 / pitch);
      const most = -(w.home + 6.5 * s.u * pitch) / pitch;
      s.v -= s.pull * dt;
      if (s.v < most) s.v = most;
      s.u += s.v * dt;
    } else {
      const a = s.target - s.u;
      s.v += (a * s.pace - 2 * s.damp * s.v) * s.pace * dt;
      s.u += s.v * dt;
      if (Math.abs(a) < 1e-4 && Math.abs(s.v) < 1e-3) { s.u = s.target; s.v = 0; }
    }
    if (s.mode !== 'home') s.pull = 0;

    /* The hook against the mouth, or the rivet at the other end of the blade. */
    const jar = (side: number) => {
      const speed = Math.abs(s.v) * pitch;
      if (speed > 0.8) {
        s.cv += side * Math.min(1, 0.05 + speed / 32) * w.jolt;
        if (side > 0) s.rw += Math.min(44, speed * 1.4);
        s.hit = t; s.force = clamp(speed / 14, 0.25, 1);
        for (let i = 1; i < N; i++) s.w[i] += Math.min(3, speed * 0.1) * Math.sin(i * 0.5);
      }
      s.v = -Math.sign(s.v) * Math.min(speed * 0.22, w.bounce) / pitch;
      if (s.mode === 'home') { s.pull = 46 / pitch; if (speed < 1.2) { s.mode = 'step'; s.u = s.v = 0; } }
      else if (s.mode === 'coast') { s.mode = 'step'; s.target = side > 0 ? 0 : k.total; s.pace = 40; s.damp = 0.7; }
    };
    if (s.mode !== 'hand') {
      if (s.u < 0) { s.u = 0; jar(1); }
      if (s.u > k.total) { s.u = k.total; jar(-1); }
    }
    s.rw += (-s.r * 19000 - s.rw * 26) * dt;
    s.r += s.rw * dt;
    // Pulled past its end the blade takes the case along, which does not slide easily.
    const over = push * pitch, lean = -Math.sign(over) * 0.16 * (1 - Math.exp(-Math.abs(over) * 1.1));
    // What moves the blade leans on the case: every step has a weight, a long way a heavier one.
    const heave = by === 'step' || by === 'home' ? -Math.tanh((s.v - was_) / dt * pitch / 260) * w.heave : 0;
    s.cv += ((lean + heave - s.c) * 2600 - s.cv * 46) * dt;
    s.c += s.cv * dt;
    if (Math.abs(s.c) < 1e-5 && Math.abs(s.cv) < 1e-4 && !push && Math.abs(heave) < 1e-5) s.c = s.cv = 0;

    const now = Math.round(s.u), speed = Math.abs(s.v);
    if (now !== before && speed * pitch < 9) { s.hit = t; s.force = 0.34; }
    const shut = s.mode === 'step' && Math.abs(s.u - s.target) < 0.3 && speed < 30 ? 1 : 0, was = s.lock;
    s.lock += (shut - s.lock) * (1 - Math.exp(-dt * (shut ? 55 : 30)));
    if (shut && was < 0.5 && s.lock >= 0.5) { s.hit = t; s.force = Math.max(0.7, s.force * 0.5); for (let i = 1; i < 14; i++) s.w[i] -= 0.9 * Math.sin((i / 14) * Math.PI); }
    beam(s, !!cue && cue.holds, t, s.mode === 'home' ? 5 : 15);
  };

  return { dt, every: 48, init, advance, clone: (s) => ({ ...s, z: s.z.slice(), w: s.w.slice() }) };
}
