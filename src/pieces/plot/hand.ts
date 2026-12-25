import { clamp, type SimSpec } from '../../core';
import type { PlotRig } from './rig';

/** A hand on the machine. Until it is touched for the first time, the score turns the discs. */
export interface PlotHand {
  touched: boolean;
  /** Turns drawn, and their speed. */
  k: number;
  v: number;
  /** What is held: a disc, or in the close shot the pen itself (2). */
  held: number;
  /** Where the finger was, on the sheet. */
  x: number;
  y: number;
  /** Which way round its loop the pen is seen, see plotFollow. */
  gait: PlotGait;
  /** How far the arms are out of the way, and how high the pen is. */
  aside: number;
  lift: number;
  shot: number;
  /** Seconds since the machine has all but come to rest on its own. */
  free: number;
}
/**
 * At full speed the pen goes round a thousand times a second and its arms would be fog. So the pen is seen the way a
 * short shutter sees it: it never seems to turn faster than this, in turns per second. The line keeps its real speed;
 * the pen is only ever shown on its last turn, at the angle that is due.
 */
export const PLOT_CAP = 7;
export interface PlotGait {
  /** Angle at which the pen is seen, and the true one, in turns. */
  angle: number;
  real: number;
  /** Slow enough: both are the same. */
  locked: boolean;
}
/** One step of the angle that is seen after the one that is true. */
export function plotFollow(g: PlotGait, now: number, dt: number) {
  const most = PLOT_CAP * dt, step = now - g.real;
  g.real = now;
  if (g.locked && Math.abs(step) <= most) { g.angle = now; return; }
  g.locked = false;
  g.angle += clamp(step, -most, most);
  if (Math.abs(step) >= most) return;
  // It has slowed down: finish the turn, and from there on both are one again.
  const lack = now - g.angle - Math.floor(now - g.angle);
  g.angle += Math.min(lack, Math.min(PLOT_CAP, 1 + lack * 24) * dt);
  if (lack < 0.004) { g.angle = now; g.locked = true; }
}
export interface PlotHandSpec {
  ready: () => boolean;
  turns: () => number;
  script: (track: string, t: number) => number;
  camera: (shot: number, k: number, out: number[]) => void;
  onLine: (k: number, out: number[]) => void;
  gait: (t: number) => PlotGait;
  rig: () => PlotRig;
  revs: readonly number[];
  size: () => [number, number];
}

const PLOT_DT = 1 / 240;

export function plotHands(m: PlotHandSpec): SimSpec<PlotHand> {
  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0];
  return {
    dt: PLOT_DT,
    init: () => ({ touched: false, k: 0, v: 0, held: -1, x: 0, y: 0, gait: { angle: 0, real: 0, locked: true }, aside: 0, lift: 0, shot: 0, free: 0 }),
    clone: (s) => ({ ...s, gait: { ...s.gait } }),
    advance(s, t, input) {
      if (!m.ready()) return;
      const q = input.at(t), turns = m.turns(), rig = m.rig();
      if (!s.touched) {
        if (!q.down) return;
        s.touched = true;
        s.k = m.script('draw', t);
        s.gait = m.gait(t);
        s.aside = clamp(m.script('arms', t)); s.lift = m.script('lift', t); s.shot = m.script('shot', t);
      }
      const [W, H] = m.size();
      if (q.down) {
        m.camera(s.shot, s.k, cam);
        const x = (q.x * W - W / 2) / cam[2] + cam[0], y = (q.y * H - H / 2) / cam[2] + cam[1];
        const fresh = s.held < 0;
        if (fresh) {
          const far = rig.axle.map(([ax, ay], i) => Math.hypot(x - ax - rig.slip[0] * s.aside, y - ay - rig.slip[1] * s.aside) / rig.disc[i]);
          s.held = s.shot < 0.5 ? 2 : far[0] < far[1] ? 0 : 1;
          s.v = 0;
        }
        let cx = 0, cy = 0;
        if (s.held === 2) { m.onLine(s.k, spot); cx = spot[0]; cy = spot[1]; } else { cx = rig.axle[s.held][0] + rig.slip[0] * s.aside; cy = rig.axle[s.held][1] + rig.slip[1] * s.aside; }
        // Both angles from where the disc is now: it may be on its way back into the frame.
        let turn = fresh ? 0 : Math.atan2(y - cy, x - cx) - Math.atan2(s.y - cy, s.x - cx);
        turn = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        s.x = x; s.y = y;
        // Whatever is held stays under the finger. Everything else is geared to it.
        const per = s.held === 2 ? 1 : turns / m.revs[s.held];
        const k = clamp(s.k + (turn / (2 * Math.PI)) * per, 0, turns);
        // Touches come at 60 to 120 a second, steps at 240: speed is smoothed over a few of them.
        s.v += ((k - s.k) / PLOT_DT - s.v) * 0.045;
        s.k = k;
        s.free = 0;
      } else {
        s.held = -1;
        // First it coasts, either way. When it has nearly come to rest the motor takes over and finishes the drawing.
        s.v = clamp(s.v * Math.exp(-PLOT_DT * 1.7), -turns / 1.2, turns / 1.2);
        if (s.free > 0 || Math.abs(s.v) < 3 + turns * 0.01) s.free += PLOT_DT;
        const motor = s.free > 0.25 && s.k < turns ? Math.min(turns / 1.3, 6 + (turns / 1.3) * Math.max(0, s.free - 0.4) ** 2 * 1.2) : 0;
        if (motor > s.v) s.v += (motor - s.v) * PLOT_DT * 9;
        s.k += s.v * PLOT_DT;
        if (s.k <= 0) { s.k = 0; s.v = Math.max(0, s.v); }
        if (s.k >= turns) { s.k = turns; s.v = 0; }
        // The close shot lasts until the machine is off on its own.
        if (s.shot < 0.5 && s.free > 1) s.shot = 1;
      }
      m.onLine(s.k, spot);
      plotFollow(s.gait, spot[4], PLOT_DT);
      const done = s.k >= turns && !q.down;
      s.lift += ((done ? 1 : 0) - s.lift) * PLOT_DT * 22;
      s.aside += ((done && s.free > 0.3 && s.lift > 0.9 ? 1 : 0) - s.aside) * PLOT_DT * (done ? 9 : 26);
    },
  };
}
