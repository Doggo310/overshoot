import { clamp, mix, smooth } from '../../core';

/**
 * The machine, seen from above. Two discs roll against each other. On each axle turns a crank, on the end of the crank
 * a small rotor, and from a pin on the rotor a long arm leads to the pen. All lengths are fixed. The cranks take the
 * pen across the sheet; both rotors turn together, and since both pins move alike, the pen draws the same small circle.
 */
export type PlotSide = 'bottom' | 'right' | 'left' | 'top';

export interface PlotRig {
  /** Where the words may go, px. */
  area: [number, number, number, number];
  side: PlotSide;
  /** Axles, disc radii, lengths of crank and arm, and to which side the elbow bends. */
  axle: [number, number][];
  /** How far the machine backs out of the frame once the words are done, px. */
  slip: [number, number];
  disc: number[];
  crank: number[];
  arm: number[];
  bend: number[];
  rotor: number;
  /** Where the pen rests while the words are looked at. */
  park: [number, number];
  /** Half the thickness of the arms. */
  thick: number;
}

/** Where everything is. Points in px of the wide shot. */
export interface PlotPose { elbow: number[]; axle: number[] }

export function plotRig(W: number, H: number, side: PlotSide, size: number, heavy: number, box?: [number, number, number, number], loop = 0): PlotRig {
  const flat = side === 'left' || side === 'right';
  const deep = flat ? W : H, wide = flat ? H : W;
  /** From along / away from the machine's side of the frame to px. */
  const map = (u: number, v: number): [number, number] =>
    side === 'bottom' ? [u, H - v] : side === 'top' ? [W - u, v] : side === 'right' ? [W - v, H - u] : [v, u];
  const margin = Math.min(W, H) * 0.066;
  const zone = Math.min(deep * mix(0.3, 0.315, smooth(1, 1.4, deep / wide)), wide * 0.7);
  const R1 = zone * 0.5, R2 = (R1 * 7) / 12, u1 = Math.max(R1 * 0.86, wide * 0.29), tilt = 0.2;
  const p1 = [u1, zone * 0.43], p2 = [u1 + (R1 + R2) * Math.cos(tilt), p1[1] + (R1 + R2) * Math.sin(tilt)];
  const corner = [map(margin, zone + margin * 0.6), map(wide - margin, deep - margin)];
  const area: PlotRig['area'] = [Math.min(corner[0][0], corner[1][0]), Math.min(corner[0][1], corner[1][1]), Math.max(corner[0][0], corner[1][0]), Math.max(corner[0][1], corner[1][1])];
  const cx = (area[0] + area[2]) / 2, cy = (area[1] + area[3]) / 2;
  for (const i of [0, 2]) area[i] = cx + (area[i] - cx) * size;
  for (const i of [1, 3]) area[i] = cy + (area[i] - cy) * size;
  const axle = [map(p1[0], p1[1]), map(p2[0], p2[1])], [x0, y0, x1, y1] = box ?? area;
  const rig: PlotRig = { area, side, axle, disc: [R1, R2], slip: [0, 0], crank: [0, 0], arm: [0, 0], bend: [1, -1], rotor: Math.max(zone * 0.13, loop + zone * 0.05 * heavy), // the pin has to stay on it
     park: [0, 0], thick: zone * 0.036 * heavy };
  /* Where to leave the pen? Somewhere beside the words from where no arm lies across them, and best with a rotor still in the picture. */
  const pose: PlotPose = { elbow: [0, 0, 0, 0], axle: [0, 0, 0, 0] };
  const over = (ax: number, ay: number, bx: number, by: number) => {
    let n = 0;
    for (let i = 0; i <= 20; i++) {
      const x = mix(ax, bx, i / 20), y = mix(ay, by, i / 20), room = rig.thick * 1.3;
      if (x > x0 - room && x < x1 + room && y > y0 - room && y < y1 + room) n++;
    }
    return n;
  };
  const near = (x: number, y: number) => (Math.hypot(x - clamp(x, x0, x1), y - clamp(y, y0, y1)) < rig.rotor * 1.6 ? 2 : 0);
  const back = (far: number) => { const [a, b] = [map(0, 0), map(0, zone * far)]; rig.slip = [a[0] - b[0], a[1] - b[1]]; };
  let best = Infinity, spot = [0.95, 1, 0.4];
  for (let k = 0; k <= 18; k++) for (const v of [1, 0.8, 1.15, 0.6]) for (const far of [0.4, 0.55, 0.7, 0.9]) {
    const u = 0.95 - k * 0.05;
    back(far);
    plotLengths(rig, map(wide * u, zone * v), [x0, y0, x1, y1], zone * 0.14);
    const { elbow: [ax, ay, bx, by], axle: [ox, oy, qx, qy] } = plotSolve(rig, rig.park[0], rig.park[1], pose, 1), [px, py] = rig.park;
    const seen = [[ax, ay], [bx, by]].filter(([x, y]) => x > rig.rotor * 0.6 && y > rig.rotor * 0.6 && x < W - rig.rotor * 0.6 && y < H - rig.rotor * 0.6).length;
    const cost = 10 * (over(ox, oy, ax, ay) + over(qx, qy, bx, by) + over(ax, ay, px, py) + over(bx, by, px, py) + near(ax, ay) + near(bx, by)) - 8 * seen + k * 0.2 + Math.abs(v - 1) + (far - 0.4) * 8;
    if (cost < best - 1e-6) { best = cost; spot = [u, v, far]; }
  }
  back(spot[2]);
  plotLengths(rig, map(wide * spot[0], zone * spot[1]), [x0, y0, x1, y1], zone * 0.14);
  return rig;
}

/** Cranks and arms as long as they have to be for a pen that reaches everything from its rest to the farthest corner. */
function plotLengths(rig: PlotRig, park: [number, number], [x0, y0, x1, y1]: PlotRig['area'], play: number) {
  rig.park = park;
  rig.axle.forEach(([ax, ay], i) => {
    const rest = Math.hypot(ax + rig.slip[0] - park[0], ay + rig.slip[1] - park[1]);
    const near = Math.min(Math.hypot(ax - clamp(ax, x0, x1), ay - clamp(ay, y0, y1)), Math.hypot(ax - park[0], ay - park[1]), rest);
    const far = Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => Math.hypot(ax - x, ay - y)), Math.hypot(ax - park[0], ay - park[1]), rest);
    rig.crank[i] = (far - near) / 2 + play;
    rig.arm[i] = (far + near) / 2;
  });
}

/** Solve the linkage for a loop centre: where are the two elbows? `away` 0 to 1: how far the machine has backed out. */
export function plotSolve(rig: PlotRig, x: number, y: number, out: PlotPose, away = 0): PlotPose {
  for (let i = 0; i < 2; i++) {
    const ax = rig.axle[i][0] + rig.slip[0] * away, ay = rig.axle[i][1] + rig.slip[1] * away, dx = x - ax, dy = y - ay, d = Math.hypot(dx, dy) || 1e-6;
    const c = clamp((rig.crank[i] ** 2 + d * d - rig.arm[i] ** 2) / (2 * rig.crank[i] * d), -1, 1);
    const a = Math.atan2(dy, dx) + rig.bend[i] * Math.acos(c);
    out.axle[i * 2] = ax; out.axle[i * 2 + 1] = ay;
    out.elbow[i * 2] = ax + Math.cos(a) * rig.crank[i];
    out.elbow[i * 2 + 1] = ay + Math.sin(a) * rig.crank[i];
  }
  return out;
}
