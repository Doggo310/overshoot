import { ease, hash, type Ease, type Key, type Score } from '../../core';

/**
 * One division of the page serves every spread: six walls, seven cells, no gap and no overlap, ever. A cell that a
 * spread does not need is shut, its two walls lie on each other. So a change of spread is nothing but walls on the way.
 *
 *   wide                                   tall
 *   ┌──────c────a──────f─────┐             ┌────────b───┐
 *   │  P1  │ red│ note │ P2  │             │ P1     │ P3│
 *   b──────┴────┤      │     │             c────────┤   d
 *   │  P3  d P4 e──────┴─────┤             │ red    │ P4│
 *   │      │    │ title      │             a────────f───┤
 *   └──────┴────┴────────────┘             │ note   │ P2│
 *                                          e────────┴───┤
 *                                          │ title      │
 *                                          └────────────┘
 */
export const SPREAD_WALLS = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const [A, B, C, D, E, F] = [0, 1, 2, 3, 4, 5];
export type SpreadWalls = number[];
export interface SpreadRect { x: number; y: number; w: number; h: number }
export interface SpreadCells { pictures: SpreadRect[]; red: SpreadRect; note: SpreadRect; title: SpreadRect }
export interface SpreadPage {
  w: number; h: number; tall: boolean;
  /** Width of a gutter, thinnest the red block gets, and the least a hand leaves of any cell. */
  gutter: number; slim: number; least: number;
}
/** Which walls stand upright, so that a hand moves them sideways. */
export const spreadUpright = (page: SpreadPage, wall: number) => (page.tall ? wall === B || wall === F : wall !== B && wall !== E);

/** A spread before its copy is set: walls in twelfths of the page, and where the paragraph goes. */
export interface SpreadForm {
  walls: SpreadWalls;
  /** 'note': own column. 'under', 'beside': in the cell of the headline. */
  text: 'note' | 'under' | 'beside';
  /** The most of the page's height a headline may take. The wall above it follows the headline when set. */
  high: number;
  hug: boolean;
  /** Width of the text column in twelfths. */
  measure: number;
}
const form = (walls: SpreadWalls, text: SpreadForm['text'], high: number, hug: boolean, measure: number): SpreadForm => ({ walls, text, high, hug, measure });
/** Column of the first picture, four pictures, word alone, banner, wide picture. */
const wide: SpreadForm[] = [
  form([4.75, 12, 3.8, 3, 7, 12], 'note', 0.6, true, 3),
  form([8.4, 8.1, 5.3, 2.1, 5.6, 0], 'under', 0.2, false, 4),
  form([0.9, 12, 0, 2.7, 6, 8.5], 'note', 0.62, true, 3.2),
  form([7, 3.5, 0, 0, 7, 12], 'note', 0.5, true, 3),
  form([3.5, 6.4, 0, 12, 8.4, 0], 'beside', 0.3, false, 3.4),
];
const tall: SpreadForm[] = [
  form([6.4, 12, 5.65, 4, 9, 12], 'note', 0.3, true, 9),
  form([6.9, 7.3, 4.3, 2.5, 8.7, 0], 'under', 0.1, false, 12),
  form([0.66, 12, 0, 2.5, 5.4, 6], 'note', 0.4, false, 6),
  form([6.5, 3.7, 0, 0, 9, 12], 'note', 0.3, true, 9),
  form([3.2, 6, 0, 12, 8.3, 0], 'under', 0.12, false, 12),
];
/** The quiet one always comes last; a single spread is set twice, full and then nearly empty. */
export const spreadForms = (n: number): number[] => ([[0, 2], [0, 2], [0, 1], [0, 1, 2], [0, 1, 3, 2], [0, 1, 3, 4, 2]][Math.min(5, n)]);
export const spreadForm = (page: SpreadPage, kind: number) => (page.tall ? tall : wide)[kind];

