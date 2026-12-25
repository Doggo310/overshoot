import { clamp, graphemes, hash, mix, noise1, sampleKeys, stream, type Key, type Score } from '../../core';

/* 35 mm film as it is made, in millimetres. */
export const CONTACT_STRIPS = 6;
export const CONTACT_FRAMES = 5;
/** Film width; strip to strip on the sheet; frame to frame (eight perforations of 4.75). */
export const CONTACT_FILM = 35;
export const CONTACT_ROW = 36.6;
export const CONTACT_STEP = 38;
export const CONTACT_WIDE = CONTACT_FRAMES * CONTACT_STEP;
export const CONTACT_HIGH = CONTACT_STRIPS * CONTACT_ROW - (CONTACT_ROW - CONTACT_FILM);

/** Which picture each frame shows. Runs of the same one, as a roll comes out of a camera. */
const contactRuns = [5, 5, 5, 6, 6, 6, 1, 1, 1, 1, 4, 4, 4, 4, 6, 2, 2, 2, 2, 5, 5, 6, 6, 3, 3, 3, 3, 3, 3, 3];
/** The frames that are kept, one per line of copy. Item n shows picture n. */
export const contactKept = [8, 16, 28, 11];
/** Frames somebody has ruled out before the film begins. */
export const contactOut = [6, 17, 13, 1, 22, 24];

export interface ContactShot {
  /** 0..5 */
  picture: number;
  /** Centre and height of the window on the plate, 0..1. */
  x: number;
  y: number;
  size: number;
  /** The camera was held upright. */
  turned: boolean;
  /** Exposure, in stops off. */
  ev: number;
}
export interface ContactStrip { x: number; y: number; cos: number; sin: number }
export interface ContactPlan { shots: ContactShot[]; strips: ContactStrip[] }

/** Thirty exposures of six subjects: every frame a step to the side of the one before. */
export function contactPlan(seed: number): ContactPlan {
  const shots = contactRuns.map((p, i): ContactShot => {
    if (contactKept.includes(i)) return { picture: p - 1, x: 0.5, y: 0.5, size: 0.94, turned: false, ev: 0 };
    const size = mix(0.74, 0.92, hash(i, seed, 1));
    const room = (1 - size) / 2;
    return {
      picture: p - 1, size, turned: i === 4 || i === 14 || i === 23,
      x: 0.5 + room * (hash(i, seed, 2) * 2 - 1), y: 0.5 + room * (hash(i, seed, 3) * 2 - 1),
      ev: (hash(i, seed, 4) - 0.55) * 1.3,
    };
  });
  const strips = Array.from({ length: CONTACT_STRIPS }, (_, r): ContactStrip => {
    // Laid down by hand: never quite level, never quite flush.
    const a = (hash(r, seed, 5) - 0.5) * 0.0062;
    return { x: (hash(r, seed, 6) - 0.5) * 2.2, y: r * CONTACT_ROW + (hash(r, seed, 7) - 0.5) * 0.5 - (a * CONTACT_WIDE) / 2, cos: Math.cos(a), sin: Math.sin(a) };
  });
  return { shots, strips };
}

/** From the film's own millimetres (along, across) to the sheet's. */
export const contactOnSheet = (s: ContactStrip, a: number, b: number): [number, number] => [s.x + a * s.cos - b * s.sin, s.y + a * s.sin + b * s.cos];

/** The frame under a point of the sheet, or -1. */
export function contactAt(plan: ContactPlan, x: number, y: number): number {
  const r = Math.floor(y / CONTACT_ROW), s = plan.strips[r];
  if (!s) return -1;
  const a = (x - s.x) * s.cos + (y - s.y) * s.sin, c = Math.floor(a / CONTACT_STEP);
  return c >= 0 && c < CONTACT_FRAMES ? r * CONTACT_FRAMES + c : -1;
}

