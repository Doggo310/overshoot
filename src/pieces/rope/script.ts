/**
 * Alphabets for one line. Every letter is a walk over its own strokes, back over a stroke where there is no other way,
 * and comes in and goes out at the foot, as in handwriting: a link up there or half way would pass for a crossbar.
 * Capitals: columns 0..6, rows 0 (foot) to 8 (cap).
 */
const ropeCaps: Record<string, string> = {
  A: '0,0 .8,2.4 5.7,2.4 .8,2.4 3,8 6,0',
  B: '0,0 4,0 5.4,1.1 5.4,3.3 4.2,4.3 .2,4.3 4,4.3 5,5.2 5,7 4,8 0,8 0,0 5.6,0',
  C: '1.3,0 0,1.5 0,6.5 1.3,8 5.2,8 1.3,8 0,6.5 0,1.5 1.3,0 5.2,0',
  D: '0,0 3.6,0 5.4,1.8 5.4,6.2 3.6,8 0,8 0,0 5.4,0',
  E: '0,0 0,4.2 4.2,4.2 0,4.2 0,8 4.8,8 0,8 0,0 4.8,0',
  F: '0,0 0,4.2 4.2,4.2 0,4.2 0,8 4.8,8 0,8 0,-1.6 4.6,-1.6',
  G: '1.3,0 0,1.5 0,6.5 1.3,8 5.4,8 1.3,8 0,6.5 0,1.5 1.3,0 5.6,0 5.6,3.8 3,3.8 5.6,3.8 5.6,0',
  H: '0,0 0,8 0,4.2 5.2,4.2 5.2,8 5.2,0',
  I: '0,0 0,8 0,0',
  J: '1.2,0 0,1.4 0,2.8 0,1.4 1.2,0 3.4,0 4.6,1.4 4.6,8 4.6,0',
  K: '0,0 0,8 0,3.8 5,8 0,3.8 5.2,0',
  L: '0,0 0,8 0,0 4.8,0',
  M: '0,0 0,8 3.4,2.6 6.8,8 6.8,0',
  N: '0,0 0,8 5.4,0 5.4,8 5.4,0',
  O: '0,0 4,0 5.6,1.8 5.6,6.2 4,8 1.6,8 0,6.2 0,1.8 1.6,0 5.6,0',
  P: '0,0 0,8 4,8 5.2,7 5.2,4.7 4,3.7 0,3.7 0,0',
  Q: '0,0 4,0 5.6,1.8 5.6,6.2 4,8 1.6,8 0,6.2 0,1.8 1.6,0 4,0 3.2,2.2 6.4,0',
  R: '0,0 0,8 4,8 5.2,7 5.2,5 4,4 0,4 5.4,0',
  S: '0,0 4,0 5.2,1.2 5.2,3.2 4.2,4.2 1,4.2 0,5.2 0,7 1,8 4.8,8 1,8 0,7 0,5.2 1,4.2 4.2,4.2 5.2,3.2 5.2,0',
  T: '3,0 3,8 0,8 6,8 3,8 3,0',
  U: '0,0 0,8 0,1.4 1.4,0 4,0 5.4,1.4 5.4,8 5.4,0',
  V: '3,0 0,8 3,0 6,8 3,0',
  W: '1.8,0 0,8 1.8,0 4,6 6.2,0 8,8 6.2,0',
  X: '0,0 5.8,8 2.9,4 0,8 5.8,0',
  Y: '3,0 3,3.8 0,8 3,3.8 6,8 3,3.8 3,0',
  Z: '0,0 5.2,8 0,8 5.2,8 0,0 5.2,0',
  0: '0,0 3.2,0 4.6,1.8 4.6,6.2 3.2,8 1.4,8 0,6.2 0,1.8 1.4,0 4.6,0',
  1: '2.8,0 2.8,8 0,6.2 2.8,8 2.8,0',
  2: '0,0 4.8,4.8 4.8,7 3.8,8 1,8 0,6.8 1,8 3.8,8 4.8,7 4.8,4.8 0,0 5,0',
  3: '0,0 3.8,0 5,1.1 5,3.3 3.8,4.3 1.6,4.3 3.8,4.3 4.8,5.3 4.8,7 3.8,8 0,8 3.8,8 4.8,7 4.8,5.3 3.8,4.3 5,3.3 5,0',
  4: '4,0 4,8 0,2.6 6.2,2.6 4,2.6 4,0',
  5: '0,0 3.8,0 5,1.2 5,3.6 3.8,4.8 0,4.8 0,8 4.6,8 0,8 0,4.8 3.8,4.8 5,3.6 5,0',
  6: '0,0 3.8,0 5,1.2 5,3.6 3.8,4.7 0,4.7 0,6.4 1.4,8 4.6,8 1.4,8 0,6.4 0,1.4 1.2,0 5,0',
  7: '1.8,0 5.2,8 0,8 5.2,8 1.8,0',
  8: '1.2,0 3.8,0 5,1.2 5,3 .3,5.2 .3,7 1.3,8 3.7,8 4.7,7 4.7,5.2 0,3 0,1.2 1.2,0 5,0',
  9: '.4,0 3.8,0 5,1.4 5,6.8 3.8,8 1.2,8 0,6.8 0,4.7 1.2,3.6 5,3.6 5,0',
  '.': '.4,0 .4,1 .4,0',
  ',': '.8,0 .2,-1.4 .8,0',
  '-': '0,0 0,3.8 3,3.8 0,3.8 0,0',
  '!': '0,0 0,8 0,0',
};
/**
 * Small letters: script, which has always been one line. The foot of a letter runs on into the next; bowls are full
 * turns round their pegs, so a ring lies on itself at the foot. A colon marks the dot: a peg that carries nothing.
 */
