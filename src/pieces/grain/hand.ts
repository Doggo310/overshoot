import { clamp, type SimSpec, type Touch } from '../../core';

export const GRAIN_DT = 1 / 120;
export const GRAIN_STROKES = 4800;

/** Where the hand has the lamp, and the pad. Lamp in plate units from the point straight above the camera's gaze. */
export interface GrainHand {
  taken: boolean;
  x: number; y: number; vx: number; vy: number;
  /** The pad: place on the plate, speed, height above it (1 = away), strokes laid so far. */
  px: number; py: number; pvx: number; pvy: number; up: number; down: boolean;
  strokes: number; lane: number;
}

export interface GrainRig {
  /** The lamp as the score has it. */
  script(t: number): readonly [number, number];
  /** Pointer to lamp, and pointer to a place on the plate. */
  lamp(x: number, y: number): readonly [number, number];
  place(x: number, y: number, t: number): readonly [number, number];
  brush(): boolean;
}

/** Every stroke ever laid, as segments: from x, y to x, y, lane. Refilled with the same numbers when time is replayed. */
export const grainLedger = () => new Float32Array(GRAIN_STROKES * 5);

export function grainHands(rig: GrainRig, ledger: Float32Array): SimSpec<GrainHand> {
  /** The pad follows the hand closely; let go, it runs on for a moment and lifts. */
  const sweep = (s: GrainHand, t: number, f: Touch) => {
    const dt = GRAIN_DT;
    const [hx, hy] = rig.place(f.x, f.y, t);
    if (f.down && !s.down) {
      s.px = hx; s.py = hy; s.pvx = s.pvy = 0;
      s.lane = ((s.lane * 7 + 3) % 11) + 1;
    }
    s.down = f.down;
    const fromX = s.px, fromY = s.py;
    if (f.down) {
      s.pvx += ((hx - s.px) * 900 - s.pvx * 54) * dt;
      s.pvy += ((hy - s.py) * 900 - s.pvy * 54) * dt;
    } else {
      const drag = Math.exp(-3.2 * dt);
      s.pvx *= drag;
      s.pvy *= drag;
    }
    s.px += s.pvx * dt;
    s.py += s.pvy * dt;
    const speed = Math.hypot(s.pvx, s.pvy);
    s.up = clamp(s.up + (f.down ? -14 : speed > 0.5 ? 1.4 : 5) * dt);
    const step = Math.hypot(s.px - fromX, s.py - fromY);
    if (s.up < 0.12 && step > 1e-5 && s.strokes < GRAIN_STROKES) ledger.set([fromX, fromY, s.px, s.py, s.lane * 0.137], s.strokes++ * 5);
  };
  return {
    dt: GRAIN_DT,
    every: 60,
    init: () => ({ taken: false, x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, pvx: 0, pvy: 0, up: 1, down: false, strokes: 0, lane: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const f = input.at(t);
      const dt = GRAIN_DT;
      if (!s.taken) {
        if (!f.down) return;
        s.taken = true;
        [s.x, s.y] = rig.script(t);
        const [a, b] = rig.script(t - dt);
        s.vx = (s.x - a) / dt;
        s.vy = (s.y - b) / dt;
      }
      if (rig.brush()) {
        [s.x, s.y] = rig.script(t + dt);
        s.vx = s.vy = 0;
        return sweep(s, t, f);
      }
      const held = f.down;
      const [gx, gy] = held ? rig.lamp(f.x, f.y) : rig.script(t);
      // A lamp on a long boom: it follows a hand closely, and drifts home slowly, a little past and back.
      const k = held ? 420 : 9, c = held ? 34 : 2.9;
      s.vx += ((gx - s.x) * k - s.vx * c) * dt;
      s.vy += ((gy - s.y) * k - s.vy * c) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    },
  };
}