/* 3×3 matrices, row by row. */
export type ContactMat = number[];
export const contactMul = (a: ContactMat, b: ContactMat): ContactMat => Array.from({ length: 9 }, (_, i) => { const r = i - (i % 3), c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
export function contactInvert(m: ContactMat): ContactMat {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  return [A / D, (c * h - b * i) / D, (b * f - c * e) / D, B / D, (a * i - c * g) / D, (c * d - a * f) / D, C / D, (b * g - a * h) / D, (a * e - b * d) / D];
}
/** As WebGL wants it. Scaled so that the last row stays near 1. */
export const contactGl = (m: ContactMat): number[] => { const k = 1 / (m[8] || 1); return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]].map((v) => v * k); };
export const contactMove = (m: ContactMat, x: number, y: number): [number, number] => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };

/** Where the camera is: the point of the sheet in the middle, px per mm there, and how the loupe leans. Angles in radians. */
export interface ContactPose { x: number; y: number; scale: number; tilt: number; pan: number; roll: number }
/** Takes a point of the stage, in px from its middle, to the sheet, in mm. */
export function contactLens(p: ContactPose, focal: number): ContactMat {
  const [ct, st, cp, sp, cr, sr] = [Math.cos(p.tilt), Math.sin(p.tilt), Math.cos(p.pan), Math.sin(p.pan), Math.cos(p.roll), Math.sin(p.roll)];
  const turn = ([x, y, z]: number[]) => { // tilt about the horizontal, then pan about the upright
    const y1 = y * ct - z * st, z1 = y * st + z * ct;
    return [x * cp + z1 * sp, y1, -x * sp + z1 * cp];
  };
  const r = turn([cr, sr, 0]), d = turn([-sr, cr, 0]), f = turn([0, 0, 1]);
  const D = focal / p.scale, ox = p.x - f[0] * D, oy = p.y - f[1] * D, k = f[2] * D;
  return [ox * r[2] + k * r[0], ox * d[2] + k * d[0], (ox * f[2] + k * f[0]) * focal, oy * r[2] + k * r[1], oy * d[2] + k * d[1], (oy * f[2] + k * f[1]) * focal, r[2], d[2], f[2] * focal];
}

export type ContactQuad = number[]; // x, y of the corners: top left, top right, bottom right, bottom left
/** Takes a point of the stage into the unit square that a quad was made from. */
export function contactInto(q: ContactQuad): ContactMat {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return contactInvert([x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1]);
}

