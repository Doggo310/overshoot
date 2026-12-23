import {
  Sim, at, clamp, color, define, font, num, text,
  type CommonOptions, type Host, type Renderer, type Values,
} from '../../core';
import { STRETCH_BIG, StretchPen, readStretchGlyph, type StretchGlyph } from './glyph';
import { STRETCH_LAGS, planStretch, scoreStretch, type StretchPlan, type StretchState } from './plan';

/**
 * Stretch: a type poster whose seams move on the beat while every stroke keeps its weight.
 *
 * outline.ts reads a character of any font as points and curves, glyph.ts re-proportions it, plan.ts
 * writes the choreography. Here the plan is fitted to the stage: every character has its own range of
 * proportions, and no hit ever asks for more.
 */
const params = {
  text: text('開門\n見山', '文字', { max: 30, multiline: true, hint: '每行一列；●、■ 會變成填滿格子的色塊' }),
  font: font('700 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  perRow: num(0, '每列字數', { min: 0, max: 8, step: 1, unit: '字', hint: '0 = 依換行，只有一行時自動排成方塊' }),
  lock: num(1, '筆畫鎖定', { min: 0, max: 1, hint: '1 = 只拉開筆畫之間的空間，0 = 一般的縮放變形' }),
  weight: num(1.15, '筆畫粗細', { min: 0.4, max: 2.2, step: 0.05, unit: '×', hint: '整張海報同一個粗細，太擠時會自動變細' }),
  contrast: num(0.75, '長短差', { min: 0, max: 1, hint: '主角的格子比鄰居大多少，0 = 平均分配' }),
  gap: num(0.8, '字距', { min: 0, max: 2.5, step: 0.05, unit: '×', hint: '以筆畫粗細為單位，上下左右相同' }),
  bpm: num(112, '節拍', { min: 60, max: 180, step: 1, unit: 'BPM', hint: '每一次推擠都落在拍點上' }),
  swing: num(0, '搖擺', { min: 0, max: 1, hint: '半拍往後拖多少' }),
  bounce: num(0.4, '彈性', { min: 0, max: 1, hint: '接縫到位時衝過頭多少，拖曳放開時也一樣' }),
  paper: color('#bfe6d3', '底色', { clear: true }),
  ink: color('#2b0f2c', '文字顏色'),
  hot: color('#ff4a2e', '色塊顏色', { clear: true }),
};
type Options = Values<typeof params> & CommonOptions;

const planFor = (o: Options) => planStretch({ text: o.text, perRow: o.perRow, contrast: o.contrast, seed: o.seed });

const STEP = 1 / 240;
const TRACED = 300; // glyphs are measured at this font size

/** Glyphs already read, by font. Shared by every poster on the page. */
const stretchCase = new Map<string, Map<string, StretchGlyph | null>>();
const stretchGlyphOf = (spec: string, ch: string) => {
  let known = stretchCase.get(spec);
  if (!known) stretchCase.set(spec, (known = new Map()));
  if (known.size > 400) known.clear();
  if (!known.has(ch)) known.set(ch, readStretchGlyph(ch, spec));
  return known.get(ch)!;
};

/** Seam positions with both walls, 0..1: a row of n cells has n + 1 of them, one row after another. */
interface Grid { x: Float64Array; y: Float64Array }
/** How far a hand has pulled the seams away from the choreography. */
interface Pull extends Grid { vx: Float64Array; vy: Float64Array; grab: { cols: number[]; bands: number[]; cell: number; px: number; py: number; from: number[] } | null }

/** Divide `total` in proportion to `want`, keeping every share between its limits as far as that is possible. */
function stretchDivide(want: number[], lo: number[], hi: number[], total: number): number[] {
  const share = (k: number) => want.map((w, i) => (w <= 0 ? 0 : clamp(w * k, lo[i], Math.max(lo[i], hi[i]))));
  let a = 0, b = 1;
  const sum = (v: number[]) => v.reduce((p, q) => p + q, 0);
  while (sum(share(b)) < total && b < 1e7) b *= 2;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (sum(share(m)) < total) a = m; else b = m; }
  const out = share(b);
  const rest = total / (sum(out) || 1);
  return out.map((v) => v * rest);
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new StretchPen();
  let plan!: StretchPlan;
  let glyphs: (StretchGlyph | null)[] = [];
  let grids: Grid[] = []; // one per state of the plan, and the drift last
  let lags: { x: number[]; y: number[] }[] = [];
  let sim: Sim<Pull> | null = null;
  let scale = 1; // px per traced pixel: the same for the whole poster
  let pad = 0; // half the space between two characters

  const seat = (r: number) => plan.first[r] + r; // where row r starts in the seam list

  /** Turn what the plan wants into seam positions on this stage. */
  const fit = () => {
    const { opts: o, width: W, height: H } = host;
    const { rows, first, cells } = plan;
    const R = rows.length;
    glyphs = cells.map((ch) => stretchGlyphOf(o.font, ch));
    scale = (Math.sqrt((W * H) / Math.max(4, cells.length)) * 0.9 * o.weight) / TRACED;
    const strokes = glyphs.filter((g): g is StretchGlyph => !!g && !g.still).map((g) => g.stroke).sort((a, b) => a - b);
    pad = (Math.min((strokes[strokes.length >> 1] ?? 30) * scale, Math.min(W, H) * 0.09) * o.gap) / 2;
    const edge = pad * 0.8; // the margin of the poster, on top of that
    const limits = (i: number, h: number, calm = false): [number, number] => {
      const g = glyphs[i];
      if (!g) return [0, 1e6];
      const free = Math.max(1, h - pad * 2);
      if (g.still) { const w = Math.min(g.width * scale, W * 0.5) + pad * 2; return [w, w]; }
      if (g.narrow) { const w = g.width * Math.min(scale, free / (g.height * g.small)) + pad * 2; return [w, w * 1.6]; }
      // A little inside its range: the overshoot needs room too.
      if (g.flat) return [g.width * scale * 0.35 + pad * 2, g.width * scale * (calm ? 1.6 : 3) + pad * 2];
      const own = g.width / g.height;
      const least = calm ? Math.max(g.ratio[0] * 1.2, own * 0.5) : g.ratio[0] * 1.2, most = calm ? Math.min(g.ratio[1] / 1.08, own * 2.1) : g.ratio[1] / 1.08;
      return [Math.max(least * free, g.width * scale * 0.2) + pad * 2, most * free + pad * 2];
    };
    const lay = ({ cols, bands, calm }: StretchState): Grid => {
      const wantsOf = (r: number) => cols.slice(first[r], first[r] + rows[r].length);
      // How tall may a row be, so that its characters can fill it?
      const rowLimit = rows.map((_, r) => {
        const wants = wantsOf(r);
        const total = (h: number, side: 0 | 1) => wants.reduce((s, w, i) => s + (w > 0 ? limits(first[r] + i, h, calm)[side] : 0), 0);
        const solve = (side: 0 | 1) => { let a = 0, b = H * 4; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (total(m, side) < W - edge * 2) a = m; else b = m; } return b; };
        return [Math.max((H * 0.52) / R, solve(1)), solve(0)];
      });
      const high = stretchDivide(bands, rowLimit.map((l) => l[0]), rowLimit.map((l) => l[1]), H - edge * 2);
      const x = new Float64Array(cells.length + R), y = new Float64Array(R + 1);
      const lastRow = bands.reduce((m, b, r) => (b > 0 ? r : m), 0);
      let down = edge;
      for (let r = 0; r < R; r++) {
        y[r + 1] = r >= lastRow ? 1 : (down += high[r]) / H;
        const wants = wantsOf(r), room = wants.map((_, i) => limits(first[r] + i, high[r] || H / 2, calm));
        const broad = stretchDivide(wants, room.map((l) => l[0]), room.map((l) => l[1]), W - edge * 2);
        const lastCell = wants.reduce((m, w, i) => (w > 0 ? i : m), 0);
        let along = edge;
        for (let i = 0; i < broad.length; i++) x[seat(r) + i + 1] = i >= lastCell ? 1 : (along += broad[i]) / W;
      }
      return { x, y };
    };
    grids = [...plan.states, plan.drift].map(lay);
    // The seams next to the cell on stage go first, the others are pushed by them.
    lags = plan.states.slice(1).map(({ star }) => {
      let row = 0;
      while (row < R - 1 && star >= first[row + 1]) row++;
      const cell = star - first[row];
      return {
        x: rows.flatMap((cs, r) => Array.from({ length: cs.length + 1 }, (_, i) => Math.min(STRETCH_LAGS - 1, Math.min(Math.abs(i - cell), Math.abs(i - cell - 1)) + (r === row ? 0 : 1)))),
        y: Array.from({ length: R + 1 }, (_, i) => Math.min(STRETCH_LAGS - 1, Math.min(Math.abs(i - row), Math.abs(i - row - 1)))),
      };
    });
    sim = null;
  };

  /** The choreography alone: where every seam is at time t. */
  const place = (t: number, out: Grid) => {
    const { score } = host;
    const n = lags.length;
    const lag = lags[clamp(Math.round(at(score, 'count', t)), 0, n - 1)];
    const drift = at(score, 'drift', t);
    const creep = grids[n + 1], home = grids[n];
    for (const axis of ['x', 'y'] as const) {
      const to = out[axis];
      for (let s = 0; s < to.length; s++) {
        const k = clamp(Math.round(at(score, 'count', t, lag[axis][s])), 0, n - 1), f = at(score, 'push', t, lag[axis][s]);
        const a = grids[k][axis][s], b = grids[k + 1][axis][s];
        to[s] = a + (b - a) * f + (creep[axis][s] - home[axis][s]) * drift;
      }
    }
    // Seams arrive one after another. In between, no neighbour is squeezed below what it is about to have.
    const k = clamp(Math.round(at(score, 'count', t)), 0, n - 1);
    const floor = (axis: 'x' | 'y', from: number, cells: number) => {
      const v = out[axis], end = from + cells;
      const least = (s: number) => 0.85 * Math.min(grids[k][axis][s + 1] - grids[k][axis][s], grids[k + 1][axis][s + 1] - grids[k + 1][axis][s]);
      for (let s = from; s < end - 1; s++) v[s + 1] = Math.max(v[s + 1], (s === from ? 0 : v[s]) + least(s));
      // A cell that is still shut may be leant on: its neighbour bulges out of the stage before it is hit.
      for (let s = end - 1; s > from; s--) if (least(s) > 0) v[s] = Math.min(v[s], (s === end - 1 ? 1 : v[s + 1]) - least(s));
    };
    plan.rows.forEach((row, r) => floor('x', seat(r), row.length));
    floor('y', 0, plan.rows.length);
  };
  /** Seams push one another but never cross, and only a shut one leaves the stage. */
  const tidy = (v: Float64Array, from: number, n: number) => {
    v[from] = 0;
    v[from + n] = 1;
    for (let i = 1; i < n; i++) v[from + i] = clamp(v[from + i], v[from + i - 1], Math.max(1.12, v[from + i - 1]));
  };
  const tidyAll = (g: Grid) => {
    plan.rows.forEach((row, r) => tidy(g.x, seat(r), row.length));
    tidy(g.y, 0, plan.rows.length);
  };

  /** A hand on the seams. Without one there is nothing to simulate. */
  const hands = () => {
    const { rows, cells, first } = plan;
    const R = rows.length, S = cells.length + R;
    const base: Grid = { x: new Float64Array(S), y: new Float64Array(R + 1) };
    /** What a finger at (px, py) has hold of: a seam if one is near, otherwise the whole cell. */
    const take = (s: Pull, px: number, py: number): Pull['grab'] => {
      const X = (i: number) => base.x[i] + s.x[i], Y = (i: number) => base.y[i] + s.y[i];
      let r = 0;
      while (r < R - 1 && py > Y(r + 1)) r++;
      const n = rows[r].length, from = seat(r);
      let c = 0;
      while (c < n - 1 && px > X(from + c + 1)) c++;
      const near = (a: number, b: number, size: number) => Math.abs(a - b) * size < 18;
      const col = [c, c + 1].filter((k) => k > 0 && k < n).map((k) => from + k), row = [r, r + 1].filter((k) => k > 0 && k < R);
      const onCol = col.filter((k) => near(px, X(k), host.width)), onRow = row.filter((k) => near(py, Y(k), host.height));
      const seam = onCol.length + onRow.length > 0;
      const cols = seam ? onCol : col, bands = seam ? onRow : row;
      return { cols, bands, cell: seam ? -1 : first[r] + c, px, py, from: [...cols.map((k) => s.x[k]), ...bands.map((k) => s.y[k])] };
    };
    const swing = (p: Float64Array, v: Float64Array, home: Float64Array, from: number, n: number, held: (s: number) => number | undefined) => {
      const drag = 2 * Math.sqrt(620) * (0.62 - 0.5 * host.opts.bounce);
      for (let i = 1; i < n; i++) {
        const s = from + i, hand = held(s);
        const shut = home[s] > 0.999; // not opened yet
        const force = hand === undefined ? 400 * ((p[s - 1] + p[s + 1]) / 2 - p[s]) - 220 * p[s] - drag * v[s] : 26000 * (hand - p[s]) - 260 * v[s];
        v[s] = shut ? 0 : v[s] + force * STEP;
      }
      for (let i = 1; i < n; i++) p[from + i] += v[from + i] * STEP;
    };
    const pull = new Sim<Pull>({
      dt: STEP,
      init: () => ({ x: new Float64Array(S), vx: new Float64Array(S), y: new Float64Array(R + 1), vy: new Float64Array(R + 1), grab: null }),
      clone: (s) => ({ x: s.x.slice(), vx: s.vx.slice(), y: s.y.slice(), vy: s.vy.slice(), grab: s.grab }),
      advance(s, clock, input) {
        const q = input.at(clock);
        if (!q.down && !s.grab && s.x.every((v, i) => Math.abs(v) + Math.abs(s.vx[i]) < 1e-5) && s.y.every((v, i) => Math.abs(v) + Math.abs(s.vy[i]) < 1e-5)) return;
        if (q.down && !s.grab) { place(Math.min(clock, host.score.hold), base); tidyAll(base); s.grab = take(s, q.x, q.y); }
        if (!q.down) s.grab = null;
        const g = s.grab;
        // Holding a whole cell makes it swell under the finger.
        const hand = (list: number[] | undefined, offset: number, move: number) => (seam: number) => {
          const k = list ? list.indexOf(seam) : -1;
          return k < 0 ? undefined : g!.from[offset + k] + move + (g!.cell < 0 ? 0 : (k || list![0] !== list![list!.length - 1] ? 1 : 0) * (k ? 0.05 : -0.05));
        };
        for (let r = 0; r < R; r++) swing(s.x, s.vx, base.x, seat(r), rows[r].length, hand(g?.cols, 0, g ? q.x - g.px : 0));
        swing(s.y, s.vy, base.y, 0, R, hand(g?.bands, g ? g.cols.length : 0, g ? q.y - g.py : 0));
      },
    }, host.input);
    return pull;
  };

  const now: Grid = { x: new Float64Array(0), y: new Float64Array(0) };

  /** One character in its cell (x, y, w, h). Cells at the outer edge that are still opening push theirs in from outside. */
  const letter = (i: number, x: number, y: number, w: number, h: number, sides: { l: boolean; t: boolean; r: boolean; b: boolean; col: boolean; row: boolean }) => {
    const g = glyphs[i];
    if (!g) return;
    const edge = pad * 0.8, o = host.opts;
    const tight = Math.min(1, w / (pad * 6 + 1), h / (pad * 6 + 1)); // a cell that is hardly open has hardly any margin
    const bx = x + (pad + (sides.l ? edge : 0)) * tight, by = y + (pad + (sides.t ? edge : 0)) * tight;
    let cw = x + w - (pad + (sides.r ? edge : 0)) * tight - bx, ch = y + h - (pad + (sides.b ? edge : 0)) * tight - by;
    if (cw < 0.5 || ch < 0.5) return;
    if (g.still) {
      const s = Math.min(scale, cw / g.width, ch / g.height), gw = g.width * s, gh = g.height * s;
      const hang = g.picture ? 0 : clamp(g.drop * s, 0, pad), rise = -g.drop * s;
      const top = g.picture ? by + (ch - gh) / 2 : rise > gh * 0.6 + TRACED * s * 0.4 ? by : rise > TRACED * s * 0.18 ? by + (ch - gh) / 2 : by + ch - gh + hang;
      stamp(g, bx + (cw - gw) / 2, top, gw, gh, s, 0);
      return;
    }
    if (g.flat) {
      const s = Math.min(scale, cw / (g.width * 0.35), ch / g.height);
      stamp(g, bx, by + (ch - g.height * s) / 2, cw, g.height * s, s, g.plain ? 0 : o.lock);
      return;
    }
    let ox = 0, oy = 0;
    const leastW = g.ratio[0] * ch, leastH = cw / g.ratio[1];
    if (cw < leastW) { if (sides.col) cw = leastW; else { const k = Math.min(ch, cw / g.ratio[0]); oy = (ch - k) / 2; ch = k; } }
    else if (ch < leastH) { if (sides.row) ch = leastH; else { const k = Math.min(cw, ch * g.ratio[1]); ox = (cw - k) / 2; cw = k; } }
    // Strokes keep one weight all over the poster, as long as the letter is neither tiny nor huge.
    const size = Math.min(cw / g.width, ch / g.height);
    const s = clamp(scale, size / STRETCH_BIG, size / g.small);
    if (g.narrow && cw > g.width * s) { ox = (cw - g.width * s) / 2; cw = g.width * s; }
    stamp(g, bx + ox, by + oy, cw, ch, s, g.narrow && g.plain ? 0 : o.lock);
  };
  const stamp = (g: StretchGlyph, x: number, y: number, w: number, h: number, s: number, lock: number) => {
    if (g.picture) { ctx.drawImage(g.picture, x, y, w, h); return; }
    ctx.beginPath();
    pen.draw(ctx, g, x, y, w, h, s, lock);
    ctx.fill();
  };

  let stale = true;
  const sides = { l: false, t: false, r: false, b: false, col: false, row: false };
  return {
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, o.text);
      if (changed.has('font')) stretchCase.delete(o.font); // it may have been read from a stand-in
      if (any('text', 'perRow', 'contrast', 'seed')) plan = planFor(o);
      // Reading the glyphs waits for the first frame, which waits for the font.
      if (any('font', 'text', 'perRow', 'contrast', 'seed', 'weight', 'gap', 'size')) stale = true;
      sim = null;
      return plan.cells.length;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      if (stale) { fit(); stale = false; }
      const { opts: o, score, width: W, height: H } = host;
      const { rows, first, cells } = plan;
      if (now.x.length !== cells.length + rows.length || now.y.length !== rows.length + 1) { now.x = new Float64Array(cells.length + rows.length); now.y = new Float64Array(rows.length + 1); }
      place(t, now);
      if (host.input.touches.length) {
        const s = (sim ??= hands()).at(clock);
        for (let i = 0; i < now.x.length; i++) now.x[i] += s.x[i];
        for (let i = 0; i < now.y.length; i++) now.y[i] += s.y[i];
      }
      tidyAll(now);

      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = o.paper;
      ctx.fillRect(0, 0, W, H);

      const wide = Math.max(0.001, at(score, 'wide', t)), tall = Math.max(0, at(score, 'tall', t));
      // The line everything comes from and goes back to. Shorter means thicker: it is one lump of ink.
      const hair = Math.max(1.5, H * 0.005);
      const line = Math.min(hair / wide, W * wide) * (1 - clamp(tall * 14));
      ctx.fillStyle = o.ink;
      if (line > 0) ctx.fillRect((W - W * wide) / 2, (H - line) / 2, W * wide, line);
      if (H * tall < 0.5) return;
      // The poster is drawn open, and pressed flat as a whole.
      ctx.translate(W / 2, H / 2);
      ctx.scale(wide, tall);
      ctx.translate(-W / 2, -H / 2);

      const star = plan.states[clamp(Math.round(at(score, 'field', t)), 0, plan.states.length - 1)].star;
      const before = plan.states[clamp(Math.round(at(score, 'count', t)), 0, plan.states.length - 1)];
      for (const pass of [0, 1]) for (let r = 0; r < rows.length; r++) {
        const top = now.y[r] * H, high = now.y[r + 1] * H - top;
        if (high < 0.4) continue;
        for (let i = 0; i < rows[r].length; i++) {
          const k = first[r] + i, left = now.x[k + r] * W, broad = now.x[k + r + 1] * W - left;
          if (broad < 0.4) continue;
          if (!pass) { if (k === star) { ctx.fillStyle = o.hot; ctx.fillRect(left, top, broad, high); ctx.fillStyle = o.ink; } continue; }
          sides.l = i === 0; sides.t = r === 0; sides.r = now.x[k + r + 1] > 0.9999; sides.b = now.y[r + 1] > 0.9999;
          sides.col = !before.cols[k] && i > 0; sides.row = !before.bands[r];
          // A character on its way in is wider than its cell so far: the seams are the edges of the door.
          const door = sides.col || sides.row;
          if (door) { ctx.save(); ctx.beginPath(); ctx.rect(left, top, broad, high); ctx.clip(); }
          letter(k, left, top, broad, high, sides);
          if (door) ctx.restore();
        }
      }
    },
  };
}

export const stretch = define({
  id: 'stretch',
  params,
  score: (o) => scoreStretch(planFor(o), o.bpm, o.swing, o.bounce),
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 1.6,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
