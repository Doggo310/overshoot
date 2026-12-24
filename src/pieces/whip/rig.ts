import { at, clamp, noise1, type InputTrack, type Score, type SimSpec } from '../../core';

/** Where the camera is and what its lens is doing. All zero (apart from yaw on a picture) means: exactly on the picture. */
export interface WhipPose {
  /** Radians. Pictures hang at whole multiples of the pitch. */
  yaw: number;
  tilt: number;
  roll: number;
  /** 0 = the picture fills the frame, 1 = the whole hall, below 0 = too tight. */
  wide: number;
  /** Out of focus, signed: which side of the picture the focus is on does not show, but it makes the hunt honest. */
  focus: number;
  /** The operator's body: sideways and up, in half picture heights. */
  sway: number;
  lift: number;
}
export const whipPose = (): WhipPose => ({ yaw: 0, tilt: 0, roll: 0, wide: 0, focus: 0, sway: 0, lift: 0 });

const WHIP_DEG = Math.PI / 180;

/** What the pose needs to know about the room. */
export interface WhipFrame {
  /** Radians from one picture to the next, signed: negative when the camera goes left. */
  pitch: number;
  /** Half the angle of the frame, across and up. */
  halfX: number;
  halfY: number;
}

/** The camera as the score has it. */
export function whipScript(s: Score, t: number, f: WhipFrame, seed: number, out: WhipPose): WhipPose {
  const hand = at(s, 'hand', t);
  const side = Math.sign(f.pitch) || 1;
  // A shoulder is never still: slow weight shifts, and a faint pulse on top.
  const drift = (k: number) => (hand ? hand * (noise1(t * 1.7 + 3.1, seed + k) * 0.75 + noise1(t * 5.3, seed + k + 9) * 0.25) : 0);
  out.yaw = f.pitch * at(s, 'pan', t) + drift(1) * f.halfX * 0.05;
  out.tilt = f.halfY * at(s, 'tilt', t) + drift(2) * f.halfY * 0.06;
  out.roll = WHIP_DEG * side * at(s, 'roll', t) + drift(3) * WHIP_DEG * 0.5;
  out.wide = at(s, 'zoom', t);
  out.focus = at(s, 'focus', t);
  out.sway = drift(4) * 0.03;
  out.lift = drift(5) * 0.02;
  return out;
}

/** The camera in somebody's hands. */
export interface WhipHand {
  pose: WhipPose;
  live: boolean;
  held: boolean;
  /** Where the finger took hold: the finger, and the camera at that moment. */
  x: number; y: number; yaw: number; tilt: number;
  /** Speeds. */
  dy: number; dt: number; dr: number; dw: number; df: number;
  /** The picture it is going to, as a whole number of pitches. */
  goal: number;
}

export const WHIP_DT = 1 / 240;
/** Ratio of damping to critical that passes the target by `over`. */
const whipDamp = (over: number) => { const l = Math.log(Math.max(over, 1e-4)); return -l / Math.hypot(Math.PI, l); };

export function whipHands(
  script: (t: number, out: WhipPose) => WhipPose,
  frame: () => WhipFrame,
  o: () => { weight: number; over: number; roll: number; focus: number },
): SimSpec<WhipHand> {
  return {
    dt: WHIP_DT,
    every: 60,
    init: () => ({ pose: script(0, whipPose()), live: false, held: false, x: 0, y: 0, yaw: 0, tilt: 0, dy: 0, dt: 0, dr: 0, dw: 0, df: 0, goal: 0 }),
    clone: (s) => ({ ...s, pose: { ...s.pose } }),
    advance(s, t, input: InputTrack) {
      const p = s.pose;
      const f = frame();
      const pitch = Math.abs(f.pitch);
      const { weight, over, roll } = o();
      const finger = input.at(t);
      if (!s.live && !finger.down) { // nobody has touched it yet: the script is the operator
        const { yaw, tilt } = p;
        script(t + WHIP_DT, p);
        s.dy = (p.yaw - yaw) / WHIP_DT;
        s.dt = (p.tilt - tilt) / WHIP_DT;
        return;
      }
      if (finger.down && !s.held) Object.assign(s, { live: true, held: true, x: finger.x, y: finger.y, yaw: p.yaw, tilt: p.tilt });
      let aim: number, pull: number, damp: number;
      if (s.held && finger.down) {
        // The hand holds the picture, not the lens: pull it left and the camera turns right. A fluid head lags and drags.
        aim = s.yaw - (finger.x - s.x) * 2 * f.halfX * 1.25;
        pull = 30 - 16 * weight;
        damp = 0.9;
      } else {
        if (s.held) {
          s.held = false;
          // Where the throw would carry it. A decided flick always reaches at least the next picture.
          const from = Math.round(s.yaw / pitch);
          const far = Math.round((p.yaw + s.dy * (0.24 + 0.16 * weight)) / pitch);
          const flick = Math.abs(s.dy) > f.halfX * 2.2 ? Math.sign(s.dy) : 0;
          s.goal = far === from && flick && (p.yaw - from * pitch) * flick > -0.1 * pitch ? from + flick : clamp(far, from - 4, from + 4);
        }
        aim = s.goal * pitch;
        pull = 13.5 - 5.5 * weight;
        damp = whipDamp(over);
      }
      s.dy += (pull * pull * (aim - p.yaw) - 2 * damp * pull * s.dy) * WHIP_DT;
      p.yaw += s.dy * WHIP_DT;
      const speed = s.dy / (f.halfX * 2); // frames per second
      const lean = s.held ? s.tilt + Math.tanh((finger.y - s.y) * 1.1) * f.halfY * 1.3 : 0;
      // The shoulder dips while the weight is under way.
      const dip = -f.halfY * 0.05 * Math.min(6, Math.abs(speed));
      const kt = s.held ? 20 - 8 * weight : 12 - 4 * weight;
      s.dt += (kt * kt * (lean + dip - p.tilt) - 2 * 0.72 * kt * s.dt) * WHIP_DT;
      p.tilt += s.dt * WHIP_DT;
      s.dr += (15 * 15 * (clamp(speed, -8, 8) * 0.22 * roll * WHIP_DEG - p.roll) - 2 * 0.6 * 15 * s.dr) * WHIP_DT;
      p.roll += s.dr * WHIP_DT;
      s.dw += (14 * 14 * -p.wide - 2 * 14 * s.dw) * WHIP_DT;
      p.wide += s.dw * WHIP_DT;
      s.df += (13 * 13 * (Math.min(1, Math.abs(speed) / 5) - p.focus) - 2 * 0.38 * 13 * s.df) * WHIP_DT;
      p.focus += s.df * WHIP_DT;
      p.sway *= 0.985;
      p.lift *= 0.985;
      // Close enough that no pixel would tell: lock it.
      if (!s.held && Math.abs(p.yaw - aim) < f.halfX * 6e-5 && Math.abs(s.dy) < f.halfX * 2e-3 && Math.abs(p.tilt) < f.halfY * 6e-5 && Math.abs(p.focus) < 0.004) {
        Object.assign(p, whipPose(), { yaw: aim });
        s.dy = s.dt = s.dr = s.dw = s.df = 0;
      }
    },
  };
}