/* ---- the grease pencil ---- */
/** A drawn line as a ribbon: x, y | from there to its edge | how far along, which side, how hard. */
export interface ContactStroke {
  at: Float32Array;
  out: Float32Array;
  info: Float32Array;
  length: number;
  /** When the tip passes: pairs of time 0..1 and distance. */
  clock: Key[];
}
/** Points a hand means to pass, turned into the line it draws: it hurries on the straights and slows down to turn. */
export function contactDraw(points: readonly [number, number][], width: number, seed: number, jitter: number): ContactStroke {
  const out: { x: number; y: number; d: number }[] = [];
  const rnd = stream(seed * 13 + 5);
  const phase = rnd() * 40;
  const n = points.length;
  let d = 0;
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, e] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n - 1, i + 2)]];
    const steps = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / (width * 0.55)));
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const u = k / steps, u2 = u * u, u3 = u2 * u;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * u2 + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * u3);
      const x = f(0), y = f(1), last = out[out.length - 1];
      if (last) d += Math.hypot(x - last.x, y - last.y);
      out.push({ x, y, d });
    }
  }
  const at = new Float32Array(out.length * 4), edge = new Float32Array(out.length * 4), info = new Float32Array(out.length * 6);
  const speed: number[] = [];
  out.forEach((p, i) => {
    const q = out[Math.max(0, i - 2)], r = out[Math.min(out.length - 1, i + 2)], l = Math.hypot(r.x - q.x, r.y - q.y) || 1;
    const nx = -(r.y - q.y) / l, ny = (r.x - q.x) / l;
    const bend = Math.abs((p.x - q.x) * (r.y - p.y) - (p.y - q.y) * (r.x - p.x)) / (Math.hypot(p.x - q.x, p.y - q.y) * Math.hypot(r.x - p.x, r.y - p.y) || 1);
    const rest = d - p.d;
    speed.push(0.35 + clamp(p.d / (width * 9)) * 0.9 + 0.7 * (1 - clamp(bend * 1.4)));
    const wob = noise1(p.d / (width * 5) + phase, 3) * jitter + noise1(p.d / (width * 1.6) + phase, 7) * jitter * 0.3;
    // Sets down hard, thins on the straights, lifts off at the end.
    const push = clamp(0.8 + 0.25 * noise1(p.d / (width * 7) + phase, 11) + 0.22 * clamp(bend * 2) + 0.2 * clamp(1 - p.d / (width * 3)) - 0.55 * clamp(1 - rest / (width * 7)));
    const half = (width / 2) * (0.62 + 0.46 * push);
    at.set([p.x + nx * wob, p.y + ny * wob, p.x + nx * wob, p.y + ny * wob], i * 4);
    edge.set([nx * half, ny * half, -nx * half, -ny * half], i * 4);
    info.set([p.d, 1, push, p.d, -1, push], i * 6);
  });
  let sum = 0;
  const when = out.map((p, i) => (i ? (sum += (p.d - out[i - 1].d) / speed[i]) : 0));
  return { at, out: edge, info, length: d, clock: out.map((p, i) => ({ t: when[i] / sum, v: p.d })) };
}
export const contactReach = (s: ContactStroke, u: number) => (u >= 1 ? 1e6 : sampleKeys(s.clock, u));

/** A rough rectangle round a frame of 36 by 24, from the top left; the ends miss each other. */
export function contactBox(width: number, seed: number): ContactStroke {
  const r = stream(seed * 71 + 3), j = (v: number, a: number) => v + (r() - 0.5) * a;
  const [l, t, R, b] = [-1.1, -1, 37.1, 25];
  return contactDraw([
    [j(l + 1.2, 1.5), j(t - 1.5, 0.8)], [j(12, 3), j(t - 0.2, 0.9)], [j(27, 3), j(t + 0.1, 0.9)], [j(R - 1.6, 0.8), j(t - 0.2, 0.7)], [j(R + 0.4, 0.4), j(t + 1.6, 0.7)],
    [j(R - 0.1, 0.8), j(12, 2)], [j(R + 0.3, 0.6), j(b - 1.7, 0.6)], [j(R - 1.5, 0.6), j(b + 0.4, 0.5)],
    [j(23, 3), j(b, 0.9)], [j(9, 3), j(b + 0.2, 0.9)], [j(l + 1.5, 0.6), j(b, 0.5)], [j(l - 0.3, 0.4), j(b - 1.6, 0.6)],
    [j(l + 0.1, 0.8), j(12, 2)], [j(l - 0.1, 0.5), j(3, 1)], [j(l + 0.8, 0.6), j(t - 2.6, 0.6)],
  ], width, seed, 0.28);
}
/** Two quick strokes over a frame. */
export function contactCross(width: number, seed: number): [ContactStroke, ContactStroke] {
  const r = stream(seed * 37 + 9), j = (v: number, a: number) => v + (r() - 0.5) * a;
  return [
    contactDraw([[j(3.5, 4), j(2, 3)], [j(13, 4), j(8, 2)], [j(24, 4), j(16, 2)], [j(33.5, 4), j(22.5, 3)]], width, seed, 0.22),
    contactDraw([[j(32.5, 4), j(1.5, 3)], [j(22, 4), j(8.5, 2)], [j(13, 4), j(15.5, 2)], [j(2.5, 4), j(23, 3)]], width, seed + 50, 0.22),
  ];
}
/** A ring round a number `w` by `h`, once round and a bit. */
export function contactRing(w: number, h: number, width: number, seed: number): ContactStroke {
  const r = stream(seed * 53 + 1), pts: [number, number][] = [];
  for (let i = 0; i <= 11; i++) {
    const a = -2.1 - (i / 10) * Math.PI * 2, k = 1 + (i - 5) * 0.012 + (r() - 0.5) * 0.05;
    pts.push([Math.cos(a) * w * k, Math.sin(a) * h * k]);
  }
  return contactDraw(pts, width, seed, width * 0.1);
}

