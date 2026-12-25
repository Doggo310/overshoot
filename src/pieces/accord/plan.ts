import { clamp, mix, smooth, type Score } from '../../core';

/*
 * The strip as a body. Lengths are in panel widths. x runs to the right, z towards the reader, y up; the red ground
 * is y = 0. Panel i starts where panel i - 1 ended, so a direction for each panel is all there is to know.
 *
 * Folds: odd ones are valleys (the page opens like a book, towards the reader), even ones are ridges (the rest of the
 * stack swings round behind). Closed, every fold is turned by almost half a circle and the strip is a block of cards.
 */
export const ACCORD_MOST = 16;
/** Heavy card: how thick, and how far a closed fold still gapes. */
export const ACCORD_THICK = 0.016;
const GAPE = 0.042;
const DEG = Math.PI / 180;
/** Angle of a panel to the line of the strip: while it is read, after the reader has passed, and shut. */
const READ = 9.5 * DEG, PASSED = 34 * DEG;
const SHUT = Math.PI / 2 - GAPE / 2;

export interface AccordChapter { title: string; body: string }
export const accordChapters = (items: string): AccordChapter[] => {
  const all = items.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => {
    const [title, ...rest] = l.split('|');
    return { title: title.trim(), body: rest.join('|').trim() };
  });
  return all.length ? all : [{ title: '', body: '' }];
};

export interface AccordPlan {
  width: number; height: number;
  chapters: AccordChapter[];
  /** A chapter has two panels, picture and text; on a narrow stage it has one, picture over text. */
  pair: boolean;
  /** Panels, always even: the last one carries the cover on its back. */
  n: number;
  /** Height of a panel in panel widths. */
  tall: number;
  /** Pixels per panel width while a chapter is read. */
  scale: number;
  /** Where the camera stops, in panels along the strip. */
  stop: (chapter: number) => number;
  read: AccordView; whole: AccordView;
  /** Angle of the panels while they spell the word. */
  angle: number;
  /** Where the word stands when everything is in its place: left, bottom, width, height in clip space. */
  band: [number, number, number, number];
}
export interface AccordView { /** Distance. */ far: number; /** How high the camera stands, and how much of that it looks down: the rest is a shifted lens, which keeps uprights upright. */ rise: number; look: number; /** Where on the stage the target lies, clip space. */ x: number; y: number }

const LENS = 1 / Math.tan((25 * DEG) / 2);

/** World to clip space, column by column. The target is (0, tall / 2, 0). */
export function accordEye(v: AccordView, tall: number, aspect: number, out: Float32Array): [number, number, number] {
  const cy = Math.sin(v.rise) * v.far, cz = Math.cos(v.rise) * v.far, p = v.rise * v.look;
  const c = Math.cos(p), s = Math.sin(p);
  // Of the target: height over the line of sight, and depth.
  const ty = -cy * c + cz * s, tz = cy * s + cz * c, shift = ty / tz;
  const near = 0.15, far = v.far * 3 + 20, a = (far + near) / (far - near), b = (-2 * far * near) / (far - near);
  // For a point (x, y, z): up = (y - t) c - z s + ty', deep = -(y - t) s - z c + tz.
  const deep = [0, -s, -c, tz + (tall / 2) * s], up = [0, c, -s, ty - (tall / 2) * c];
  for (let k = 0; k < 4; k++) {
    out[k * 4] = (k === 0 ? LENS / aspect : 0) + v.x * deep[k];
    out[k * 4 + 1] = (up[k] - shift * deep[k]) * LENS + v.y * deep[k];
    out[k * 4 + 2] = a * deep[k] + (k === 3 ? b : 0);
    out[k * 4 + 3] = deep[k];
  }
  return [0, tall / 2 + cy, cz];
}
const project = (m: Float32Array, x: number, y: number, z: number): [number, number] => {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w];
};

/** What the score says at one moment. */
export interface AccordCue {
  /** Spreads pulled open. */ pull: number;
  /** Chapter in front of the camera. */ walk: number;
  /** 0 = in front of a chapter, 1 = the whole strip from above. */ lift: number;
  /** Degrees the strip has turned. */ turn: number;
  /** 0 = angles for reading, 1 = angles for the word. */ zig: number;
  /** Per panel, 0 = open, 1 = pushed shut. */ shut: (i: number) => number;
  /** Per panel: how far a hand has pulled it open, in radians. */ hand: (i: number) => number;
}
/** Panel by panel: start x, start z, direction, bend. */
export type AccordPose = Float32Array;