/** Walls push each other: the red block never gets thinner than `slim`, nothing passes through anything. */
export function spreadPush(page: SpreadPage, v: SpreadWalls): SpreadWalls {
  const end = page.tall ? page.h : page.w, cross = page.tall ? page.w : page.h;
  v[A] = Math.max(page.slim, Math.min(end, v[A]));
  v[C] = Math.max(0, Math.min(v[C], v[A] - page.slim));
  v[D] = Math.max(0, Math.min(v[D], v[A]));
  v[B] = Math.max(0, Math.min(cross, v[B]));
  v[E] = Math.max(page.tall ? v[A] : 0, Math.min(page.h, v[E]));
  v[F] = Math.max(page.tall ? 0 : v[A], Math.min(page.w, v[F]));
  return v;
}
/** The same page with one wall moved by a hand. It takes along whatever stands in its way. */
export function spreadHeld(page: SpreadPage, walls: SpreadWalls, wall: number, by: number): SpreadWalls {
  const v = walls.slice();
  if (!by) return v;
  const end = spreadUpright(page, wall) ? page.w : page.h, m = page.least;
  v[wall] = Math.max(m, Math.min(end - m, v[wall] + by));
  if (wall === A) {
    // Cells that are open stay open, by a hand's breadth.
    if (page.tall) v[E] = Math.max(v[E], Math.min(page.h - m, v[A] + m));
    else if (v[F] < page.w - m) v[F] = Math.min(page.w - m, Math.max(v[F], v[A]));
  }
  if (wall === C) v[A] = Math.max(v[A], v[C] + page.slim);
  if (wall === D && v[B] < (page.tall ? page.w : page.h)) v[A] = Math.max(v[A], v[D] + m);
  if (wall === (page.tall ? E : F)) v[A] = Math.min(v[A], v[wall]);
  return spreadPush(page, v);
}

const box = (x0: number, y0: number, x1: number, y1: number, p: SpreadPage): SpreadRect => {
  // Half a gutter on either side of a wall; none along the edge of the page, where everything bleeds.
  const g = p.gutter / 2;
  const [l, r, t, b] = [x0 + Math.min(g, x0), x1 - Math.min(g, p.w - x1), y0 + Math.min(g, y0), y1 - Math.min(g, p.h - y1)];
  return { x: l, y: t, w: Math.max(0, r - l), h: Math.max(0, b - t) };
};
export function spreadCells(p: SpreadPage, [a, b, c, d, e, f]: SpreadWalls): SpreadCells {
  const { w, h } = p;
  return p.tall
    ? { pictures: [box(0, 0, b, c, p), box(f, a, w, e, p), box(b, 0, w, d, p), box(b, d, w, a, p)], red: box(0, c, b, a, p), note: box(0, a, f, e, p), title: box(0, e, w, h, p) }
    : { pictures: [box(0, 0, c, b, p), box(f, 0, w, e, p), box(0, b, d, h, p), box(d, b, a, h, p)], red: box(c, 0, a, b, p), note: box(a, 0, f, e, p), title: box(a, e, w, h, p) };
}
/** The wall under this point, if any. */
export function spreadFind(p: SpreadPage, [a, b, c, d, e, f]: SpreadWalls, x: number, y: number, reach: number): number {
  const spans = p.tall
    ? [[a, 0, p.w], [b, 0, a], [c, 0, b], [d, b, p.w], [e, 0, p.w], [f, a, e]]
    : [[a, 0, p.h], [b, 0, a], [c, 0, b], [d, b, p.h], [e, a, p.w], [f, 0, e]];
  let best = -1, least = reach;
  spans.forEach(([at, from, to], wall) => {
    const up = spreadUpright(p, wall), u = up ? x : y, v = up ? y : x, end = up ? p.w : p.h;
    if (at < 2 || at > end - 2 || v < from || v > to) return;
    const far = Math.abs(u - at);
    if (far < least) { least = far; best = wall; }
  });
  return best;
}

/**
 * The way between two spreads leads over a station: even numbers are spreads, odd ones what lies between. Red takes the
 * room it can get, the second picture falls over the copy; behind it the copy is changed. After the last spread, red
 * takes the whole page.
 */
export function spreadBetween(page: SpreadPage, from: SpreadWalls, to: SpreadWalls, last: boolean): SpreadWalls {
  const end = page.tall ? page.h : page.w, cross = page.tall ? page.w : page.h;
  return last
    ? [end, cross, 0, to[D], from[E], from[F]]
    : [Math.max(from[A], to[A]), cross, Math.min(from[C], to[C]), to[D], page.h, 0];
}

