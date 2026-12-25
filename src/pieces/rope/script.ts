/**
 * An alphabet for one line. Every letter is a walk over its own strokes: in at the top or at the bottom, out at the
 * top or at the bottom, back over a stroke where there is no other way. Columns 0..6, rows 0 (foot) to 8 (cap).
 */
const ropeWalks: Record<string, string> = {
  A: 'TT 3,8 0,0 .9,2.4 5.1,2.4 6,0 3,8|BB+ 0,0 .9,2.4 5.1,2.4 .9,2.4 3,8 5.1,2.4 6,0',
  B: 'TT 0,8 0,0 5,0 5,4.2 0,4.2 5,4.2 5,8 0,8 5,8|BB 0,0 0,8 5,8 5,4.2 0,4.2 5,4.2 5,0 0,0 5,0',
  C: 'TB 0,8 5,8 0,8 0,0 5,0|BT 0,0 5,0 0,0 0,8 5,8|TT 0,8 0,0 5,0 0,0 0,8 5,8|BB 0,0 0,8 5,8 0,8 0,0 5,0',
  D: 'TT 0,8 0,0 3.4,0 5.4,2 5.4,6 3.4,8 0,8 5,8|BB 0,0 0,8 3.4,8 5.4,6 5.4,2 3.4,0 0,0 5,0',
  E: 'TB 0,8 4.6,8 0,8 0,4 4,4 0,4 0,0 4.6,0|BT 0,0 4.6,0 0,0 0,4 4,4 0,4 0,8 4.6,8|TT 0,8 0,4 4,4 0,4 0,0 4.6,0 0,0 0,4 0,8 4.6,8|BB 0,0 0,4 4,4 0,4 0,8 4.6,8 0,8 0,4 0,0 4.6,0',
  F: 'TT 0,8 0,0 0,4 4,4 0,4 0,8 4.6,8|BT 0,0 0,4 4,4 0,4 0,8 4.6,8|BB+ 0,0 0,8 4.6,8 0,8 0,4 4,4 0,4 0,0',
  G: 'TB 0,8 5.6,8 0,8 0,0 5.6,0 5.6,3.8 2.2,3.8 5.6,3.8 5.6,0|BT 0,0 5.6,0 5.6,3.8 2.2,3.8 5.6,3.8 5.6,0 0,0 0,8 5.6,8|TT 0,8 0,0 5.6,0 5.6,3.8 2.2,3.8 5.6,3.8 5.6,0 0,0 0,8 5.6,8|BB 0,0 0,8 5.6,8 0,8 0,0 5.6,0 5.6,3.8 2.2,3.8 5.6,3.8 5.6,0',
  H: 'TT 0,8 0,4.1 0,0 0,4.1 5,4.1 5,0 5,8|BB 0,0 0,8 0,4.1 5,4.1 5,8 5,0|BT 0,0 0,8 0,4.1 5,4.1 5,0 5,8|TB 0,8 0,0 0,4.1 5,4.1 5,8 5,0',
  I: 'BT 0,0 0,8|TB 0,8 0,0|BB 0,0 0,8 0,0|TT+ 0,8 0,0 0,8',
  J: 'BT 0,0 0,2.4 0,0 4,0 4,8|TT 4,8 4,0 0,0 0,2.4 0,0 4,0 4,8|BB 0,0 0,2.4 0,0 4,0 4,8 4,0',
  K: 'TT 0,8 0,0 0,4 5,0 0,4 5,8|BB 0,0 0,8 0,4 5,8 0,4 5,0|BT 0,0 0,8 0,4 5,0 0,4 5,8|TB 0,8 0,0 0,4 5,8 0,4 5,0',
  L: 'TB 0,8 0,0 4.4,0|BB 0,0 0,8 0,0 4.4,0|TT++ 0,8 0,0 4.4,0 0,0 0,8|BT++ 0,0 4.4,0 0,0 0,8',
  M: 'BB 0,0 0,8 3.3,2.6 6.6,8 6.6,0|TT 0,8 0,0 0,8 3.3,2.6 6.6,8 6.6,0 6.6,8|BT 0,0 0,8 3.3,2.6 6.6,8 6.6,0 6.6,8|TB 0,8 0,0 0,8 3.3,2.6 6.6,8 6.6,0',
  N: 'BT 0,0 0,8 5.2,0 5.2,8|TT 0,8 0,0 0,8 5.2,0 5.2,8|BB 0,0 0,8 5.2,0 5.2,8 5.2,0|TB 0,8 0,0 0,8 5.2,0 5.2,8 5.2,0',
  O: 'TT 0,8 0,0 5.2,0 5.2,8 0,8 5.2,8|BB 0,0 0,8 5.2,8 5.2,0 0,0 5.2,0',
  P: 'TT 0,8 0,0 0,3.6 5,3.6 5,8 0,8 5,8|BB+ 0,0 0,8 5,8 5,3.6 0,3.6 0,0',
  Q: 'TT 0,8 0,0 4,0 6.4,-1.2 5.2,1 5.2,8 0,8 5.2,8|BB 0,0 0,8 5.2,8 5.2,1 6.4,-1.2 4,0 0,0 5.2,0',
  R: 'BB 0,0 0,8 5,8 5,4 0,4 5.2,0|TT 0,8 0,0 0,4 5.2,0 0,4 5,4 5,8 0,8 5,8|BT 0,0 0,4 5.2,0 0,4 5,4 5,8 0,8 5,8|TB 0,8 0,0 0,8 5,8 5,4 0,4 5.2,0',
  S: 'BT 0,0 5,0 5,4 0,4 0,8 5,8|TB 0,8 5,8 0,8 0,4 5,4 5,0 0,0 5,0|TT 0,8 0,4 5,4 5,0 0,0 5,0 5,4 0,4 0,8 5,8|BB 0,0 5,0 5,4 0,4 0,8 5,8 0,8 0,4 5,4 5,0',
  T: 'TT 0,8 3,8 3,0 3,8 6,8|TB+ 0,8 6,8 3,8 3,0|BT+ 3,0 3,8 0,8 6,8|BB++ 3,0 3,8 6,8 0,8 3,8 3,0',
  U: 'TT 0,8 0,0 5.2,0 5.2,8|BB 0,0 0,8 0,0 5.2,0 5.2,8 5.2,0|BT 0,0 0,8 0,0 5.2,0 5.2,8|TB 0,8 0,0 5.2,0 5.2,8 5.2,0',
  V: 'TT 0,8 3,0 6,8|BB+ 3,0 0,8 3,0 6,8 3,0|BT+ 3,0 0,8 3,0 6,8|TB+ 0,8 3,0 6,8 3,0',
  W: 'TT 0,8 1.6,0 3.8,6 6,0 7.6,8|BB+ 1.6,0 0,8 1.6,0 3.8,6 6,0 7.6,8 6,0|BT+ 1.6,0 0,8 1.6,0 3.8,6 6,0 7.6,8|TB+ 0,8 1.6,0 3.8,6 6,0 7.6,8 6,0',
  X: 'TT 0,8 2.8,4 0,0 2.8,4 5.6,0 2.8,4 5.6,8|BB 0,0 2.8,4 0,8 2.8,4 5.6,8 2.8,4 5.6,0|TB 0,8 2.8,4 0,0 5.6,8 2.8,4 5.6,0|BT 0,0 2.8,4 0,8 5.6,0 2.8,4 5.6,8',
  Y: 'TT 0,8 3,3.8 3,0 3,3.8 6,8|BT+ 3,0 3,3.8 0,8 3,3.8 6,8|TB+ 0,8 3,3.8 6,8 3,3.8 3,0|BB++ 3,0 3,3.8 0,8 3,3.8 6,8 3,3.8 3,0',
  Z: 'TB 0,8 5,8 0,0 5,0|BT 0,0 5,0 0,0 5,8 0,8 5,8|TT 0,8 5,8 0,0 5,0 0,0 5,8|BB 0,0 5,8 0,8 5,8 0,0 5,0',
  0: 'TT 0,8 0,0 4.6,0 4.6,8 0,8 4.6,8|BB 0,0 0,8 4.6,8 4.6,0 0,0 4.6,0',
  1: 'BT 1.6,0 1.6,8 0,6.4 1.6,8|TB 0,6.4 1.6,8 1.6,0|BB 1.6,0 1.6,8 0,6.4 1.6,8 1.6,0',
  2: 'TB 0,8 5,8 5,4 0,4 0,0 5,0|TT 0,8 5,8 5,4 0,4 0,0 5,0 0,0 0,4 5,4 5,8|BT 0,0 5,0 0,0 0,4 5,4 5,8 0,8 5,8|BB 0,0 0,4 5,4 5,8 0,8 5,8 5,4 0,4 0,0 5,0',
  3: 'TB 0,8 5,8 5,4 1,4 5,4 5,0 0,0 5,0|BT 0,0 5,0 5,4 1,4 5,4 5,8 0,8 5,8|TT 0,8 5,8 5,4 1,4 5,4 5,0 0,0 5,0 5,8|BB 0,0 5,0 5,4 1,4 5,4 5,8 0,8 5,8 5,0',
  4: 'TT 0,8 0,3 5,3 5,0 5,8|TB 0,8 0,3 5,3 5,8 5,0|BB+ 5,0 5,3 0,3 0,8 0,3 5,3 5,8 5,0|BT+ 5,0 5,3 0,3 0,8 0,3 5,3 5,8',
  5: 'TB 0,8 5,8 0,8 0,4.6 5,4.6 5,0 0,0 5,0|BT 0,0 5,0 5,4.6 0,4.6 0,8 5,8|TT 0,8 0,4.6 5,4.6 5,0 0,0 5,0 5,4.6 0,4.6 0,8 5,8|BB 0,0 5,0 5,4.6 0,4.6 0,8 5,8 0,8 0,4.6 5,4.6 5,0',
  6: 'TB 0,8 5,8 0,8 0,4.4 5,4.4 5,0 0,0 0,4.4 0,0 5,0|BB 0,0 0,8 5,8 0,8 0,4.4 5,4.4 5,0 0,0 5,0|BT 0,0 5,0 5,4.4 0,4.4 0,0 0,8 5,8|TT 0,8 0,0 5,0 5,4.4 0,4.4 0,8 5,8',
  7: 'TT 0,8 5,8 1.6,0 5,8|TB+ 0,8 5,8 1.6,0|BB+ 1.6,0 5,8 0,8 5,8 1.6,0|BT+ 1.6,0 5,8 0,8 5,8',
  8: 'TT 0,8 0,4.2 0,0 5,0 5,4.2 0,4.2 5,4.2 5,8 0,8 5,8|BB 0,0 0,4.2 0,8 5,8 5,4.2 0,4.2 5,4.2 5,0 0,0 5,0',
  '.': 'BB .4,0 .4,1 .4,0',
  ',': 'BB .8,0 .2,-1.4 .8,0',
  9: 'BT 0,0 5,0 5,8 5,3.6 0,3.6 0,8 5,8|TT 0,8 0,3.6 5,3.6 5,0 0,0 5,0 5,8 0,8 5,8|TB 0,8 5,8 5,3.6 0,3.6 0,8 5,8 5,0|BB 0,0 5,0 5,3.6 0,3.6 0,8 5,8 5,0',
};