const soft = (p: number) => { const q = clamp(p); return q * q * (3 - 2 * q); };
const theta = new Float64Array(ACCORD_MOST), dir = new Float64Array(ACCORD_MOST);
const px = new Float64Array(ACCORD_MOST + 1), pz = new Float64Array(ACCORD_MOST + 1);

/** How far fold j is open, 0..1. A ridge lets the stack swing round first, then the valley behind it opens like a book. */
export function accordOpen(j: number, pull: number): number {
  const q = pull - Math.floor(j / 2);
  if (j === 1) return clamp(q);
  return j % 2 ? soft((q - 0.34) / 0.66) : soft(q / 0.7);
}

export function accordPose(plan: Pick<AccordPlan, 'n' | 'stop' | 'angle'>, cue: AccordCue, out: AccordPose) {
  const { n } = plan, a = plan.stop(cue.walk);
  // A pull that goes a little too far stretches the page that has just been opened, and the ones before it a little less.
  const over = cue.pull - Math.floor(cue.pull), busy = over < 0.5 ? Math.sin(Math.PI * Math.min(1, over * 2)) : 0;
  for (let i = 0; i < n; i++) {
    const k = i >> 1, gone = (a - (2 * k + 1)) / 2;
    let th = READ + (PASSED - READ) * smooth(0.28, 1.15, gone);
    if (k < cue.pull) th -= busy * 0.5 * th * 0.6 ** Math.max(0, Math.floor(cue.pull) - 1 - k);
    th = mix(th, plan.angle, cue.zig);
    th = mix(th, SHUT, cue.shut(i));
    const h = cue.hand(i);
    if (h) th = h > 0 ? Math.max(Math.min(th, 0.05), th - h) : Math.min(SHUT, th - h);
    theta[i] = th;
  }
  const spin = -(cue.turn * DEG + (GAPE / 2) * (cue.turn / 270));
  dir[0] = spin - theta[0] * accordOpen(1, cue.pull);
  for (let j = 1; j < n; j++) {
    const shut = Math.PI - GAPE - Math.max(0, cue.hand(j)) * 0.9;
    dir[j] = dir[j - 1] + (j % 2 ? 1 : -1) * mix(shut, theta[j - 1] + theta[j], accordOpen(j, cue.pull));
  }
  px[0] = pz[0] = 0;
  for (let i = 0; i < n; i++) { px[i + 1] = px[i] + Math.cos(dir[i]); pz[i + 1] = pz[i] + Math.sin(dir[i]); }
  /*
   * The camera follows the strip as it will lie once it is open, not the stack that is still swinging: a cameraman
   * who knows where it is going.
   */
  const from = Math.floor(cue.walk), share = cue.walk - from;
  let [x, z] = [0, 0];
  for (const [c, w] of [[from, 1 - share], [from + 1, share]] as const) {
    if (!w) continue;
    const s = plan.stop(c);
    let sx = 0, sz = 0;
    for (let i = 0; i < Math.min(n, Math.ceil(s)); i++) {
      const part = Math.min(1, s - i), d = i === 0 ? dir[0] : spin + (i % 2 ? 1 : -1) * theta[i];
      sx += Math.cos(d) * part;
      sz += Math.sin(d) * part;
    }
    x += sx * w;
    z += sz * w;
  }
  let mx = (px[0] + px[n]) / 2, mz = (pz[0] + pz[n]) / 2;
  for (let i = 1; i < n; i++) { mx += px[i]; mz += pz[i]; }
  x = mix(x, mx / n, cue.lift);
  z = mix(z, mz / n, cue.lift);
  for (let i = 0; i < n; i++) {
    out[i * 4] = px[i] - x;
    out[i * 4 + 1] = pz[i] - z;
    out[i * 4 + 2] = dir[i];
    out[i * 4 + 3] = 0;
  }
}

