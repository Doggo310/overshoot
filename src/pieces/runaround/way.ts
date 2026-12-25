import { at, clamp, sampleKeys, type InputTrack, type Key, type Score } from '../../core';

/** Where the ball is and what it does to the page at one moment, before a hand gets hold of it. Stage px. */
export interface RunaroundBall {
  x: number;
  y: number;
  turn: number;
  wear: number;
  /** Line it stands on: 0 where it begins, 1 half way, 2 the headline. */
  floor: number;
  /** How far that line gives, px, and which way it leans. */
  sag: number;
  lean: number;
  /** Spreads scrolled past. */
  page: number;
}

/** The film. Times are seconds; `pages` more spreads of text put a turn of the page and time to read before the fall. */
export function runaroundScore(pages: number): Score {
  const page: Key[] = [{ t: 0, v: 0 }];
  let d = 0;
  for (let i = 1; i < pages - 1; i++) {
    page.push({ t: d + 1.6, v: i - 1, e: [0.6, 0, 0.2, 1] }, { t: d + 2.5, v: i });
    d += 2.5;
  }
  if (pages > 1) page.push({ t: d + 0.85, v: pages - 2, e: [0.5, 0, 0.3, 1] }, { t: d + 1.75, v: pages - 1 });
  const k = (t: number, v: number, e?: Key['e']): Key => ({ t: d + t, v, e });
  const hold = d + 6.7, out = 6.7, last = pages - 1;
  if (pages > 1) page.push(k(out + 0.56, last, 'hold'), k(out + 0.57, 0));
  return {
    tracks: {
      across: { label: '左右', unit: '站', count: 1, keys: [k(0, 0), k(0.98, 0, [0.5, 0, 0.75, 0.6]), k(1.62, 0.72, [0.3, 0.3, 0.6, 0.85]), k(2.02, 0.95, [0.3, 0.5, 0.5, 1]), k(2.5, 1), k(3.42, 1, [0.62, 0, 0.42, 1]), k(4.62, 2), k(out + 0.55, 2, 'hold'), k(out + 0.56, 3)] },
      drop: { label: '落下', unit: '層', count: 1, keys: [k(0, 0), k(1.12, 0, [0.4, 0, 0.72, 0.42]), k(1.62, 1), k(4.2, 1, [0.4, 0, 0.7, 0.4]), k(4.6, 2), k(out + 0.08, 2, [0.45, 0, 0.75, 0.45]), k(out + 0.55, 3, 'hold'), k(out + 0.56, 3.5, [0.3, 0.2, 0.7, 0.5]), k(out + 0.98, 4)] },
      bounce: { label: '彈起', unit: '倍球徑', count: 1, keys: [k(1.62, 0, [0.33, 0.67, 0.67, 1]), k(1.81, 0.2, [0.33, 0, 0.67, 0.33]), k(2, 0, [0.33, 0.67, 0.67, 1]), k(2.08, 0.035, [0.33, 0, 0.67, 0.33]), k(2.16, 0), k(4.6, 0, [0.33, 0.67, 0.67, 1]), k(4.7, 0.05, [0.33, 0, 0.67, 0.33]), k(4.8, 0), k(out + 0.98, 0, [0.33, 0.67, 0.67, 1]), k(out + 1.1, 0.09, [0.33, 0, 0.67, 0.33]), k(out + 1.22, 0)] },
      sag: { label: '行被壓彎', unit: 'em', count: 1, keys: [k(0, 0.22), k(0.8, 0.22, [0.5, 0, 0.4, 1]), k(1.1, 0.62, [0.3, 0, 0.3, 1]), k(1.24, 0), k(1.62, 0, [0.1, 0.7, 0.4, 1]), k(1.67, 1.05, [0.3, 0, 0.3, 1]), k(1.83, -0.22, [0.4, 0, 0.6, 1]), k(1.98, 0, [0.1, 0.7, 0.4, 1]), k(2.03, 0.55, [0.4, 0, 0.3, 1]), k(2.3, 0.22), k(4.18, 0.22, [0.3, 0, 0.3, 1]), k(4.32, 0), k(4.6, 0, [0.1, 0.7, 0.4, 1]), k(4.65, 0.9, [0.3, 0, 0.3, 1]), k(4.8, -0.16, [0.4, 0, 0.4, 1]), k(4.98, 0.05, [0.4, 0, 0.4, 1]), k(5.12, 0), k(out - 0.22, 0, [0.5, 0, 0.4, 1]), k(out + 0.06, 0.6, [0.3, 0, 0.3, 1]), k(out + 0.22, 0), k(out + 0.98, 0, [0.1, 0.7, 0.4, 1]), k(out + 1.03, 0.85, [0.3, 0, 0.3, 1]), k(out + 1.2, 0, [0.4, 0, 0.4, 1]), k(out + 1.38, 0.22)] },
      lean: { label: '行傾斜', unit: 'em', count: 1, keys: [k(0.82, 0, [0.5, 0, 0.5, 1]), k(1.12, -0.7, [0.3, 0, 0.3, 1]), k(1.3, 0), k(3.1, 0, [0.5, 0, 0.4, 1]), k(3.44, 0.8, [0.4, 0, 0.6, 1]), k(4.1, 0)] },
      wear: { label: '磨圓', unit: '', count: 1, keys: [k(1.6, 0, [0.2, 0.6, 0.4, 1]), k(1.7, 0.34), k(1.98, 0.34, [0.2, 0.6, 0.4, 1]), k(2.08, 0.5), k(3.5, 0.5, [0.4, 0, 0.6, 1]), k(4.58, 0.93), k(4.64, 1), k(out + 0.55, 1, 'hold'), k(out + 0.56, 0)] },
      page: { label: '翻頁', unit: '屏', count: 1, keys: page },
    },
    marks: [{ t: d + 1.62, label: '撞上一行' }, { t: d + 3.42, label: '滾' }, { t: d + 4.6, label: '成為句點' }, { t: d + out + 0.98, label: '新的石頭' }],
    hold,
    end: d + out + 1.45,
  };
}