/* ---- projection ---- */
export type WhipMat = Float32Array; // 3x3, column-major
const whipMul = (a: WhipMat, b: WhipMat, out: WhipMat) => {
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return out;
};
const whipInvert = (m: WhipMat, out: WhipMat) => {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const k = 1 / (a * A + b * B + c * C);
  out[0] = A * k; out[1] = (c * h - b * i) * k; out[2] = (b * f - c * e) * k;
  out[3] = B * k; out[4] = (a * i - c * g) * k; out[5] = (c * d - a * f) * k;
  out[6] = C * k; out[7] = (b * g - a * h) * k; out[8] = (a * e - b * d) * k;
  return out;
};

/** Eye and axes (right, up, forward as columns) of one moment. */
export interface WhipView { eye: Float32Array; axes: WhipMat; /** Tangent of half the frame. */ tx: number; ty: number }
export const whipView = (): WhipView => ({ eye: new Float32Array(3), axes: new Float32Array(9), tx: 1, ty: 1 });

export interface WhipRig { nodal: number; tanX: number; tanY: number; /** How much wider the frame gets at `wide` = 1. */ open: number; /** How far the operator steps back for it. */ back: number }

export function whipLook(p: WhipPose, r: WhipRig, v: WhipView): WhipView {
  const { eye: e, axes: m } = v;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.tilt), cp = Math.cos(p.tilt), sr = Math.sin(p.roll), cr = Math.cos(p.roll);
  const ux = -sy * sp, uy = cp, uz = -cy * sp;
  m[0] = cy * cr + ux * sr; m[1] = uy * sr; m[2] = -sy * cr + uz * sr;
  m[3] = ux * cr - cy * sr; m[4] = uy * cr; m[5] = uz * cr + sy * sr;
  m[6] = sy * cp; m[7] = sp; m[8] = cy * cp;
  // The lens sits in front of the shoulder it turns on, so near things slide past far ones.
  const out = r.nodal - r.back * Math.max(0, p.wide);
  e[0] = sy * out + cy * p.sway;
  e[1] = p.lift + sp * r.nodal;
  e[2] = cy * out - sy * p.sway;
  const k = Math.exp(p.wide * Math.log(r.open));
  v.tx = r.tanX * k;
  v.ty = r.tanY * k;
  return v;
}

const whipA = new Float32Array(9);
const whipB = new Float32Array(9);
const whipC = new Float32Array(9);
/** From a place in the frame (-1..1, y up) at view `v` to a place on a plane given by its centre and two half axes (-1..1). */
export function whipPlane(v: WhipView, c: ArrayLike<number>, right: ArrayLike<number>, up: ArrayLike<number>, out: WhipMat): WhipMat {
  for (let i = 0; i < 3; i++) {
    whipA[i] = right[i];
    whipA[3 + i] = up[i];
    whipA[6 + i] = c[i] - v.eye[i];
    whipC[i] = v.axes[i] * v.tx;
    whipC[3 + i] = v.axes[3 + i] * v.ty;
    whipC[6 + i] = v.axes[6 + i];
  }
  return whipMul(whipInvert(whipA, whipB), whipC, out);
}