export interface RopePoint { x: number; y: number }
export interface RopeForm { from: string; to: string; cost: number; at: RopePoint[]; wide: number; /** as tall as it is wide: not a letter of this alphabet */ square?: boolean }
const ropeForms = new Map<string, RopeForm[]>();
/** The ways of laying a letter; undefined when the alphabet does not have it. */
export function ropeFormsOf(ch: string): RopeForm[] | undefined {
  const key = ch.toUpperCase(), walks = ropeWalks[key];
  if (!walks) return undefined;
  let got = ropeForms.get(key);
  if (!got) {
    got = walks.split('|').map((w) => {
      const [head, ...rest] = w.split(' ');
      const at = rest.map((p) => { const [x, y] = p.split(',').map(Number); return { x: x / 8, y: y / 8 }; });
      let length = 0;
      for (let i = 1; i < at.length; i++) length += Math.hypot(at[i].x - at[i - 1].x, at[i].y - at[i - 1].y);
      return { from: head[0], to: head[1], cost: length + 2.5 * (head.length - 2), at, wide: Math.max(...at.map((p) => p.x)) };
    });
    ropeForms.set(key, got);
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
  const count = new Map<string, number>(), key = (i: number) => [name(cut[i]), name(cut[i + 1])].sort().join(' ');
  for (let i = 0; i + 1 < n; i++) count.set(key(i), (count.get(key(i)) ?? 0) + 1);
  let out: RopeTurn[] = [];
  const meant: number[] = [];
  for (let i = 1; i + 1 < n; i++) {
    const p = cut[i], a = cut[i - 1], b = cut[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const ux = (p.x - a.x) / la, uy = (p.y - a.y) / la, vx = (b.x - p.x) / lb, vy = (b.y - p.y) / lb;
    const cross = ux * vy - uy * vx, dot = ux * vx + uy * vy;
    if (Math.abs(cross) < 1e-3 && dot > 0) continue;
    const oa = count.get(key(i - 1))! > 1 ? R : 0, ob = count.get(key(i))! > 1 ? R : 0;
    if (dot < -0.9999) { out.push({ x: p.x - ux * R, y: p.y - uy * R, way: 1, r: R }); meant.push(Math.PI); continue; }
    /* the middle of the peg lies R to the inside of both strands */
    const way = Math.sign(cross), da = way * R - oa, db = way * R - ob;
    const x = p.x + (da * vx - db * ux) / cross;
    let y = p.y + (da * vy - db * uy) / cross;
    /* sharp corners would come out short: up to the line with them */
    if (a.y < p.y - 0.02 && b.y < p.y - 0.02) y = p.y - R;
    if (a.y > p.y + 0.02 && b.y > p.y + 0.02) y = p.y + R;
    out.push({ x, y, way, r: R });
    meant.push(Math.atan2(Math.abs(cross), dot));
  }
  /* two pegs that would all but touch are one */
  for (let i = out.length - 1; i > 0; i--) {
    const a = out[i - 1], b = out[i];
    if (a.way === b.way && Math.hypot(a.x - b.x, a.y - b.y) < R * 0.75 && meant[i] + meant[i - 1] < 3.6) {
      out[i - 1] = { x: (a.x + b.x) / 2, y: a.way < 0 ? Math.max(a.y, b.y) : Math.min(a.y, b.y), way: a.way, r: R };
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
