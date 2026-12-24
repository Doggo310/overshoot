import { CAUSTIC_N } from './shaders';

export type V3 = [number, number, number];
export const causticSub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const causticDot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const causticUnit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Where the slab hangs and where the lamp is. Angles in radians. */
export interface CausticPose { yaw: number; pitch: number; at: V3; lamp: V3 }
/** Column-major, as the shaders want it: turn about the vertical, then swing about the top edge. */
export function causticTurn(yaw: number, pitch: number): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  return [c, 0, -s, s * b, a, c * b, s * a, -b, c * a];
}
export const causticApply = (m: readonly number[], x: number, y: number, z: number): V3 => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];

function refract(d: V3, n: V3, eta: number): V3 {
  const c = causticDot(d, n), k = 1 - eta * eta * (1 - c * c), f = Math.sqrt(Math.max(0, k)) - eta * c;
  return [eta * d[0] + f * n[0], eta * d[1] + f * n[1], eta * d[2] + f * n[2]]; // n points the way the light goes
}

/**
 * The slope the polished face needs at every corner of the grid (and how well it is polished), so that in this one pose the light
 * leaving there lands where the plan wants it. Snell's law, solved for the surface. `strain` is the share of the
 * light that leaves at a grazing angle: a slab like that loses its picture at the slightest touch.
 */
export function causticLens(goal: Float32Array, nx: number, ny: number, body: V3, pose: CausticPose, spot: (u: number, v: number) => [number, number]): { relief: Float32Array; strain: number } {
  const m = causticTurn(pose.yaw, pose.pitch), n: V3 = [m[6], m[7], m[8]];
  const near = 2 * body[2] * (1 - 1 / CAUSTIC_N);
  const lamp: V3 = [pose.lamp[0] + n[0] * near, pose.lamp[1] + n[1] * near, pose.lamp[2] + n[2] * near];
  const w4 = (nx + 1) * 4, out = new Float32Array(w4 * (ny + 1));
  let grazing = 0;
  for (let j = 0, i2 = 0, i4 = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, i2 += 2, i4 += 4) {
    const l = causticApply(m, ((i / nx) * 2 - 1) * body[0], ((j / ny) * 2 - 1) * body[1], body[2]);
    const q: V3 = [l[0] + pose.at[0], l[1] + pose.at[1], l[2] + pose.at[2]];
    const d1 = refract(causticUnit(causticSub(q, lamp)), n, 1 / CAUSTIC_N);
    const [x, z] = spot(goal[i2], goal[i2 + 1]);
    const d2 = causticUnit([x - q[0], -q[1], z - q[2]]);
    const w: V3 = [CAUSTIC_N * d1[0] - d2[0], CAUSTIC_N * d1[1] - d2[1], CAUSTIC_N * d1[2] - d2[2]];
    if (causticDot(w, d2) < 0.5 * Math.hypot(...w)) grazing++;
    const a = m[0] * w[0] + m[1] * w[1] + m[2] * w[2], b = m[3] * w[0] + m[4] * w[1] + m[5] * w[2], c = Math.max(1e-3, causticDot(n, w));
    out[i4] = -a / c;
    out[i4 + 1] = -b / c;
  }
  // Nobody can polish the bottom of a crease: the thinner the light has to be drawn there, the less of it comes out clean.
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const c = j * (nx + 1) + i, l = (i ? c - 1 : c) * 2, r = (i < nx ? c + 1 : c) * 2, d = (j ? c - nx - 1 : c) * 2, u = (j < ny ? c + nx + 1 : c) * 2;
    const wide = Math.abs((goal[r] - goal[l]) * (goal[u + 1] - goal[d + 1]) - (goal[r + 1] - goal[l + 1]) * (goal[u] - goal[d])) * nx * ny / ((i && i < nx ? 2 : 1) * (j && j < ny ? 2 : 1));
    const thin = Math.min(1, Math.max(0, (wide - 0.9) / 2.4));
    out[c * 4 + 2] = 1 - 0.93 * thin * thin * (3 - 2 * thin);
  }
  return { relief: out, strain: grazing / ((nx + 1) * (ny + 1)) };
}

/** Lines around the convex outline of some points: six of (nx, ny, d), inside where dot(n, p) < d. */
export function causticHull(p: readonly (readonly [number, number])[], out: Float32Array, o: number) {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: typeof s) => {
    const h: (readonly [number, number])[] = [];
    for (const q of list) {
      while (h.length > 1) {
        const a = h[h.length - 2], b = h[h.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(q);
    }
    h.pop();
    return h;
  };
  const ring = [...half(s), ...half(s.reverse())];
  for (let i = 0; i < 6; i++) {
    const a = ring[i % ring.length], b = ring[(i + 1) % ring.length];
    const x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1;
    out[o + i * 3] = x / l; out[o + i * 3 + 1] = y / l; out[o + i * 3 + 2] = (x * a[0] + y * a[1]) / l;
  }
}