/**
 * For scrolling: moments in which nothing moves get their own share of the way, the rest is dealt out by how long it takes.
 * Read from the keys, so an edited score keeps its rests.
 */
export function runaroundPace(share: number, score: Score): number {
  let way = runaroundWays.get(score);
  if (!way) {
    const end = score.hold, busy: [number, number][] = [];
    for (const { keys } of Object.values(score.tracks)) keys.forEach((a, i) => { const b = keys[i + 1]; if (b && b.v !== a.v && a.t < end) busy.push([a.t, Math.min(b.t, end)]); });
    busy.sort((a, b) => a[0] - b[0]);
    const parts: { from: number; to: number; rest: boolean }[] = [];
    let t = 0;
    for (const [a, b] of busy) {
      if (a > t + 0.12) parts.push({ from: t, to: a, rest: true });
      if (b > t) { const l = parts[parts.length - 1], from = a > t + 0.12 ? a : t; if (l && !l.rest) l.to = b; else parts.push({ from, to: b, rest: false }); t = b; }
    }
    if (end > t) parts.push({ from: t, to: end, rest: true });
    const turned = Math.max(1, ...score.tracks.page.keys.map((k) => k.v + 1));
    const size = (p: { from: number; to: number; rest: boolean }) => (p.rest ? Math.sqrt(p.to - p.from) : p.to - p.from);
    const sum = (rest: boolean) => parts.reduce((s, p) => s + (p.rest === rest ? size(p) : 0), 0) || 1;
    const rests = sum(true), moves = sum(false), calm = parts.some((p) => p.rest) ? (turned > 1 ? 0.52 : 0.6) : 0;
    let s = 0;
    const keys: Key[] = [{ t: 0, v: 0 }];
    for (const p of parts) keys.push({ t: (s += p.rest ? (size(p) / rests) * calm : (size(p) / moves) * (1 - calm)), v: p.to });
    runaroundWays.set(score, (way = keys));
  }
  return clamp(sampleKeys(way, share) / Math.max(score.hold, 1e-6));
}
const runaroundWays = new WeakMap<Score, Key[]>();

/** The places the page offers the ball: worked out by the layout. */
export interface RunaroundStations { x: [number, number, number]; floor: [number, number, number]; r: number; height: number }

