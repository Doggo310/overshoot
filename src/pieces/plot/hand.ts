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
  angle: number;
  /** How far the arms are out of the way, and how high the pen is. */
  aside: number;
  lift: number;
  shot: number;
  /** Seconds since the machine has all but come to rest on its own. */
  free: number;
}
export interface PlotHandSpec {
  ready: () => boolean;
  turns: () => number;
  script: (track: string, t: number) => number;
  camera: (shot: number, k: number, out: number[]) => void;
  onLine: (k: number, out: number[]) => void;
  rig: () => PlotRig;
  revs: readonly number[];
  size: () => [number, number];
}

const PLOT_DT = 1 / 240;

export function plotHands(m: PlotHandSpec): SimSpec<PlotHand> {
  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0];
  return {
    dt: PLOT_DT,
    init: () => ({ touched: false, k: 0, v: 0, held: -1, angle: 0, aside: 0, lift: 0, shot: 0, free: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      if (!m.ready()) return;
      const q = input.at(t), turns = m.turns(), rig = m.rig();
      if (!s.touched) {
        if (!q.down) return;
        s.touched = true;
        s.k = m.script('draw', t);
        s.aside = clamp(m.script('arms', t)); s.lift = m.script('lift', t); s.shot = m.script('shot', t);
      }
      const [W, H] = m.size();
      if (q.down) {
        m.camera(s.shot, s.k, cam);
        const x = (q.x * W - W / 2) / cam[2] + cam[0], y = (q.y * H - H / 2) / cam[2] + cam[1];
        const fresh = s.held < 0;
        if (fresh) {
          const far = rig.axle.map(([ax, ay], i) => Math.hypot(x - ax, y - ay) / rig.disc[i]);
          s.held = s.shot < 0.5 ? 2 : far[0] < far[1] ? 0 : 1;
          s.v = 0;
        }
        let cx = 0, cy = 0;
        if (s.held === 2) { m.onLine(s.k, spot); cx = spot[0]; cy = spot[1]; } else [cx, cy] = rig.axle[s.held];
        const angle = Math.atan2(y - cy, x - cx);
        let turn = fresh ? 0 : angle - s.angle;
        turn = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        s.angle = angle;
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
      const done = s.k >= turns && !q.down;
      s.lift += ((done ? 1 : 0) - s.lift) * PLOT_DT * 22;
      s.aside += ((done && s.free > 0.3 && s.lift > 0.9 ? 1 : 0) - s.aside) * PLOT_DT * (done ? 9 : 26);
    },
  };
}