export function planAccord(items: string, fold: number, width: number, height: number): AccordPlan {
  const chapters = accordChapters(items), pair = width / height > 1.02;
  const n = pair ? chapters.length * 2 : Math.max(2, chapters.length + (chapters.length % 2));
  const tall = pair ? clamp((height / width) * 2.02, 1.16, 1.5) : clamp((height / width) * 0.9, 1.25, 1.9);
  const scale = pair ? Math.min((height * 0.82) / tall, (width * 0.82) / 2) : Math.min((height * 0.82) / tall, width * 0.84);
  const aspect = width / height, reading = (height / 2) * LENS / scale;
  const read: AccordView = { far: reading, rise: 10 * DEG, look: 0, x: 0, y: 0.015 };
  const plan: AccordPlan = {
    width, height, chapters, pair, n, tall, scale, read, whole: { far: 10, rise: 27 * DEG, look: 0.3, x: 0, y: 0 }, angle: 0, band: [0, 0, 1, 1],
    stop: pair ? (c) => 2 * c + 1 : (c) => c + 0.5,
  };
  /* The word: the strip folded so deep that it fills its share of the stage, seen from in front and above. */
  const want = aspect * (pair ? 1.5 : 2.6);
  const across = clamp((want * tall * 1.25) / n, 0.2, 0.86);
  plan.angle = clamp(Math.acos(across) + (fold - 0.5) * 36 * DEG, 14 * DEG, 78 * DEG);
  const pose = new Float32Array(ACCORD_MOST * 4), m = new Float32Array(16);
  accordPose(plan, { pull: n / 2, walk: 0, lift: 1, turn: 180, zig: 1, shut: () => 0, hand: () => 0 }, pose);
  const box = () => {
    accordEye(plan.whole, tall, aspect, m);
    let [x0, x1, y0, y1, low, high] = [9, -9, 9, -9, -9, 9];
    for (let i = 0; i <= n; i++) {
      const at = Math.min(i, n - 1) * 4, end = i === n ? 1 : 0;
      const x = pose[at] + end * Math.cos(pose[at + 2]), z = pose[at + 1] + end * Math.sin(pose[at + 2]);
      const [bx, by] = project(m, x, 0, z), [, ty] = project(m, x, tall, z);
      x0 = Math.min(x0, bx); x1 = Math.max(x1, bx);
      y0 = Math.min(y0, by); y1 = Math.max(y1, ty);
      low = Math.max(low, by); high = Math.min(high, ty);
    }
    return { x0, x1, y0, y1, low, high };
  };
  let [near, far] = [3.2, 80];
  for (let i = 0; i < 30; i++) {
    plan.whole.far = (near + far) / 2;
    const b = box();
    if (b.x1 - b.x0 > 2 * (pair ? 0.88 : 0.9) || b.y1 - b.y0 > 2 * 0.7) near = plan.whole.far;
    else far = plan.whole.far;
  }
  let b = box();
  plan.whole.x = -(b.x0 + b.x1) / 2;
  plan.whole.y = 0.05 - (b.y0 + b.y1) / 2;
  b = box();
  plan.band = [b.x0, b.low, b.x1 - b.x0, Math.max(0.02, b.high - b.low)];
  return plan;
}