const ropeScript: Record<string, string> = {
  a: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 6.4,0',
  b: '0,0 3.2,8 1,8 1,0 3.8,0 5,1.4 5,3.4 3.8,4.8 1,4.8 1,0 6.2,0',
  c: '0,0 1.4,0 0,1.4 0,3.4 1.4,4.8 4.4,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5.6,0',
  d: '0,0 5.6,0 5.6,8 5.6,4.1 1.8,4.8 .2,3.4 .2,1.4 1.6,0 7,0',
  e: '0,0 4.4,2.6 4.4,3.8 3.4,4.8 1.6,4.8 .4,3.6 .4,1.4 1.8,0 5.4,0',
  f: '0,0 3.4,8 1.2,8 1.2,-3.3 4,-3.3 2,0 4.8,0',
  g: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5,0 5,-3.3 1.8,-3.3 6.6,0',
  h: '0,0 3.2,8 1,8 1,0 2.6,4.8 4.8,4.8 4.8,0 6.4,0',
  i: '0,0 1.6,4.8 1.6,0 3.8,0 :1.6,7.4',
  j: '0,0 2.6,4.8 2.6,-3.3 -.4,-3.3 4.4,0 :2.6,7.4',
  k: '0,0 3.2,8 1,8 1,0 1,2.2 4.6,4.8 1,2.2 4.8,0 6.2,0',
  l: '0,0 3.2,8 1,8 1,0 3.4,0',
  m: '0,0 1.4,4.8 1.4,0 3,4.8 5,4.8 5,0 6.6,4.8 8.6,4.8 8.6,0 10,0',
  n: '0,0 1.4,4.8 1.4,0 3,4.8 5.2,4.8 5.2,0 6.6,0',
  o: '0,0 3.8,0 5.2,1.4 5.2,3.4 3.8,4.8 1.6,4.8 .2,3.4 .2,1.4 1.6,0 6.6,0',
  p: '0,0 3.8,0 5,1.4 5,3.4 3.8,4.8 1.2,4.8 1.2,-3 1.2,0 6.4,0',
  q: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5,0 5,-3 5,0 6.6,0',
  r: '0,0 1.2,0 1.2,4.8 4,4.8 1.2,4.8 1.2,0 4.2,0',
  s: '0,0 2.4,5.4 2.6,3.7 5,2.3 5,.6 .8,.6 4.4,.6 6.4,0',
  t: '0,0 2,0 2,7.4 2,4.8 0,4.8 4.4,4.8 2,4.8 2,0 4.4,0',
  u: '0,0 1,4.8 1,0 4.6,0 4.6,4.8 4.6,0 6.4,0',
  v: '0,0 1,4.8 3,0 5.4,4.8 3,0 6.4,0',
  w: '0,0 1,4.8 1,0 4.4,0 4.4,4.8 4.4,0 7.8,0 7.8,4.8 7.8,0 9.4,0',
  x: '0,0 4.4,4.8 2.2,2.4 .2,4.8 4.4,0 6,0',
  y: '0,0 1,4.8 1,0 4.6,0 4.6,4.8 4.6,-3.3 1.4,-3.3 6.2,0',
  z: '0,0 4.4,4.8 .2,4.8 4.4,4.8 .2,0 5.8,0',
};
/** How wide a column is. */
const ropeColumn = 1.3 / 8;

