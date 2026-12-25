import { clamp, hash, type InputTrack } from '../../core';

/* A run of boards on their lower edges. Each is two masses, foot and tip, with the bend of the board between them;
   neighbours touch, and the air between them has to go somewhere. One thumb pushes one board at a time: whatever
   stands in the way goes along because it is hit, not because it was told to. Angles: 0 upright, + towards the viewer. */

export const FOLIO_DT = 1 / 1200;

export interface FolioState {
  /** Foot and tip, with their speeds. */
  a: Float64Array; u: Float64Array;
  q: Float64Array; w: Float64Array;
  /** How far a tab is bent back by a finger, and how far a board stands out of the run. */
  f: Float64Array; g: Float64Array;
  l: Float64Array; m: Float64Array;
  value: number;
  /** The hand: 0 away, 1 on the tabs, 2 on the face; where it came down and what was chosen then. */
  hand: number; from: number; was: number;
  /** Where the finger is, in columns of tabs, and which way it goes. */
  x: number; way: number;
}

export interface FolioBuild {
  n: number;
  /** Tabs in a row. */
  cols: number;
  /** From the foot of every board to that of the one in front of it, and the thickness, both in heights of a board. */
  gaps: number[]; thick: number;
  /** How far a board leans back at rest. */
  lean: number;
  /** 0 soft card … 1 stiff board. */
  stiff: number;
  seed: number;
  /** What the run stands at when nothing has happened yet. */
  value: number;
}
/** What a finger on the stage means while board `chosen` stands: the column, in tabs, and the row; `band` = on the tabs and not on the face, `graze` = it may
    brush over them without pressing. `along` = it is on its way along the tabs already. */
export type FolioTouch = (x: number, y: number, chosen: number, along: boolean) => { x: number; row: number; band: boolean; graze: boolean };

