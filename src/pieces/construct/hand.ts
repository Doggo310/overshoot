import { type InputTrack, type SimSpec } from '../../core';

/** How far each cut has been carried from its place: the cut itself, and the ground that follows it. */
export interface ConstructHand {
  x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
  tx: Float64Array; ty: Float64Array;
  held: number;
  /** Where on it the finger is. */
  gx: number; gy: number;
}

interface ConstructRoom {
  count: number;
  /** A point of the stage (fractions) in units of the mark, at this moment. */
  spot: (x: number, y: number, t: number) => [number, number];
  /** Which cut a finger here takes hold of. */
  pick: (x: number, y: number, t: number, s: ConstructHand) => number;
  weight: () => number;
  /** Seconds the ground trails behind. */
  trail: () => number;
}

export function constructHands(room: ConstructRoom): SimSpec<ConstructHand> {
  const dt = 1 / 240, many = () => new Float64Array(room.count);
  return {
    dt,
    init: () => ({ x: many(), y: many(), vx: many(), vy: many(), tx: many(), ty: many(), held: -1, gx: 0, gy: 0 }),
    clone: (s) => ({ ...s, x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), tx: s.tx.slice(), ty: s.ty.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      let px = 0, py = 0;
      if (q.down) {
        [px, py] = room.spot(q.x, q.y, t);
        if (s.held < 0) {
          s.held = room.pick(px, py, t, s);
          if (s.held >= 0) { s.gx = px - s.x[s.held]; s.gy = py - s.y[s.held]; }
        }
      } else s.held = -1;
      const w = 15 - 6.5 * room.weight(), drag = 2 * w * (0.6 - 0.32 * room.weight()), lag = 1 - Math.exp(-dt / Math.max(0.004, room.trail() * 0.55));
      for (let i = 0; i < room.count; i++) {
        if (i === s.held) {
          // Tight on the finger, and it keeps the finger's speed for the moment it is let go.
          s.vx[i] += ((px - s.gx - s.x[i]) * 32400 - s.vx[i] * 330) * dt / (1 + 330 * dt);
          s.vy[i] += ((py - s.gy - s.y[i]) * 32400 - s.vy[i] * 330) * dt / (1 + 330 * dt);
        } else {
          if (!s.x[i] && !s.y[i] && !s.vx[i] && !s.vy[i] && !s.tx[i] && !s.ty[i]) continue;
          s.vx[i] += (-s.x[i] * w * w - s.vx[i] * drag) * dt;
          s.vy[i] += (-s.y[i] * w * w - s.vy[i] * drag) * dt;
        }
        s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
        if (i === s.held) { s.tx[i] = s.x[i]; s.ty[i] = s.y[i]; }
        else { s.tx[i] += (s.x[i] - s.tx[i]) * lag; s.ty[i] += (s.y[i] - s.ty[i]) * lag; }
        if (Math.abs(s.x[i]) + Math.abs(s.y[i]) + Math.abs(s.tx[i]) + Math.abs(s.ty[i]) < 3e-5 && Math.abs(s.vx[i]) + Math.abs(s.vy[i]) < 3e-4) s.x[i] = s.y[i] = s.vx[i] = s.vy[i] = s.tx[i] = s.ty[i] = 0;
      }
    },
  };
}