export interface RopePoint { x: number; y: number }
export interface RopeForm {
  from: string; to: string; cost: number; at: RopePoint[]; wide: number;
  /** As tall as it is wide: not a letter of these alphabets. */
  square?: boolean;
  /** Script: runs on into the next letter without a gap. */
  joined?: boolean;
  /** Pegs that carry nothing: the dot of an i. */
  dots?: RopePoint[];
}
const ropeForms = new Map<string, RopeForm[]>();
/** The way of laying a letter; undefined when the alphabets do not have it. */
export function ropeFormsOf(ch: string): RopeForm[] | undefined {
  const joined = ch in ropeScript, walk = joined ? ropeScript[ch] : ropeCaps[ch.toUpperCase()];
  if (!walk) return undefined;
  let got = ropeForms.get(ch);
  if (!got) {
    const spot = (p: string): RopePoint => { const [x, y] = p.split(',').map(Number); return { x: x * ropeColumn, y: y / 8 }; };
    const all = walk.split(' '), at = all.filter((p) => p[0] !== ':').map(spot), dots = all.filter((p) => p[0] === ':').map((p) => spot(p.slice(1)));
    ropeForms.set(ch, (got = [{ from: 'B', to: 'B', cost: 0, at, dots, joined, wide: Math.max(...at.map((p) => p.x)) }]));
  }
  return got;
}

/** Pick one form for every letter so that the line between them stays level and little is laid twice. */
export function ropeSpell(letters: RopeForm[][]): RopeForm[] {
  let best: Record<string, { cost: number; way: RopeForm[] }> = { '': { cost: 0, way: [] } };
  for (const forms of letters) {
    const next: typeof best = {};
    for (const f of forms) for (const end in best) {
      const cost = best[end].cost + f.cost + (end && end !== f.from ? 6 : 0);
      if (!next[f.to] || cost < next[f.to].cost) next[f.to] = { cost, way: [...best[end].way, f] };
    }
    best = next;
  }
  return Object.values(best).sort((a, b) => a.cost - b.cost)[0].way;
}

/** A place where the rope turns: a peg's middle, and which way the rope goes round it (1 = anticlockwise). */
export interface RopeTurn { x: number; y: number; way: number; r: number }

/** Pegs that hold a walk. Where a stroke is laid twice the two strands keep to the right of each other. */
export function ropePegs(walk: readonly RopePoint[], R: number): RopeTurn[] {
  const at: RopePoint[] = [];
  for (const p of walk) { const q = at[at.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-4) at.push(p); }
  /* cut every leg where another leg ends on it, so that "twice" can be told piece by piece */
  const cut: RopePoint[] = [at[0]];
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1], b = at[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    const on = at.map((p) => ({ p, k: ((p.x - a.x) * dx + (p.y - a.y) * dy) / l, d: Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l }))
      .filter((q) => q.d < 1e-3 && q.k > 1e-3 && q.k < l - 1e-3).sort((p, q) => p.k - q.k);
    for (const q of on) { const last = cut[cut.length - 1]; if (Math.hypot(q.p.x - last.x, q.p.y - last.y) > 1e-3) cut.push(q.p); }
    cut.push(b);
  }
  const n = cut.length, name = (p: RopePoint) => `${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)}`;
  /* only where it runs back: a ring that closes lies on top of itself */
  const legs = new Set<string>(), twice = (i: number) => legs.has(`${name(cut[i + 1])} ${name(cut[i])}`);
  for (let i = 0; i + 1 < n; i++) legs.add(`${name(cut[i])} ${name(cut[i + 1])}`);
  let out: RopeTurn[] = [];
  const meant: number[] = [];
  for (let i = 1; i + 1 < n; i++) {
    const p = cut[i], a = cut[i - 1], b = cut[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const ux = (p.x - a.x) / la, uy = (p.y - a.y) / la, vx = (b.x - p.x) / lb, vy = (b.y - p.y) / lb;
    const cross = ux * vy - uy * vx, dot = ux * vx + uy * vy;
    if (Math.abs(cross) < 1e-3 && dot > 0) continue;
    const oa = twice(i - 1) ? R : 0, ob = twice(i) ? R : 0;
    if (dot < -0.9999) { out.push({ x: p.x - ux * R, y: p.y - uy * R, way: 1, r: R }); meant.push(Math.PI); continue; }
    /* the middle of the peg lies R to the inside of both strands */
    const way = Math.sign(cross), da = way * R - oa, db = way * R - ob;
    let x = p.x + (da * vx - db * ux) / cross, y = p.y + (da * vy - db * uy) / cross;
    /* all but turning back: between the legs that point is miles away, so put the peg just inside the tip */
    if (dot < -0.9 && Math.hypot(x - p.x, y - p.y) > 2.4 * R) { const w = Math.hypot(vx - ux, vy - uy); x = p.x + ((vx - ux) / w) * R; y = p.y + ((vy - uy) / w) * R; }
    /* sharp corners would come out short: up to the line with them */
    if (a.y < p.y - 0.02 && b.y < p.y - 0.02) y = p.y - R;
    if (a.y > p.y + 0.02 && b.y > p.y + 0.02) y = p.y + R;
    out.push({ x, y, way, r: R });
    meant.push(Math.atan2(Math.abs(cross), dot));
  }
  /* two pegs that would all but touch are one */
  for (let i = out.length - 1; i > 0; i--) {
    const a = out[i - 1], b = out[i];
    if (a.way === b.way && Math.hypot(a.x - b.x, a.y - b.y) < R * 0.75 && meant[i] + meant[i - 1] < 5) {
      const y0 = out[i - 2]?.y ?? 0, y1 = out[i + 1]?.y ?? 0, y = (a.y + b.y) / 2;
      out[i - 1] = { x: (a.x + b.x) / 2, y: y > y0 && y > y1 ? Math.max(a.y, b.y) : y < y0 && y < y1 ? Math.min(a.y, b.y) : y, way: a.way, r: R };
      meant[i - 1] += meant[i];
      out.splice(i, 1); meant.splice(i, 1);
    }
  }
  /* strokes shorter than a turn leave pegs in each other's way: a line that would have to run a full circle round one does without it */
  for (let again = true; again && out.length > 1;) {
    again = false;
    const all = [{ ...walk[0], way: 0, r: 0 }, ...out, { ...walk[walk.length - 1], way: 0, r: 0 }], dir = ropeRuns(all);
    for (let i = 0; i < out.length; i++) {
      const turn = ropeTurned(dir[i], dir[i + 1], out[i].way);
      if (turn > meant[i] + 1.9) { out = out.filter((_, k) => k !== i); meant.splice(i, 1); again = true; break; }
    }
  }
  return out;
}

