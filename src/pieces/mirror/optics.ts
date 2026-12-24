import { clamp, fontAt, graphemes, isCjk, measurer } from '../../core';

/**
 * Geometry of the piece. Lengths are in radii of the cylinder, z is up, and the place the word is meant
 * to be read from lies towards -y. The orbit is centred on the axis, `turn` above the table.
 */
export interface MirrorView {
  eye: number[]; right: number[]; up: number[]; front: number[];
  /** Middle of the frame and half its size, as tangents. The lens is shifted, never tilted, to compose. */
  lens: number[];
}
export interface MirrorPlan {
  /** Height of the cylinder, and of the point the camera turns round. */
  tall: number; turn: number;
  /** Where the word is read from: distance, elevation, and the same as a place. */
  away: number; angle: number; eye: number[];
  /** The word in the picture plane of that place: left, bottom, width, height (tangents). */
  word: number[];
  /** Outer radius of the print, and how far behind the cylinder the paper ends. */
  reach: number; edge: number;
  /** Camera at both ends: distance, and lens for each. */
  far: number; nearLens: number[]; farLens: number[];
  tan: number[];
  /** On a tall stage the flat figure is laid on its side, where it is larger: how far it is turned. */
  lie: number;
}
export const MIRROR_TOP = (80 * Math.PI) / 180; // elevation of the first and the last frame
const MIRROR_FOOT = 0.13;                        // the word starts this far above the paper

const mirrorEye = (az: number, el: number, d: number, turn: number) => [Math.sin(az) * Math.cos(el) * d, -Math.cos(az) * Math.cos(el) * d, turn + Math.sin(el) * d];

/** Axes from two angles, so that nothing flips when the camera passes over the top. */
export function mirrorLook(az: number, el: number, d: number, turn: number, lens: number[]): MirrorView {
  const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
  return { eye: mirrorEye(az, el, d, turn), right: [ca, sa, 0], up: [-sa * se, ca * se, ce], front: [-sa * ce, ca * ce, -se], lens };
}
const mirrorDot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function mirrorProject(v: MirrorView, p: number[]): number[] {
  const q = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]];
  const z = mirrorDot(q, v.front);
  return [mirrorDot(q, v.right) / z, mirrorDot(q, v.up) / z];
}

/** Size everything from the shape of the word: `aspect` is its width over its height. */
export function mirrorPlan(aspect: number, stage: number, angle: number, spread: number, side = 1): MirrorPlan {
  const most = stage > 1 ? 2.3 : stage > 0.75 ? 2.7 : 4;      // the tallest word a cylinder may carry in this frame
  const ce = Math.cos(angle), se = Math.sin(angle);
  let tall = 1.6, away = 7, turn = 0.6;
  let word = [0, 0, 0, 0];
  let view = mirrorLook(0, angle, away, turn, []);
  for (let i = 0; i < 6; i++) { // the size of the word and the place of the eye depend on each other
    turn = tall * 0.42;
    away = 7 + Math.max(0, tall - 1.8) * 1.6;
    view = mirrorLook(0, angle, away, turn, []);
    // Straight lines converge downwards on a cylinder seen from above, so the lowest line is the narrowest.
    const limb = mirrorProject(view, [Math.sqrt(1 - spread * spread * 0.2), -Math.sqrt(spread * spread * 0.2), MIRROR_FOOT]);
    let half = Math.abs(limb[0]) * spread;
    const c = Math.sqrt(Math.max(0, 1 - spread * spread));
    const low = mirrorProject(view, [spread, -c, MIRROR_FOOT])[1];
    const high = Math.min((half * 2) / aspect, (most * ce) / away);
    half = Math.min(half, (high * aspect) / 2);
    word = [-half, low, half * 2, high];
    // Height at which the ray to the top line meets the front of the cylinder.
    const s = low + high, dy = ce + s * se, dz = -se + s * ce;
    tall = clamp(view.eye[2] + ((view.eye[1] * -1 - 1) * dz) / dy + 0.26, 0.7, 6);
  }
  const eye = view.eye;
  /** Where the ray through a place in the picture ends up on the table. */
  const lands = (x: number, y: number) => {
    const d = [view.front[0] + view.right[0] * x + view.up[0] * y, view.front[1] + view.right[1] * x + view.up[1] * y, view.front[2] + view.right[2] * x + view.up[2] * y];
    const a = d[0] * d[0] + d[1] * d[1], b = eye[0] * d[0] + eye[1] * d[1], cr = eye[0] * d[1] - eye[1] * d[0];
    const k = (-b - Math.sqrt(Math.max(0, a - cr * cr))) / a;
    const q = [eye[0] + d[0] * k, eye[1] + d[1] * k, eye[2] + d[2] * k], n = 2 * (d[0] * q[0] + d[1] * q[1]), m = -q[2] / d[2];
    return [q[0] + (d[0] - n * q[0]) * m, q[1] + (d[1] - n * q[1]) * m];
  };
  const outline: number[][] = [];
  for (let i = 0; i <= 12; i++) for (const y of [word[1], word[1] + word[3]]) outline.push(lands(word[0] + (word[2] * i) / 12, y));
  const reach = Math.max(1.5, ...outline.map((p) => Math.hypot(p[0], p[1])));

  const edge = Math.max(1.06, ...outline.map((p) => p[1])) + 0.14;

  /* The last pose: the whole cylinder, with some of the print in front of it. */
  let x1 = 0, y0 = 9, y1 = -9;
  for (let i = 0; i < 24; i++) for (const z of [0, tall]) {
    const [x, y] = mirrorProject(view, [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12), z]);
    x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const tanY = Math.max((y1 - y0) / 2 / 0.77, x1 / 0.84 / stage), tan = [tanY * stage, tanY];
  const slack = 2 * tanY - (y1 - y0);
  const nearLens = [0, y1 + slack * (stage > 1 ? 0.25 : 0.34) - tanY];

  /* The first pose: the print as a flat figure. */
  const box = [9, 9, -9, -9];
  const lie = stage < 0.8 ? (side * Math.PI) / 2 : 0;
  const over = mirrorLook(Math.PI + lie, MIRROR_TOP, 1000, 0, []);
  for (const p of [...outline, [0, edge + reach * 0.1]]) {
    const q = mirrorProject(over, [p[0], p[1], 0]);
    for (const k of [0, 1]) { box[k] = Math.min(box[k], q[k] * 1000); box[k + 2] = Math.max(box[k + 2], q[k] * 1000); }
  }
  const far = Math.max((box[2] - box[0]) / 2 / tan[0] / (lie ? 0.9 : 0.94), (box[3] - box[1]) / 2 / tan[1] / 0.96);
  const farLens = [(box[0] + box[2]) / 2 / far, (box[1] + box[3]) / 2 / far];
  return { tall, turn, away, angle, eye, word, reach, edge, far, nearLens, farLens, tan, lie };
}