/* ---- words ---- */
export interface ContactItem { name: string; text: string }
export const contactItems = (source: string): ContactItem[] => {
  const all = source.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, contactKept.length).map((l) => {
    const cut = l.search(/[|｜]/);
    return cut < 0 ? { name: l, text: '' } : { name: l.slice(0, cut).trim(), text: l.slice(cut + 1).trim() };
  });
  return all.length ? all : [{ name: '', text: '' }];
};

/* ---- timing ---- */
/** The whole sheet, then for every line of copy: along the film, stop, mark, open, read, back. */
export function contactScore(items: readonly ContactItem[]): Score {
  const near: Key[] = [], x: Key[] = [], y: Key[] = [], lean: Key[] = [], pencil: Key[] = [], grow: Key[] = [], open: Key[] = [];
  const marks: Score['marks'] = [];
  const hard = [0.55, 0, 0.2, 1] as const; // film in a hand: drawn, then stopped
  const col = (n: number) => contactKept[n] % CONTACT_FRAMES, row = (n: number) => Math.floor(contactKept[n] / CONTACT_FRAMES);
  let t = 0.36;
  near.push({ t, v: 0, e: [0.62, 0, 0.16, 1] }, { t: t + 0.66, v: 1 });
  x.push({ t: 0, v: 0.35, e: 'hold' });
  y.push({ t: 0, v: row(0), e: 'hold' });
  lean.push({ t: t + 0.04, v: 0, e: [0.5, 0, 0.2, 1] }, { t: t + 0.56, v: 1, e: 'hold' });
  items.forEach((item, n) => {
    const to = col(n);
    if (!n) t += 0.45;
    else {
      // Across the strips first, then along the next one.
      const from = to > 2 ? 0.25 : 3.9;
      y.push({ t: t - 0.12, v: row(n - 1), e: [0.6, 0, 0.2, 1] }, { t: t + 0.24, v: row(n), e: 'hold' });
      x.push({ t: t - 0.08, v: col(n - 1), e: [0.5, 0, 0.3, 1] }, { t: t + 0.22, v: from, e: 'hold' });
      lean.push({ t: t - 0.1, v: 0, e: [0.4, 0, 0.3, 1] }, { t: t + 0.2, v: 0.8, e: 'hold' });
      t += 0.21;
    }
    const dir = to > 2 ? 1 : -1, stop = t + (n ? 0.4 : 0.5);
    x.push({ t, v: x[x.length - 1].v, e: hard }, { t: stop, v: to + 0.055 * dir, e: [0.4, 0, 0.3, 1] }, { t: stop + 0.13, v: to, e: 'hold' });
    lean.push({ t: stop - 0.2, v: lean[lean.length - 1].v, e: [0.5, 0, 0.2, 1] }, { t: stop + 0.2, v: 0.3, e: 'hold' });
    const mark = stop + (n ? 0.12 : 0.17);
    pencil.push({ t: mark, v: n * 2, e: 'linear' }, { t: mark + 0.35, v: n * 2 + 1, e: 'hold' });
    marks.push({ t: mark, label: '圈選' });
    const up = mark + 0.38, full = up + (n ? 0.42 : 0.47);
    grow.push({ t: up, v: 0, e: [0.66, 0, 0.14, 1] }, { t: full, v: 1, e: 'hold' });
    lean.push({ t: up, v: 0.3, e: [0.5, 0, 0.3, 1] }, { t: full, v: 0, e: 'hold' });
    const side = full + 0.03, set = side + 0.3;
    open.push({ t: side, v: 0, e: [0.6, 0, 0.12, 1] }, { t: set, v: 1, e: 'hold' });
    pencil.push({ t: set + 0.06, v: n * 2 + 1, e: 'linear' }, { t: set + 0.3, v: n * 2 + 2, e: 'hold' });
    // Longer words, longer rest.
    const letters = graphemes(item.name + item.text).length;
    const read = n ? clamp(0.55 + letters * 0.004, 0.6, 2) : clamp(1.2 + letters * 0.004, 1.2, 3);
    const shut = set + read;
    open.push({ t: shut, v: 1, e: [0.6, 0, 0.3, 1] }, { t: shut + 0.22, v: 0, e: 'hold' });
    const last = n === items.length - 1, down = shut + 0.2, home = down + (last ? 0.56 : 0.36);
    grow.push({ t: down, v: 1, e: last ? [0.6, 0, 0.1, 1] : [0.5, 0, 0.2, 1] }, { t: home, v: 0, e: 'hold' });
    marks.push({ t: full, label: '放大' }, { t: home, label: '回到樣張' });
    if (last) near.push({ t: down - 0.02, v: 1, e: [0.6, 0, 0.12, 1] }, { t: home, v: 0, e: 'hold' });
    t = home;
  });
  const hold = t + 0.26;
  marks.push({ t: hold, label: '抽掉膠片' });
  return {
    tracks: {
      near: { label: '靠近', count: 1, keys: near },
      x: { label: '沿片移動', count: 1, unit: '格', keys: x },
      y: { label: '換條', count: 1, unit: '條', keys: y },
      lean: { label: '放大鏡傾斜', count: 1, keys: lean },
      pencil: { label: '紅筆', count: 1, unit: '筆', keys: pencil },
      grow: { label: '放大成頁', count: 1, keys: grow },
      open: { label: '讓出文字', count: 1, keys: open },
      peel: { label: '抽掉膠片', count: 1, keys: [{ t: hold + 0.05, v: 0, e: [0.7, 0, 0.5, 1] }, { t: hold + 0.44, v: 1 }] },
    },
    hold,
    end: hold + 0.5,
    marks,
  };
}

