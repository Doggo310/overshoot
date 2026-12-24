import { clamp, smooth, type InputTrack, type SimSpec } from '../../core';

/** Where a sheet lies and how it is turned. */
export interface PolarPose { x: number; y: number; a: number }
export interface PolarSheet extends PolarPose {
  vx: number; vy: number; va: number;
  /** A visitor has touched it: the score no longer moves it. */
  owned: boolean;
}
export interface PolarHands {
  sheets: PolarSheet[]; // 0 = the lower one, with the letters on it; 1 = the upper one
  down: boolean;
  held: number;
  /** How much of the grip turns the sheet; the rest slides it. */
  grip: number;
  px: number; py: number;
  /** Where the hand wants the sheet. */
  tx: number; ty: number; ta: number;
  /** How far the camera has opened up for the dark. */
  iris: number;
}
export const POLAR_DT = 1 / 240;
const POLAR_PULL = 105; // how fast a sheet follows the finger, 1/s
const POLAR_FLOAT = 2.6;

interface PolarRoom {
  radius: () => number;
  half: () => readonly [number, number];
  /** The score's own pose of a sheet. */
  script: (i: number, t: number) => PolarPose;
  iris: (t: number) => number;
  /** 0 light, 1 heavy: how long a pushed sheet keeps going. */
  weight: () => number;
}

/** Which sheet lies on top at this point: 1, 0, or -1 for the bare table. */
export const polarPick = (x: number, y: number, sheets: readonly PolarPose[], radius: number) =>
  Math.hypot(x - sheets[1].x, y - sheets[1].y) < radius * 1.03 ? 1 : Math.hypot(x - sheets[0].x, y - sheets[0].y) < radius * 1.03 ? 0 : -1;

/** Rigid sheets on a table. Near its middle a sheet is pushed about, near its rim it is turned. */
export function polarHands(room: PolarRoom): SimSpec<PolarHands> {
  const dt = POLAR_DT;
  const still = (): PolarSheet => ({ x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, owned: false });
  const near = (a: number, step: number) => a - Math.round(a / step) * step;
  return {
    dt, every: 60,
    init: () => ({ sheets: [still(), still()], down: false, held: -1, grip: 0, px: 0, py: 0, tx: 0, ty: 0, ta: 0, iris: 1 }),
    clone: (s) => ({ ...s, sheets: s.sheets.map((q) => ({ ...q })) }),
    advance(s, t, input: InputTrack) {
      const R = room.radius(), [hx, hy] = room.half();
      s.sheets.forEach((q, i) => { if (!q.owned) Object.assign(q, room.script(i, t)); });
      const touch = input.at(t);
      const x = (touch.x * 2 - 1) * hx, y = (1 - touch.y * 2) * hy;
      if (touch.down && !s.down) {
        s.held = polarPick(x, y, s.sheets, R);
        const q = s.sheets[s.held];
        if (q) {
          if (!q.owned) {
            const p = room.script(s.held, Math.max(0, t - dt));
            q.vx = (q.x - p.x) / dt; q.vy = (q.y - p.y) / dt; q.va = (q.a - p.a) / dt;
            if (!s.sheets.some((k) => k.owned)) s.iris = room.iris(t);
            q.owned = true;
          }
          s.grip = smooth(0.3, 0.55, Math.hypot(x - q.x, y - q.y) / R);
          s.tx = q.x; s.ty = q.y; s.ta = q.a;
          s.px = x; s.py = y;
        }
      }
      s.down = touch.down;
      if (!touch.down) s.held = -1;
      s.sheets.forEach((q, i) => {
        if (!q.owned) return;
        if (i === s.held) {
          const dx = x - s.px, dy = y - s.py, lx = x - q.x, ly = y - q.y;
          s.ta += (s.grip * (lx * dy - ly * dx)) / Math.max(0.05 * R * R, lx * lx + ly * ly);
          s.tx += dx * (1 - s.grip); s.ty += dy * (1 - s.grip);
          s.px = x; s.py = y;
          const k = POLAR_PULL * POLAR_PULL, c = 2 * POLAR_PULL;
          // Implicit in the speed, so that a stiff grip never rings.
          q.vx = (q.vx + (s.tx - q.x) * k * dt) / (1 + c * dt);
          q.vy = (q.vy + (s.ty - q.y) * k * dt) / (1 + c * dt);
          q.va = (q.va + (s.ta - q.a) * k * dt) / (1 + c * dt);
        } else {
          // Friction of film on film, then the last bit by itself: back over the letters, on to the next clear reading.
          const rub = POLAR_FLOAT * (1.5 - room.weight());
          const home = room.script(i, 1e9);
          const slow = 1 / (1 + (Math.hypot(q.vx, q.vy) / 0.7) ** 2), lazy = 1 / (1 + (q.va / 0.9) ** 2);
          const off = i ? near(q.a - s.sheets[0].a, Math.PI / 2) : near(q.a, Math.PI * 2);
          q.vx += ((home.x - q.x) * 20 * slow - q.vx * (rub + 5 * slow)) * dt;
          q.vy += ((home.y - q.y) * 20 * slow - q.vy * (rub + 5 * slow)) * dt;
          q.va += (-off * 42 * lazy - q.va * (rub + 8 * lazy)) * dt;
          const stop = 0.25 * dt;
          q.va -= clamp(q.va, -stop, stop);
        }
        q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.va * dt;
      });
      // Someone minds the exposure: when it goes dark, the lens opens.
      const [A, B] = s.sheets;
      const cross = Math.sin(B.a - A.a) ** 2, over = 1 - smooth(0.7, 1.7, Math.hypot(B.x - A.x, B.y - A.y) / R);
      s.iris += (smooth(0.8, 1, cross) * over - s.iris) * dt * 7;
    },
  };
}