/* ---- the word ---- */
export interface MirrorLine { chars: string; /** Size against the first line, and its ink at that size: width, top, bottom, left. */ size: number; width: number; rise: number; drop: number; left: number }
export interface MirrorBlock { lines: MirrorLine[]; /** Width over height, gaps included. */ aspect: number; count: number }
const MIRROR_EM = 200;

/** Every way of breaking the text that keeps Latin words whole. */
export function mirrorBreaks(said: string): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given.slice(0, 5)];
  const units: string[] = [];
  let glue = '';
  for (const word of given[0].split(/(\s+)/)) {
    if (/^\s+$/.test(word)) { glue = ' '; continue; }
    let run = '';
    const push = (s: string) => { if (s) { units.push(glue + s); glue = ''; } };
    for (const ch of graphemes(word)) {
      const stop = /^[\p{P}]$/u.test(ch);
      if (isCjk(ch) && !stop) { push(run); push(ch); run = ''; }
      else if (stop && !run && units.length) units[units.length - 1] += ch;
      else run += ch;
    }
    push(run);
  }
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(5, units.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = units.reduce((a, u) => a + u.length, 0);
    for (let r = 0; r < rows; r++) {
      const want = left / (rows - r);
      let line = '';
      while (i < units.length && (!line || (line.length + units[i].length / 2 <= want && units.length - i > rows - r - 1))) line += units[i++];
      if (r === rows - 1) while (i < units.length) line += units[i++];
      left -= line.length;
      lines.push(line.trim());
    }
    out.push(lines);
  }
  return out;
}

/** Lines set to one width where they are close enough, on their ink and not on their boxes. */
export function mirrorBlock(lines: string[], font: string): MirrorBlock {
  const set = lines.map((chars) => {
    const m = measurer(font, MIRROR_EM).measureText(chars);
    return { chars, size: 1, left: m.actualBoundingBoxLeft / MIRROR_EM, width: Math.max(0.05, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / MIRROR_EM), rise: Math.max(0.1, m.actualBoundingBoxAscent / MIRROR_EM), drop: m.actualBoundingBoxDescent / MIRROR_EM };
  });
  if (!set.length) return { lines: [], aspect: 1.5, count: 0 };
  const mean = Math.exp(set.reduce((a, l) => a + Math.log(l.width), 0) / set.length);
  for (const l of set) l.size = clamp(mean / l.width, 0.68, 1.6);
  const width = Math.max(...set.map((l) => l.width * l.size));
  const height = set.reduce((a, l) => a + (l.rise + l.drop) * l.size, 0) + mirrorGap(set) * (set.length - 1);
  return { lines: set, aspect: width / height, count: set.length };
}
const mirrorGap = (set: MirrorLine[]) => (0.1 * set.reduce((a, l) => a + (l.rise + l.drop) * l.size, 0)) / set.length;

/** The plate that gets printed: first colour in red, second in green, and nothing else on it. `edge` is the blank margin, as a share. */
export const MIRROR_EDGE = 0.04;
export function mirrorPlate(block: MirrorBlock, font: string, second: (line: number, of: number) => boolean, canvas: HTMLCanvasElement) {
  const long = 1536;
  const inner = 1 - 2 * MIRROR_EDGE;
  const w = Math.round(block.aspect >= 1 ? long : long * block.aspect), h = Math.round(block.aspect >= 1 ? long / block.aspect : long);
  canvas.width = Math.max(64, w);
  canvas.height = Math.max(64, h);
  const pen = canvas.getContext('2d')!;
  const spare = document.createElement('canvas');
  spare.width = canvas.width;
  spare.height = canvas.height;
  const ink = spare.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.globalCompositeOperation = 'lighter';
  if (!block.lines.length) return;
  const width = Math.max(...block.lines.map((l) => l.width * l.size));
  const em = (canvas.width * inner) / width;
  let y = canvas.height * MIRROR_EDGE;
  block.lines.forEach((l, i) => {
    const px = em * l.size;
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, spare.width, spare.height);
    ink.font = fontAt(font, px);
    y += l.rise * px;
    ink.fillText(l.chars, (canvas.width - l.width * px) / 2 + l.left * px, y);
    y += l.drop * px + mirrorGap(block.lines) * em;
    // Coloured emoji are printed as solid shapes, like everything else.
    ink.globalCompositeOperation = 'source-in';
    ink.fillStyle = second(i, block.count) ? '#0f0' : '#f00';
    ink.fillRect(0, 0, spare.width, spare.height);
    pen.drawImage(spare, 0, 0);
  });
}