export interface RopeWay { x: number[]; y: number[]; /** arc length */ s: number[]; /** which turn a point lies on, or -1 */ on: number[] }

/** Which way each straight run between two turns goes. */
function ropeRuns(turns: readonly RopeTurn[]): number[] {
  const dir: number[] = [];
  for (let i = 0; i + 1 < turns.length; i++) {
    const a = turns[i], b = turns[i + 1], dx = b.x - a.x, dy = b.y - a.y, k = (a.r * a.way - b.r * b.way) / (Math.hypot(dx, dy) || 1e-6);
    dir.push(Math.atan2(dy, dx) + Math.asin(Math.max(-1, Math.min(1, k))));
  }
  return dir;
}
/** How far a line turns on its way round a peg, 0 to a full circle; a hair the wrong way counts as not at all. */
const ropeTurned = (from: number, to: number, way: number) => { const t = ((((to - from) * way) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return t > 6.1 ? 0 : t; };

/** The shortest line that passes every turn on its proper side: straight runs and arcs, sampled every `step`. */
export function ropeTaut(turns: readonly RopeTurn[], step: number): RopeWay {
  const n = turns.length, dir = ropeRuns(turns), out: RopeWay = { x: [], y: [], s: [], on: [] };
  let total = 0;
  const put = (x: number, y: number, on: number) => {
    const m = out.x.length;
    if (m) total += Math.hypot(x - out.x[m - 1], y - out.y[m - 1]);
    if (m && total === out.s[m - 1]) return;
    out.x.push(x); out.y.push(y); out.s.push(total); out.on.push(on);
  };
  for (let i = 0; i < n; i++) {
    const { x, y, way, r } = turns[i], from = dir[Math.max(0, i - 1)], to = dir[Math.min(n - 2, i)];
    const spot = (d: number) => [x + r * way * Math.sin(d), y - r * way * Math.cos(d)];
    const turn = ropeTurned(from, to, way);
    const [ax, ay] = spot(from);
    const m = out.x.length;
    if (m) {
      const bx = out.x[m - 1], by = out.y[m - 1], c = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / step));
      for (let k = 1; k <= c; k++) put(bx + ((ax - bx) * k) / c, by + ((ay - by) * k) / c, -1);
    } else put(ax, ay, -1);
    const c = Math.ceil((turn * r) / step);
    for (let k = 1; k <= c; k++) { const [px, py] = spot(from + way * turn * (k / c)); put(px, py, i); }
  }
  return out;
}