/** `spreads` is what layout() returned: with as many spreads as chapters each stop pulls one open, else every other one. */
export function scoreAccord(o: { items: string; stay: number }, spreads: number): Score {
  const count = accordChapters(o.items).length, pair = spreads >= count;
  const pull: Score['tracks'][string]['keys'] = [], walk: typeof pull = [], near: typeof pull = [{ t: 0, v: 0, e: 'linear' }];
  const marks: Score['marks'] = [];
  let t = 0.36;
  for (let s = 0; s < count; s++) {
    const opens = pair || s % 2 === 0, k = pair ? s : s / 2;
    const move = opens ? Math.max(0.54, 0.84 - 0.1 * s) : 0.5;
    if (opens) pull.push({ t, v: k, e: [0.5, 0, 0.24, 1.05] }, { t: t + move, v: k + 1, e: 'linear' });
    if (s) walk.push({ t: t + (opens ? 0.1 : 0), v: s - 1, e: [0.62, 0, 0.16, 1] }, { t: t + move + 0.06, v: s, e: 'linear' });
    near.push({ t: t + 0.04, v: 0, e: [0.4, 0, 0.5, 1] }, { t: t + move * 0.5, v: 1, e: [0.4, 0, 0.2, 1] }, { t: t + move + 0.08, v: 0.12, e: [0.2, 0.4, 0.6, 1] });
    marks.push({ t: t + move, label: `第 ${s + 1} 章` });
    t += move + 0.08 + o.stay * [1.5, 0.8, 0.6, 0.5][Math.min(s, 3)];
    near.push({ t: t - 0.02, v: 0, e: 'linear' });
  }
  if (!walk.length) walk.push({ t: 0, v: 0 });
  // Shut and turned three quarters, the strip is the closed book of the first frame again: there the tracks start over.
  const land = t + 1.24, hold = land + 1.66, end = hold + 1.12, open = pull[pull.length - 1].v;
  pull.push({ t: end - 0.03, v: open, e: 'hold' }, { t: end - 0.02, v: 0 });
  walk.push({ t: hold, v: count - 1, e: 'hold' }, { t: hold + 0.02, v: 0 });
  marks.push({ t: land, label: '對齊成字' }, { t: hold + 0.78, label: '合攏' });
  return {
    tracks: {
      pull: { label: '拉開', count: 1, unit: '折', keys: pull },
      walk: { label: '鏡頭走位', count: 1, unit: '章', keys: walk },
      near: { label: '鏡頭後退', count: 1, keys: near },
      lift: { label: '鏡頭升高', count: 1, keys: [{ t, v: 0, e: [0.6, 0, 0.16, 1] }, { t: t + 1.12, v: 1, e: 'linear' }, { t: hold + 0.3, v: 1, e: [0.6, 0, 0.2, 1] }, { t: end - 0.04, v: 0 }] },
      turn: { label: '轉身', count: 1, unit: '°', keys: [{ t: t + 0.06, v: 0, e: [0.62, 0, 0.14, 1] }, { t: t + 1.2, v: 178.4, e: [0.2, 0.4, 0.5, 1] }, { t: hold - 0.2, v: 180, e: 'linear' }, { t: hold + 0.36, v: 180, e: [0.55, 0, 0.2, 1] }, { t: end - 0.05, v: 270, e: 'linear' }, { t: end - 0.03, v: 270, e: 'hold' }, { t: end - 0.02, v: 0 }] },
      zig: { label: '折深', count: 1, keys: [{ t: t + 0.02, v: 0, e: [0.5, 0, 0.2, 1.22] }, { t: land, v: 1, e: 'linear' }, { t: end - 0.03, v: 1, e: 'hold' }, { t: end - 0.02, v: 0 }] },
      shut: { label: '推攏', each: 0.028, count: spreads * 2, keys: [{ t: hold, v: 0, e: [0.6, 0, 0.3, 1] }, { t: hold + 0.6, v: 1 }] },
    },
    marks, hold, end,
  };
}

/** Scrolled, a stop takes as much of the way as it needs to be read, however short it is on the clock. */
export function accordPace(share: number, score: Score): number {
  const all = score.tracks.walk.keys.length ? score.tracks : null;
  if (!all) return share;
  // Rest is where the camera does not back off: from the end of one move to the start of the next.
  const near = all.near.keys, last = share >= 1 ? 1 : share;
  const spans: [number, number, number][] = [];
  let t = 0;
  const add = (to: number, weight: number) => { if (to > t) { spans.push([t, to, weight]); t = to; } };
  add(near[1]?.t ?? 0, 0.45);
  for (let k = 1; k + 3 < near.length + 1; k += 4) {
    if (!near[k + 3]) break;
    add(near[k + 2].t, 0.75);
    add(near[k + 3].t, 1.15);
  }
  const turn = all.turn.keys;
  add(turn[1].t + 0.1, 1.3);
  add(score.hold, 1.3);
  // With an exit the score is longer than `hold`; share is of whichever length is played.
  const sum = spans.reduce((a, s) => a + s[2], 0);
  let left = last * sum;
  for (const [a, b, w] of spans) {
    if (left <= w) return (a + (b - a) * (left / w)) / score.hold;
    left -= w;
  }
  return 1;
}
