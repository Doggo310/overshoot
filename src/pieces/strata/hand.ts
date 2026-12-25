import { clamp, type InputTrack, type SimSpec } from '../../core';

/** What a hand has done: carried the lamp, and pushed the paper down. */
export interface StrataHand {
  /** Lamp, as the way a shadow falls per unit of height, and its speed. */
  x: number; y: number; vx: number; vy: number;
  owned: boolean;
  /** 0 the score has the lamp, 1 the hand has it. */
  grip: number;
  push: number; vp: number;
  /** The finger, in the world. */
  px: number; py: number;
  /** Where the pointer was first seen: one that only happens to lie there has not reached for the lamp. */
  seen: { x: number; y: number } | null;
}
export const STRATA_DT = 1 / 240;

interface StrataRoom {
  half: () => readonly [number, number];
  /** The score's own lamp. */
  lamp: (t: number) => readonly [number, number];
  slope: () => number;
  stiff: () => number;
}

export function strataHand(room: StrataRoom): SimSpec<StrataHand> {
  const dt = STRATA_DT;
  return {
    dt, every: 60,
    init: () => ({ x: 0, y: 0, vx: 0, vy: 0, owned: false, grip: 0, push: 0, vp: 0, px: 0, py: 0, seen: null }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const own = room.lamp(t), touch = input.at(t), [hx, hy] = room.half();
      const on = touch.over || touch.down;
      if (!s.owned) {
        [s.x, s.y] = own;
        if (!on) return;
        s.seen ??= { x: touch.x, y: touch.y };
        if (!touch.down && Math.hypot(touch.x - s.seen.x, touch.y - s.seen.y) < 0.015) return;
        s.owned = true;
      }
      const fx = (clamp(touch.x, -0.1, 1.1) * 2 - 1) * hx, fy = (1 - clamp(touch.y, -0.1, 1.1) * 2) * hy;
      // The lamp stands over the hand: overhead in the middle, low and far out at the edges.
      const k = (room.slope() * 1.45) / Math.max(0.7, Math.min(hx, hy) * 0.9);
      s.grip += ((on ? 1 : 0) - s.grip) * dt * (on ? 14 : 1.6);
      const tx = own[0] + (fx * k - own[0]) * s.grip, ty = own[1] + (fy * k - own[1]) * s.grip;
      const w = on ? 11 : 5, z = 0.62; // it is heavy: it lags, and swings a little past
      s.vx += ((tx - s.x) * w * w - 2 * z * w * s.vx) * dt;
      s.vy += ((ty - s.y) * w * w - 2 * z * w * s.vy) * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const q = 15 + 18 * room.stiff(), y = touch.down ? 0.7 : 0.26;
      s.vp += (((touch.down ? 1 : 0) - s.push) * q * q - 2 * y * q * s.vp) * dt;
      s.push += s.vp * dt;
      if (touch.down) { const c = Math.abs(s.push) < 0.05 ? 1 : 22 * dt; s.px += (fx - s.px) * c; s.py += (fy - s.py) * c; }
    },
  };
}
