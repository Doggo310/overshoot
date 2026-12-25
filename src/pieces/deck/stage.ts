import { clamp, mix } from '../../core';
import { deckNeedle } from './record';

/** Where the record lies on the stage. Units: record radii, middle of the record at 0,0, y up. */
export interface DeckStage {
  /** Pixels per record radius. */
  scale: number;
  /** Middle of the stage, on the plate. */
  mx: number; my: number;
  width: number; height: number;
  /** Box for the time on the plinth, and which side its figures stand on. */
  box: { x: number; y: number; w: number; h: number };
  wide: boolean;
  /** The figures begin at the left edge of their box. */
  left: boolean;
}

/* Aspect ratio, middle of the record as a share of the stage, its radius as a share of the shorter side. */
const film = [[0.5, 0.36, 0.41, 0.6], [0.78, 0.4, 0.42, 0.57], [1, 0.4, 0.45, 0.545], [1.2, 0.365, 0.45, 0.585], [1.6, 0.345, 0.52, 0.635], [2.4, 0.29, 0.52, 0.8], [3, 0.27, 0.5, 1.02]];
const used = [[0.5, 0.465, 0.4, 0.44], [0.8, 0.465, 0.45, 0.44], [1, 0.46, 0.475, 0.43], [1.5, 0.34, 0.5, 0.47], [2.2, 0.27, 0.5, 0.62], [3, 0.27, 0.5, 1.02]];

export function deckStage(width: number, height: number, live: boolean): DeckStage {
  const a = width / height, table = live ? used : film;
  let i = 1;
  while (i < table.length - 1 && table[i][0] < a) i++;
  const p = clamp((a - table[i - 1][0]) / (table[i][0] - table[i - 1][0]));
  const [, cx, cy, k] = table[i].map((v, n) => mix(table[i - 1][n], v, p));
  const scale = k * Math.min(width, height);
  return {
    scale, width, height, wide: a > 2, left: a > 2 || a < 0.7,
    mx: (0.5 - cx) * width / scale, my: (cy - 0.5) * height / scale,
    box: { x: 0, y: 0, w: 1, h: 1 },
  };
}

/**
 * The largest box of the given shape that fits between the record and the lower right corner.
 * On a long, low stage the figures stand in the middle of the free end.
 */
export function deckBox(s: DeckStage, ratio: number): DeckStage['box'] {
  const px = 1 / s.scale;
  const pad = clamp(Math.min(s.width, s.height) * 0.042, 11, 34) * px;
  const right = s.mx + (s.width / 2) * px - pad, foot = s.my - (s.height / 2) * px + pad;
  const clear = 1.05 + pad * 0.6;
  let lo = 0, hi = s.width * px - pad * 2;
  if (s.wide) hi = right - Math.max(clear, 0);
  const middle = s.wide ? s.my : 0;
  for (let i = 0; i < 24; i++) {
    const w = (lo + hi) / 2, h = w / ratio;
    const y0 = s.wide ? middle - h / 2 : foot;
    const nx = right - w, ny = clamp(0, y0, y0 + h);
    const free = Math.hypot(Math.max(nx, 0), ny) > clear && nx > 0 && h < (s.height * px - pad * 2) * (s.wide ? 1 : 0.4);
    // Below the record there is room of another kind.
    const under = !s.wide && y0 + h < -clear && h < s.height * px * 0.3;
    if (free || under) lo = w;
    else hi = w;
  }
  const w = Math.max(lo, 0.1), h = w / ratio;
  return { x: right - w, y: s.wide ? middle - h / 2 : foot, w, h };
}

/** Where the low lamp stands: beyond the needle, just above the far rim. */
export function deckLow(needle: number): number[] {
  const n = deckNeedle(needle), a = Math.atan2(n.y, n.x) + Math.PI / 2 - 0.1, h = 0.42;
  return [Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)];
}

export interface DeckCamera { eye: number[]; r: number[]; u: number[]; f: number[]; tx: number; ty: number; focus: number; blur: number }

const FAR = 4.8;
/**
 * One camera from a needle's height to straight above. `crane` 0 = down at the groove, 1 = the top view,
 * exactly frontal and sharp to the edges; `drift` is the slow travel that never quite stops.
 */
export function deckCamera(s: DeckStage, needle: number, crane: number, drift: number): DeckCamera {
  const n = deckNeedle(needle);
  const k = clamp(crane), soft = k * k * (3 - 2 * k);
  const along = Math.atan2(n.y, n.x) + Math.PI / 2; // the low camera looks down the grooves
  const yaw = mix(along + 0.46, Math.PI / 2, soft) + (1 - k) * drift * 0.05;
  const lift = mix(0.3, Math.PI / 2, Math.pow(k, 0.8));
  const far = Math.exp(mix(Math.log(0.32), Math.log(FAR), k)) * (1 - 0.022 * drift * k);
  const e = Math.pow(k, 1.5);
  const tall = clamp((s.height / s.width - 1) / 0.8);
  const at = [mix(n.x + mix(-0.02, 0.002, tall), s.mx, e), mix(n.y + 0.0, s.my, e), mix(0.034 + 0.052 * clamp(-drift), 0, k)];
  const f = [Math.cos(yaw) * Math.cos(lift), Math.sin(yaw) * Math.cos(lift), -Math.sin(lift)];
  const r = [Math.sin(yaw), -Math.cos(yaw), 0];
  const u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const half = Math.exp(mix(Math.log(0.21 * (1 + 0.55 * tall)), Math.log(s.height / 2 / s.scale / FAR), k));
  const eye = at.map((v, i) => v - f[i] * far);
  // Down there the lens is wide open and stays on the spot where the needle lands.
  const sharp = mix((n.x - eye[0]) * f[0] + (n.y - eye[1]) * f[1] - eye[2] * f[2], far, k);
  return { eye, r, u, f, ty: half, tx: (half * s.width) / s.height, focus: sharp, blur: 0.012 * Math.pow(1 - k, 2) };
}
/** A point of the stage (0..1, y down) on the plate. */
export function deckPick(c: DeckCamera, x: number, y: number, z = 0): [number, number] {
  const a = (x * 2 - 1) * c.tx, b = (1 - y * 2) * c.ty;
  const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b);
  const t = (z - c.eye[2]) / Math.min(d[2], -0.02);
  return [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t];
}
