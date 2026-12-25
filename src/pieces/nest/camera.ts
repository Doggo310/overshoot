import { clamp, smooth, type InputTrack, type SimSpec } from '../../core';
import type { NestOpening } from './hole';

/** A turn, a scale and a shift: screen = a · x + b, both complex. Relative to one poster, so no number ever gets large. */
export interface NestView { ar: number; ai: number; bx: number; by: number }

/** Where the camera is, counted in posters: 1.5 is halfway from poster 1 to poster 2. */
export interface NestState {
  depth: number;
  /** The same count for the turn of the picture and for the doors. */
  turn: number;
  door: number;
  /** And for the letters that give way until they reach the margins. */
  fit: number;
  /** Radians on top. */
  roll: number;
  /** Shift on the screen, px. */
  ox: number;
  oy: number;
}

export const nestAt = <T>(list: readonly T[], k: number): T => list[((k % list.length) + list.length) % list.length];

/** The view of poster `k` when the camera is at `s`. */
export function nestView(steps: readonly NestOpening[], k: number, s: NestState): NestView {
  const o = nestAt(steps, k), f = s.depth - k;
  // Between two posters the scale grows by the same factor in every instant, and so does the way to the middle.
  const zoom = o.scale ** -f, q = (1 - o.scale ** (1 - f)) / (1 - o.scale);
  let turned = 0;
  for (let j = k; j < s.turn; j++) turned += nestAt(steps, j).turn * Math.min(1, s.turn - j);
  for (let j = k - 1; j > s.turn - 1; j--) turned -= nestAt(steps, j).turn * Math.min(1, j + 1 - s.turn);
  const a = s.roll - turned, c = Math.cos(a), n = Math.sin(a);
  const x = o.x * (q - zoom), y = o.y * (q - zoom);
  return { ar: zoom * c, ai: zoom * n, bx: c * x - n * y + s.ox, by: n * x + c * y + s.oy };
}

/** The view of the poster that lies in this one. */
export function nestInto(v: NestView, o: NestOpening): NestView {
  const c = Math.cos(o.turn) * o.scale, n = Math.sin(o.turn) * o.scale;
  return { ar: v.ar * c - v.ai * n, ai: v.ar * n + v.ai * c, bx: v.ar * o.x - v.ai * o.y + v.bx, by: v.ar * o.y + v.ai * o.x + v.by };
}
/** The view of the poster this one lies in. */
export function nestOutOf(v: NestView, o: NestOpening): NestView {
  const c = Math.cos(o.turn) / o.scale, n = -Math.sin(o.turn) / o.scale;
  const ar = v.ar * c - v.ai * n, ai = v.ar * n + v.ai * c;
  return { ar, ai, bx: v.bx - (ar * o.x - ai * o.y), by: v.by - (ar * o.y + ai * o.x) };
}

/**
 * The steady motion that leads from one view to the other: a zoom, a turn and a push at once, along one spiral.
 * Two parts of it one after the other are again a part of it, which is what lets a handful of copies of a handful
 * of copies stand for every instant the shutter is open.
 */
export function nestFlow(from: NestView, to: NestView): (p: number) => NestView {
  const d = from.ar * from.ar + from.ai * from.ai;
  const ar = (to.ar * from.ar + to.ai * from.ai) / d, ai = (to.ai * from.ar - to.ar * from.ai) / d;
  const bx = to.bx - (ar * from.bx - ai * from.by), by = to.by - (ar * from.by + ai * from.bx);
  const grow = Math.log(Math.hypot(ar, ai)), spin = Math.atan2(ai, ar);
  const er = ar - 1, ei = ai, e = er * er + ei * ei;
  return (p) => {
    const s = Math.exp(grow * p), r = s * Math.cos(spin * p), i = s * Math.sin(spin * p);
    const kr = e < 1e-12 ? p : ((r - 1) * er + i * ei) / e, ki = e < 1e-12 ? 0 : (i * er - (r - 1) * ei) / e;
    return { ar: r, ai: i, bx: kr * bx - ki * by, by: kr * by + ki * bx };
  };
}

/* ---- a hand on the zoom ---- */

export interface NestHand extends NestState {
  v: number;
  /** Speed of the shift, px/s. */
  vx: number;
  vy: number;
  /** How far turn, door and letters still are from where this depth would have them. */
  lagTurn: number;
  lagDoor: number;
  lagFit: number;
  owned: boolean;
  down: boolean;
  fx: number;
  fy: number;
}
export const NEST_DT = 1 / 240;
const nestTurnAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.12, 0.9, d - k); };
const nestDoorAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.02, 0.4, d - k); };

const nestFitAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.55, 0.97, d - k); };

export function nestHands(room: {
  size: () => readonly [number, number];
  steps: () => readonly NestOpening[];
  script: (t: number) => NestState;
}): SimSpec<NestHand> {
  const dt = NEST_DT;
  return {
    dt, every: 60,
    init: () => ({ depth: 0, turn: 0, door: 0, fit: 0, roll: 0, ox: 0, oy: 0, v: 0, vx: 0, vy: 0, lagTurn: 0, lagDoor: 0, lagFit: 0, owned: false, down: false, fx: 0, fy: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), [W, H] = room.size(), steps = room.steps();
      const x = (touch.x - 0.5) * W, y = (touch.y - 0.5) * H;
      if (touch.down && !s.down) {
        if (!s.owned) {
          const now = room.script(t);
          Object.assign(s, now);
          s.lagTurn = now.turn - nestTurnAt(now.depth);
          s.lagDoor = now.door - nestDoorAt(now.depth);
          s.lagFit = now.fit - nestFitAt(now.depth);
          s.owned = true;
        }
        s.fx = x; s.fy = y;
      }
      // The last move is already some milliseconds old when the finger lifts, and the mean has sunk since.
      if (s.down && !touch.down) s.v *= 1.4;
      s.down = touch.down;
      if (!s.owned) return;
      const d0 = s.depth, x0 = s.ox, y0 = s.oy;
      const lie = (d: number) => { s.depth = d; s.turn = nestTurnAt(d) + s.lagTurn; s.door = nestDoorAt(d) + s.lagDoor; s.fit = nestFitAt(d) + s.lagFit; };
      const calm = Math.exp(-dt * 7);
      s.lagTurn *= calm; s.lagDoor *= calm; s.lagFit *= calm; s.roll *= calm;
      if (s.down) {
        const k = Math.floor(s.depth);
        const a = nestView(steps, k, s), m = a.ar * a.ar + a.ai * a.ai;
        // What lies under the finger…
        const px = s.fx - a.bx, py = s.fy - a.by, wx = (px * a.ar + py * a.ai) / m, wy = (py * a.ar - px * a.ai) / m;
        // …the wheel turns with it, heavier where a poster stands whole…
        const push = (y - s.fy + 0.7 * (x - s.fx)) / (0.44 * Math.min(H, W * 1.2));
        lie(s.depth + push * (1 - 0.5 * Math.cos(2 * Math.PI * s.depth)));
        // …and it is still under the finger afterwards.
        const b = nestView(steps, k, s);
        s.ox += x - (b.ar * wx - b.ai * wy + b.bx);
        s.oy += y - (b.ar * wy + b.ai * wx + b.by);
        s.fx = x; s.fy = y;
        // Far from any poster there is nothing to see: the further out, the more the paper slips, most where one stands whole.
        const far = Math.hypot(s.ox, s.oy) / ((0.1 + 0.22 * Math.sin(Math.PI * s.depth) ** 2) * Math.min(W, H));
        const slip = Math.exp(-dt * 30 * Math.max(0, far - 1));
        s.ox *= slip; s.oy *= slip;
        const soft = 1 - Math.exp(-dt / 0.05);
        s.v += ((s.depth - d0) / dt - s.v) * soft;
        s.vx += ((s.ox - x0) / dt - s.vx) * soft;
        s.vy += ((s.oy - y0) / dt - s.vy) * soft;
      } else {
        // A wheel with one soft notch per poster: fast, it runs over them; slow, it falls into one.
        const drag = 1 + 9 / (1 + s.v ** 2);
        // On the ridge between two notches it does not dither: whichever way it leans, it goes.
        const ridge = Math.max(0, -Math.cos(2 * Math.PI * s.depth)) * Math.tanh(s.v * 12) * 9;
        s.v = clamp(s.v + (ridge - Math.sin(2 * Math.PI * s.depth) * 6.8 - s.v * drag) * dt, -9, 9);
        lie(s.depth + s.v * dt);
        s.vx += (-s.ox * 70 - s.vx * 15) * dt; s.vy += (-s.oy * 70 - s.vy * 15) * dt;
        s.ox += s.vx * dt; s.oy += s.vy * dt;
      }
    },
  };
}