export function folioWorld(o: FolioBuild, feel: FolioTouch) {
  const { n, cols, gaps, thick } = o;
  const pull = 62;                               // gravity on a board that lies flat, rad/s²
  const foot = 0.68, tip = 1 - foot;             // how the mass is shared
  const bend = 700 * 6 ** o.stiff, creak = 5.5;  // spring and loss inside the board
  const hit = 26000, soft = 46;                  // boards against each other
  const flat = Math.PI / 2 - thick;
  const drag = Array.from({ length: n }, (_, i) => 1.1 + 1.5 * hash(i, o.seed, 5));
  const stop = Array.from({ length: n }, (_, i) => -o.lean - 0.012 * (hash(i, o.seed, 9) - 0.5));
  const fa = new Float64Array(n), fq = new Float64Array(n);
  /** The air that has to leave, or come in: hardly there far apart, thick just before they touch. */
  const air = (open: number) => 1.5 + 62 / (1 + (Math.max(open, 0) / 0.035) ** 1.5);

  function push(s: FolioState) {
    const { a, u, q, w } = s, k = s.value;
    for (let i = 0; i < n; i++) {
      const b = bend * (q[i] - a[i]) + creak * (w[i] - u[i]);
      fa[i] = foot * (pull * Math.sin(a[i]) - drag[i] * u[i]) + b;
      fq[i] = tip * (pull * Math.sin(q[i]) - drag[i] * w[i] - 0.12 * w[i] * Math.abs(w[i])) - b;
      const back = stop[i] - q[i], low = stop[i] - a[i];
      if (back > 0) fq[i] += Math.max(0, 9000 * back - 70 * w[i]);
      if (low > 0) fa[i] += Math.max(0, 14000 * low - 130 * u[i]);
    }
    // The floor, and the cushion of air on it.
    const deep = q[0] - flat, under = a[0] - flat;
    if (deep > 0) fq[0] -= Math.max(0, hit * deep + soft * w[0]);
    if (under > 0) fa[0] -= Math.max(0, hit * under + 170 * u[0]);
    fq[0] -= tip * air(-deep) * 0.7 * w[0];
    for (let i = 1; i < n; i++) {
      const room = (gaps[i] * Math.cos(q[i - 1]) - thick), shut = q[i] - q[i - 1] - room, rush = w[i] - w[i - 1];
      let c = tip * air(-shut) * rush;
      if (shut > 0) c += Math.max(0, hit * shut + soft * rush);
      fq[i] -= c; fq[i - 1] += c;
      const base = a[i] - a[i - 1] - room;
      if (base > 0) { const d = Math.max(0, hit * base + 120 * (u[i] - u[i - 1])); fa[i] -= d; fa[i - 1] += d; }
    }
    // A thumb behind the packet in front, a thumb under the packet that has to come back. Strong enough for all of it.
    if (k > 0 && q[k - 1] < 0.62) {
      let load = 1;
      while (load < k && q[k - 1 - load] < 0.5) load++;
      fq[k - 1] += clamp((9.5 - w[k - 1]) * 60, 0, 130 + 105 * load);
    }
    if (q[k] > stop[k] + 0.02) {
      let load = 1;
      while (k + load < n && q[k + load] > 0.3) load++;
      // It brings them past upright and lets them down gently.
      fq[k] -= clamp((2.2 + 7.3 * clamp((q[k] + 0.05) / 0.4) + w[k]) * 60, 0, 130 + 140 * load);
    }
  }

  const pick = (row: number, x: number) => clamp(row * cols + clamp(Math.floor(x), 0, cols - 1), 0, n - 1);

  function advance(s: FolioState, t: number, input: InputTrack) {
    const dt = FOLIO_DT;
    for (const c of input.sent(t - dt, t)) { s.value = clamp(Math.round(Number(c.value) || 0), 0, n - 1); s.hand = 0; }
    const touch = input.at(t), on = feel(touch.x, touch.y, s.value, s.hand === 1), here = pick(on.row, on.x);
    if (touch.down) {
      if (!s.hand) {
        s.hand = on.band ? 1 : 2;
        s.from = on.x;
        if (on.band) s.value = here;
        s.was = s.value;
      } else if (s.hand === 1) {
        // A finger on the line between two tabs must not make them flutter.
        if (on.row !== Math.floor(s.value / cols) || Math.abs(on.x - (s.value % cols) - 0.5) > 0.62) s.value = here;
      } else {
        const d = on.x - s.from;
        if (Math.abs(d - (s.value - s.was)) > 0.62) s.value = clamp(s.was + Math.round(d), 0, n - 1);
      }
    } else s.hand = 0;
    if (Math.abs(on.x - s.x) > 1e-6) s.way = on.x > s.x ? 1 : -1;
    s.x = on.x;

    push(s);
    const { a, u, q, w, f, g, l, m } = s;
    const feeler = (s.hand === 1 || (on.graze && touch.over)) && on.x >= 0 && on.x < cols ? here : -1;
    for (let i = 0; i < n; i++) {
      u[i] += (fa[i] / foot) * dt; w[i] += (fq[i] / tip) * dt;
      a[i] += u[i] * dt; q[i] += w[i] * dt;
      if (i === feeler) {
        // The finger loads the tab on its way across; at the far edge it slips off.
        const p = on.x - (i % cols), go = s.way > 0 ? p : 1 - p, want = (0.14 + (s.hand ? 0.45 : 0.72) * clamp(go) ** 1.4) * (q[i] > 0.8 ? 0.3 : 1);
        const was = f[i];
        f[i] += (want - f[i]) * Math.min(1, 95 * dt);
        g[i] = (f[i] - was) / dt * 0.3;
      } else {
        g[i] += (-9200 * f[i] - 17 * g[i]) * dt;
        f[i] += g[i] * dt;
      }
      const free = i === s.value && q[i] < 0.25 && (i === 0 || q[i - 1] > 0.75) ? 1 : 0;
      // A finger that only brushes past hooks a board and lets go again: it comes up halfway.
      const hooked = !free && i === feeler && !s.hand && q[i] < 0.25, up = free || (hooked ? 0.5 : 0);
      m[i] += ((hooked ? 1500 : 640) * (up - l[i]) - (free ? 27 : 44) * m[i]) * dt;
      l[i] += m[i] * dt;
    }
  }

  const copy = (s: FolioState): FolioState => ({ ...s, a: s.a.slice(), u: s.u.slice(), q: s.q.slice(), w: s.w.slice(), f: s.f.slice(), g: s.g.slice(), l: s.l.slice(), m: s.m.slice() });
  const nobody = { touches: [], signals: [], sent: () => [], at: () => ({ t: 0, x: 0, y: 0, down: false, over: false }) } as unknown as InputTrack;
  /** Lay the boards about where they belong and let them come to rest: the same rest every movement ends in. */
  function init(): FolioState {
    const of = (fn: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => fn(i));
    const k = clamp(o.value, 0, n - 1), pose = (i: number) => (i < k ? flat - 0.02 - i * (thick + 0.012) : stop[i]);
    const s: FolioState = {
      a: of(pose), u: of(() => 0), q: of(pose), w: of(() => 0), f: of(() => 0), g: of(() => 0), l: of((i) => (i === k ? 1 : 0)), m: of(() => 0),
      value: k, hand: 0, from: 0, was: k, x: 0, way: 1,
    };
    for (let i = 0; i < 3000; i++) advance(s, 0, nobody);
    s.u.fill(0); s.w.fill(0); s.g.fill(0); s.m.fill(0);
    return s;
  }
  return { init, clone: copy, advance };
}
