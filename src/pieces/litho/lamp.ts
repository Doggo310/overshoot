import { clamp, smooth, type InputTrack } from '../../core';

/** Everything that moves, whether the score or a hand moves it. World units; the plate stands in z = 0. */
export interface LithoPose {
  x: number; y: number;
  /** How far behind the plate the filament is. */
  z: number;
  /** 0 = cold, 1 = burning at its full temperature. */
  heat: number;
  /** Slope the key light stands at, and whether it is on. */
  sun: number;
  /** How the cord hangs. */
  tilt: number;
  /** -1..1, the camera's walk around the plate. */
  orbit: number;
}

export const LITHO_DT = 1 / 240;
export interface LithoHand extends LithoPose {
  /** 0 = the score still has the lamp, 1 = a hand has it, 2 = let go. */
  mode: number;
  vx: number; vy: number; vz: number; vt: number;
  since: number;
}
export interface LithoReach {
  hw: number; hh: number;
  /** No lower than this: there is a table. */
  low: number;
  /** Distances behind the plate while searching, and where the whole plate lights up. */
  near: number; far: number;
  /** World point behind a point of the stage, at distance z. */
  aim(x: number, y: number, z: number): [number, number];
  pose(t: number, out: LithoPose): LithoPose;
  home: [number, number, number];
  /** The front light comes back at the end. */
  exit: boolean;
  sun: number;
}
export const lithoHand = (): LithoHand => ({ x: 0, y: 0, z: 1, heat: 0, sun: 0, tilt: 0, orbit: 0, mode: 0, vx: 0, vy: 0, vz: 0, vt: 0, since: 0 });

/** Seconds after letting go: the lamp is drawn back, the plate stands lit, the front light returns. */
export const LITHO_LET = { pull: 0.28, stand: 2.7, over: 4.3 };

/** One step of a lamp on a cord. The finger pulls it like a weight on a rubber band, never like a cursor. */
export function lithoHandle(s: LithoHand, t: number, input: InputTrack, r: LithoReach) {
  const dt = LITHO_DT, touch = input.at(t + dt);
  if (s.mode === 0) {
    if (!touch.down) return;
    r.pose(t, s);
    const p = r.pose(Math.max(0, t - 0.02), { ...s }), x = s.x, y = s.y, z = s.z;
    s.vx = (x - p.x) / 0.02; s.vy = (y - p.y) / 0.02; s.vz = (z - p.z) / 0.02; s.vt = 0;
    r.pose(t, s);
    s.mode = 1;
    s.since = 0;
  }
  if (touch.down && s.mode !== 1) { s.mode = 1; s.since = 0; }
  if (!touch.down && s.mode === 1) { s.mode = 2; s.since = 0; }
  s.since += dt;

  let wx: number, wy: number, wz: number, stiff: number, damp: number, heat = 1, sun = 0;
  if (s.mode === 1) {
    [wx, wy] = r.aim(touch.x, touch.y, s.z);
    wy = Math.max(r.low, wy);
    // It comes close at once, and backs off a little while it is held still: the pool of light widens.
    wz = r.near * (1 + 0.5 * smooth(1, 4, s.since));
    stiff = 420; damp = 32;
  } else {
    const back = smooth(LITHO_LET.pull, LITHO_LET.pull + 0.1, s.since);
    const leave = r.exit ? smooth(LITHO_LET.stand, LITHO_LET.stand + 0.45, s.since) : 0;
    [wx, wy, wz] = [0, 0.04 * r.hh, r.near + (r.far - r.near) * back];
    wx += (r.home[0] - wx) * leave; wy += (r.home[1] - wy) * leave; wz += (r.home[2] - wz) * leave;
    // Free for a moment: it carries the speed of the hand.
    stiff = 6 + 64 * back; damp = 1.6 + 12 * back;
    heat = r.exit ? 1 - 0.86 * smooth(LITHO_LET.stand, LITHO_LET.stand + 0.8, s.since) : 1;
    sun = r.exit ? r.sun * smooth(LITHO_LET.stand + 0.25, LITHO_LET.over - 0.1, s.since) : 0;
  }
  const ax = stiff * (wx - s.x) - damp * s.vx, ay = stiff * (wy - s.y) - damp * s.vy;
  s.vx += ax * dt; s.vy += ay * dt;
  s.vz += (170 * (wz - s.z) - 22 * s.vz) * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
  if (s.y < r.low) { s.y = r.low; s.vy = Math.abs(s.vy) * 0.2; }
  s.z = Math.max(r.near * 0.7, s.z + s.vz * dt);
  // The cord leans against what pulls the lamp, and swings out.
  s.vt += (-60 * (s.tilt - clamp(-ax * 0.004, -0.35, 0.35)) - 5 * s.vt) * dt;
  s.tilt += s.vt * dt;
  s.heat += (heat - s.heat) * (1 - Math.exp(-dt / (heat > s.heat ? 0.07 : 0.16)));
  s.sun += (sun - s.sun) * (1 - Math.exp(-dt / 0.12));
  s.orbit += (0 - s.orbit) * (1 - Math.exp(-dt / 0.9));
}

/** What a glowing wire of this temperature gives off at three wavelengths, seen by a camera balanced for `white` kelvin. */
export function lithoGlow(kelvin: number, white: number): [number, number, number] {
  const at = (um: number, k: number) => 1 / (Math.exp(14388 / (um * k)) - 1);
  const c = [0.612, 0.549, 0.465].map((um) => at(um, kelvin) / at(um, white));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [c[0] / l, c[1] / l, c[2] / l];
}
