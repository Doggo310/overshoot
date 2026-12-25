import { mix } from '../../core';

/** Lengths are in blade widths. The wire is at x = 0, the blade runs out towards -x, z points away from the table. */
export interface TapeStage {
  upright: boolean;
  /** Pixels per blade width when the value is read, and the closest the lens ever comes. */
  scale: number;
  near: number;
  /** Where the wire crosses the axis of the blade, in fractions of the stage. */
  at: [number, number];
  /** The case: right end, half height, thickness; the notch: half height, depth. */
  right: number;
  half: number;
  top: number;
  slot: number;
  deep: number;
  mouth: number;
  /** Where the blade rolls away downwards, outwards from the wire and inwards behind it: start and radius of each. */
  roll: [number, number, number, number];
  /** Where the number stands: x from, x to, half height (across the blade). */
  box: [number, number, number, number];
  /** Blade widths per step. */
  pitch: number;
  /** The unit under the number, not behind it. */
  stack: boolean;
  /** Half the width of a thin line of the scale, in blade widths. */
  line: number;
}

export function tapeStage(W: number, H: number, live: boolean, pitch: number, dpr: number, total: number): TapeStage {
  const upright = !live && H > W * 1.12;
  const slot = 0.56, mouth = live ? 0.27 : 0.5, top = mouth + 0.22;
  if (live) {
    // Quiet proportions: the blade as high as the box allows, the case on the right with the number in it.
    const scale = Math.round(Math.min(H * 0.56, W * 0.19, 96)), half = Math.min(0.86, (H / 2 - 7) / scale);
    const px = Math.max(1, Math.round(0.018 * scale * dpr)), wide = Math.max(0.42 * W, Math.min(0.5 * W, scale * 2.7));
    // Lines fall on whole pixels when the blade rests; a scale of few steps uses the room it has.
    const x = Math.round(W - wide - 8 + scale * 0.12) + (px % 2 ? 0.5 / dpr : 0), right = (W - 8 - x) / scale, deep = 0.36;
    // The blade turns down just inside the box, so that figures leave round a curve and are never cut.
    const bend = 0.62, out = Math.max(0.3, Math.min(12.5, (x - 11) / scale - bend));
    return { upright, scale, near: scale, at: [x / W, 0.5], right, half, top, slot, deep, mouth, roll: [out, bend, 0.1, deep - 0.12], box: [deep + 0.19, right - 0.2, -half + 0.2, half - 0.2], pitch: Math.max(2, Math.round(Math.max(pitch, Math.min(22, (x - 40) / total)) * dpr) / dpr) / scale, stack: false, line: px / dpr / scale / 2 };
  }
  // In the film two figures and a half fit between the wire and the edge of the picture.
  if (upright) {
    const scale = Math.min(W * 0.5, H * 0.3), half = Math.min(1.1, (W / scale) * 0.46), deep = 0.3, right = 3.4;
    const y = 0.56, low = ((1 - y) * H) / scale;
    return { upright, scale, near: scale * 1.25, at: [0.5, y], right, half, top, slot, deep, mouth, roll: [99, 1, 9, 1], box: [deep + 0.2, low - 0.28, -half + 0.12, half - 0.12], pitch: ((y * H) / scale / 17.2) * (pitch / 7), stack: true, line: 0.0085 };
  }
  const scale = Math.min(H * 0.41, W * 0.285), half = 0.88, deep = 0.3, x = 0.43;
  const room = ((1 - x) * W) / scale;
  return { upright, scale, near: scale * 1.3, at: [x, 0.53], right: Math.max(room + 2, 4), half, top, slot, deep, mouth, roll: [99, 1, 9, 1], box: [deep + 0.16, Math.min(room - 0.2, 2.6), -0.62, 0.36], pitch: ((x * W) / scale / 20.6) * (pitch / 7), stack: true, line: 0.0085 };
}

export interface TapeCamera {
  /** Unit vectors of the picture in the world, and where the lens is. */
  R: [number, number, number];
  U: [number, number, number];
  eye: [number, number, number];
  /** From the lens to the point it looks at, and pixels per unit there. */
  far: number;
  scale: number;
  /** The point it looks at, in pixels of the stage, y up. */
  mid: [number, number];
  /** 4×4, column by column. */
  view: Float32Array;
}

/** `close` 0 far off … 1 for reading … beyond that, closer. `tilt` and `yaw` in degrees off the vertical, `jolt` in pixels. */
export function tapeCamera(st: TapeStage, W: number, H: number, close: number, tilt: number, yaw: number, jolt: number, live: boolean): TapeCamera {
  const rad = Math.PI / 180, a = tilt * rad, b = yaw * rad;
  const X = st.upright ? [0, 1, 0] : [1, 0, 0], Y = st.upright ? [-1, 0, 0] : [0, 1, 0];
  // Turn about the picture's own axes, starting straight above the table.
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const local = (x: number, y: number, z: number): [number, number, number] => [X[0] * x + Y[0] * y, X[1] * x + Y[1] * y, z];
  const r0 = [cb, 0, -sb], u0 = [sa * sb, ca, sa * cb], f = [ca * sb, -sa, ca * cb];
  const R = local(r0[0], r0[1], r0[2]), U = local(u0[0], u0[1], u0[2]), F = local(f[0], f[1], f[2]);
  const far = live ? 60 : mix(15, 8.5, close), scale = st.scale * (close <= 1 ? mix(0.42, 1, close) : mix(1, st.near / st.scale, close - 1));
  const look = [0, 0, st.mouth];
  const eye = [0, 1, 2].map((i) => look[i] + F[i] * far) as [number, number, number];
  const mid: [number, number] = [st.at[0] * W, (1 - st.at[1]) * H + jolt];
  const cx = (mid[0] / W) * 2 - 1, cy = (mid[1] / H) * 2 - 1, kx = (2 * scale * far) / W, ky = (2 * scale * far) / H;
  const dot = (p: readonly number[]) => p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2];
  const re = dot(R), ue = dot(U), fe = dot(F), view = new Float32Array(16);
  for (let i = 0; i < 3; i++) { view[i * 4] = kx * R[i] - cx * F[i]; view[i * 4 + 1] = ky * U[i] - cy * F[i]; view[i * 4 + 2] = 0; view[i * 4 + 3] = -F[i]; }
  view[12] = -kx * re + cx * fe; view[13] = -ky * ue + cy * fe; view[14] = 0; view[15] = fe;
  return { R, U, eye, far, scale, mid, view };
}