/** Reading along with the scroll bar: the standing pictures get three fifths of the way, the moves the rest. */
export function contactPace(share: number, score: Score): number {
  const cuts = new Set([0, score.hold]);
  const busy: [number, number][] = [];
  for (const k in score.tracks) {
    const keys = score.tracks[k].keys;
    for (let i = 1; i < keys.length; i++) if (keys[i].v !== keys[i - 1].v && keys[i].t <= score.hold) { busy.push([keys[i - 1].t, keys[i].t]); cuts.add(keys[i - 1].t); cuts.add(keys[i].t); }
  }
  const at = [...cuts].sort((a, b) => a - b);
  const parts = at.slice(1).map((b, i) => { const a = at[i], m = (a + b) / 2; return { a, b, moves: busy.some(([p, q]) => m > p && m < q), way: 0 }; });
  let [rest, move] = [0, 0];
  // Moments too short to count as a rest go with the moves; every real one gets a decent stretch.
  for (const p of parts) { const l = p.b - p.a; p.moves ||= l < 0.045; p.way = p.moves ? l : 0.25 + Math.min(l, 1.6); if (p.moves) move += l; else rest += p.way; }
  let left = share;
  for (const p of parts) {
    const way = p.moves ? (0.4 * p.way) / (move || 1) : (0.6 * p.way) / (rest || 1);
    if (left <= way || p === parts[parts.length - 1]) return (p.a + (p.b - p.a) * clamp(left / (way || 1))) / score.hold;
    left -= way;
  }
  return 1;
}