export function runaroundBall(score: Score, t: number, s: RunaroundStations, em: number, reach: (turn: number, wear: number) => number): RunaroundBall {
  const mix = (a: number, b: number, p: number) => a + (b - a) * p;
  const v = at(score, 'across', t), d = at(score, 'drop', t);
  const x = v <= 1 ? mix(s.x[0], s.x[1], v) : v <= 2 ? mix(s.x[1], s.x[2], v - 1) : s.x[0];
  const wear = at(score, 'wear', t), away = s.height + s.r * 3;
  // It turns as it rolls: exactly as far as it has come, and it is upright when it has arrived.
  const turn = (x - s.x[2]) / s.r + (d > 3.2 ? (d - 4) * 1.7 : 0);
  const line = d <= 1 ? mix(s.floor[0], s.floor[1], d) : d <= 2 ? mix(s.floor[1], s.floor[2], d - 1) : d <= 3.2 ? mix(s.floor[2], away, d - 2) : mix(-s.r * 2, s.floor[0], (d - 3.5) * 2);
  const sag = at(score, 'sag', t) * em, up = at(score, 'bounce', t) * s.r * 2;
  const floor = d < 0.5 || d > 3.2 ? 0 : d < 1.5 ? 1 : 2;
  return { x, y: line - reach(turn, wear) * s.r - up + (up > 0 ? 0 : sag), turn, wear, floor, sag, lean: at(score, 'lean', t) * em, page: at(score, 'page', t) };
}

/** What a hand adds to that. All zero when nobody has touched it, and again a little after. */
export interface RunaroundHand { held: boolean; was: boolean; gx: number; gy: number; x: number; y: number; vx: number; vy: number; sag: number; sv: number }
export const RUNAROUND_DT = 1 / 240;
export const runaroundRest = (): RunaroundHand => ({ held: false, was: false, gx: 0, gy: 0, x: 0, y: 0, vx: 0, vy: 0, sag: 0, sv: 0 });

/** Held, it follows the hand. Let go, it falls to its line and rolls home; from below, the text lifts it. */
export function runaroundPull(s: RunaroundHand, t: number, input: InputTrack, o: { w: number; h: number; r: number; em: number; home: (t: number) => { x: number; y: number } }) {
  const dt = RUNAROUND_DT, touch = input.at(t);
  if (!touch.down) s.was = s.held = false;
  if (!touch.down && !s.x && !s.y && !s.vx && !s.vy && !s.sag && !s.sv) return;
  const home = o.home(t), px = touch.x * o.w, py = touch.y * o.h;
  if (touch.down && !s.was) {
    s.was = true;
    s.gx = px - home.x - s.x;
    s.gy = py - home.y - s.y;
    s.held = Math.hypot(s.gx, s.gy) < o.r * 1.35;
  }
  if (s.held) {
    // Heavy: it comes along a little late.
    const tx = clamp(px - s.gx, o.r * 0.6, o.w - o.r * 0.6) - home.x, ty = clamp(py - s.gy, o.r * 0.6, o.h - o.r * 0.6) - home.y;
    s.vx += ((tx - s.x) * 900 - s.vx * 60) * dt;
    s.vy += ((ty - s.y) * 900 - s.vy * 60) * dt;
  } else {
    s.vx += (-s.x * 14 - s.vx * 6.6) * dt;
    if (s.y < 0) s.vy += o.h * 5.2 * dt;
    else if (s.y > 0) s.vy += (-s.y * 90 - s.vy * 19) * dt;
    const edge = home.x + s.x + s.vx * dt;
    if ((edge < o.r * 0.8 && s.vx < 0) || (edge > o.w - o.r * 0.8 && s.vx > 0)) s.vx *= -0.45;
  }
  const before = s.y;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (!s.held && before < 0 && s.y >= 0) {
    // It lands on its line, and the line gives.
    s.sv += Math.min(s.vy * 0.05, o.em * 26);
    s.y = 0;
    s.vy = s.vy > o.h * 0.16 ? -s.vy * 0.34 : 0;
  } else if (!s.held && before > 0 && s.y <= 0) { s.y = 0; s.vy = 0; }
  s.sv += (-s.sag * 1500 - s.sv * 26) * dt;
  s.sag += s.sv * dt;
  if (!s.held && Math.abs(s.x) < 0.05 && Math.abs(s.vx) < 0.6) s.x = s.vx = 0;
  if (!s.held && Math.abs(s.sag) < 0.02 && Math.abs(s.sv) < 0.6) s.sag = s.sv = 0;
}