const MOVE = 1.3, LEAVE = 1.72, CREEP = 0.045;
/** The score knows no pixels: each wall counts stations, 0 the first spread, 1 the way, 2 the second … */
export function scoreSpread(stops: number, stay: number, weight: number, seed: number): Score {
  const w = weight;
  const push: Ease = [0.62, -0.32 * w, 0.24, 1 + 0.1 * w], shove: Ease = [0.5, 0, 0.72, 0.62], land: Ease = [0.2, 0.7, 0.16, 1];
  const tracks: Record<string, Key[]> = { a: [], b: [], c: [], d: [], e: [], f: [], turn: [{ t: 0, v: 0 }], look: [{ t: 0, v: 0, e: 'linear' }] };
  for (const k of SPREAD_WALLS) tracks[k].push({ t: 0, v: 0 });
  const go = (id: string, from: number, to: number, v: number, e: Ease) => {
    const keys = tracks[id];
    keys.push({ t: from, v: keys[keys.length - 1].v, e }, { t: to, v });
  };
  /** Arrives at speed, is thrown back a little, lies still. */
  const hit = (id: string, from: number, to: number, v: number, back: number) => {
    go(id, from, to, v, [0.42, 0, 0.6, 0.86]);
    if (w > 0.02) {
      const keys = tracks[id];
      keys[keys.length - 1].e = [0.2, 0.7, 0.5, 1];
      keys.push({ t: to + 0.09, v: v - back * w, e: [0.5, 0, 0.4, 1] }, { t: to + 0.24, v });
    }
  };
  const marks: Score['marks'] = [];
  let t = stay * 0.9;
  for (let k = 0; k < stops - 1; k++) {
    // No two changes are quite alike in time.
    const s = (id: number) => t + (hash(seed, k, id) - 0.5) * 0.04, i = 2 * k;
    marks.push({ t, label: '紅塊出力' }, { t: t + 0.7, label: '換字' }, { t: t + MOVE, label: `第 ${k + 2} 版` });
    go('a', t, t + 0.44, i + 1, push);
    go('c', t + 0.05, t + 0.46, i + 1, push);
    go('b', s(1) + 0.12, t + 0.5, i + 1, shove);
    go('f', s(2) + 0.26, t + 0.6, i + 1, shove);
    go('e', s(3) + 0.36, t + 0.69, i + 1, shove);
    go('d', t + 0.3, t + 0.6, i + 1, 'hold');
    go('turn', t + 0.5, t + 0.92, k + 1, [0.7, 0, 0.2, 1]);
    // The camera behind the frames leaves with them and arrives long after them; at rest it still creeps.
    tracks.look.push({ t: t + 0.02, v: i + CREEP, e: [0.5, 0, 0.5, 1] }, { t: t + 0.66, v: i + 1, e: [0.4, 0, 0.12, 1] }, { t: t + MOVE + 0.34, v: i + 2, e: 'linear' });
    hit('b', t + 0.68, t + 1.02, i + 2, 0.045);
    go('a', t + 0.72, t + 1.22, i + 2, push);
    go('c', t + 0.76, t + 1.24, i + 2, land);
    go('d', t + 0.8, t + 1.3, i + 2, land);
    go('f', t + 0.78, t + 1.2, i + 2, land);
    hit('e', t + 0.8, t + 1.12, i + 2, 0.035);
    t += MOVE + stay;
  }
  const hold = t, i = 2 * (stops - 1);
  marks.push({ t, label: '紅塊蓋滿' }, { t: t + LEAVE, label: '回到第一版' });
  go('a', t, t + 0.52, i + 1, push);
  go('c', t + 0.04, t + 0.4, i + 1, shove);
  go('b', t + 0.08, t + 0.46, i + 1, shove);
  go('turn', t + 0.42, t + 0.86, stops, [0.7, 0, 0.2, 1]);
  for (const id of ['d', 'e', 'f']) go(id, t + 0.56, t + 0.62, i + 2, 'linear');
  go('c', t + 1.02, t + 1.46, i + 2, push);
  hit('a', t + 1.1, t + 1.44, i + 2, 0.03);
  tracks.look.push({ t: hold, v: i + CREEP, e: [0.5, 0, 0.5, 1] }, { t: hold + 0.6, v: i + 1, e: 'linear' }, { t: hold + LEAVE + 0.2, v: i + 2 });
  const names: Record<string, string> = { a: '主溝', b: '左頁橫溝', c: '紅塊左牆', d: '小圖之間', e: '標題上緣', f: '第二張圖', turn: '數字與文字', look: '圖片的鏡頭' };
  return {
    tracks: Object.fromEntries(Object.entries(tracks).map(([id, keys]) => [id, { label: names[id], keys, count: 1 }])),
    hold, end: hold + LEAVE + 0.2, marks,
  };
}

/** Where a wall is. Between two keys it goes straight from one station to the other, overshoot included. */
export function spreadWall(score: Score, id: string, t: number, place: (station: number) => number): number {
  const keys = score.tracks[id].keys, n = keys.length;
  if (t <= keys[0].t) return place(keys[0].v);
  if (t >= keys[n - 1].t) return place(keys[n - 1].v);
  let i = 1;
  while (keys[i].t <= t) i++;
  const [from, to] = [place(keys[i - 1].v), place(keys[i].v)];
  return from === to ? to : from + (to - from) * ease(keys[i - 1].e, (t - keys[i - 1].t) / (keys[i].t - keys[i - 1].t));
}
