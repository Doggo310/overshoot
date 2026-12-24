import {
  Sim, at, clamp, color, define, font, num, pick, text,
  type CommonOptions, type Host, type Renderer, type Values,
} from '../../core';
import { StretchQuill, drawStretch, stretchDrawn, stretchThin } from './face';
import { STRETCH_BIG, StretchPen, readStretchGlyph, type StretchGlyph } from './glyph';
import { STRETCH_LAGS, planStretch, scoreStretch, type StretchPlan, type StretchState } from './plan';

/**
 * Stretch: letters that make room for each other. Whoever pushes gets the colour and nearly all of the space;
 * the others are squeezed to slivers, and stay letters.
 *
 * face.ts is a typeface without fixed proportions: A to Z and the figures, drawn for whatever box they get.
 * Everything else (Chinese, small print, a font of your own) is read from a font: outline.ts takes a character
 * apart into points and curves, glyph.ts re-proportions it. plan.ts writes the choreography.
 */
const params = {
  text: text('MAKE\nROOM', '文字', { max: 30, multiline: true, hint: '每行一列；●、■ 會變成填滿格子的色塊' }),
  face: pick('drawn', '拉丁字形', { drawn: '內建伸縮字', font: '指定字體' }, { hint: '內建的 A–Z 與數字會依格子重畫，小寫排成大寫' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '用在中文與內建字形沒有的字' }),
  perRow: num(0, '每列字數', { min: 0, max: 10, step: 1, unit: '字', hint: '0 = 依換行，只有一行時自動排成方塊' }),
  weight: num(1, '筆畫粗細', { min: 0.3, max: 2, step: 0.05, unit: '×', hint: '格子太擠時會自動變細' }),
  lock: num(0.3, '筆畫鎖定', { min: 0, max: 1, hint: '1 = 整張海報同一個粗細，0 = 筆畫跟著字的大小走' }),
  square: num(0.3, '方圓', { min: 0, max: 1, hint: '內建字形的轉角：0 = 圓，1 = 方' }),
  contrast: num(0.85, '長短差', { min: 0, max: 1, hint: '推的那一格佔多少，0 = 平均分配' }),
  gap: num(0.14, '縫隙', { min: 0, max: 1.5, step: 0.02, unit: '×', hint: '以筆畫粗細為單位，字與字、字與邊都相同' }),
  bpm: num(132, '節拍', { min: 60, max: 180, step: 1, unit: 'BPM', hint: '每一次推擠都落在拍點上' }),
  bounce: num(0.4, '彈性', { min: 0, max: 1, hint: '接縫到位時衝過頭多少，拖曳放開時也一樣' }),
  paper: color('#f4f4f2', '底色', { clear: true }),
  ink: color('#0a0a0a', '文字顏色', { hint: '翻底時與底色互換' }),
  hot: color('#f0240a', '推擠色', { clear: true, hint: '只給正在推的那一格' }),
};
type Options = Values<typeof params> & CommonOptions;

const planFor = (o: Options) => planStretch({ text: o.text, perRow: o.perRow, contrast: o.contrast, seed: o.seed });

const STEP = 1 / 240;
const TRACED = 300; // glyphs are measured at this font size
const STEM = 64; // stroke of the drawn letters, on the same scale

/** Glyphs already read, by font. Shared by every poster on the page. */
const stretchCase = new Map<string, Map<string, StretchGlyph | null>>();
const stretchGlyphOf = (spec: string, ch: string) => {
  let known = stretchCase.get(spec);
  if (!known) stretchCase.set(spec, (known = new Map()));
  if (known.size > 400) known.clear();
  if (!known.has(ch)) known.set(ch, readStretchGlyph(ch, spec));
  return known.get(ch)!;
};

/** Black or white, whichever is further from the colour under it. */
const stretchOver = (ctx: CanvasRenderingContext2D, under: string, a: string, b: string) => {
  const light = (c: string) => {
    ctx.fillStyle = c;
    const hex = /^#(..)(..)(..)/.exec(ctx.fillStyle as string);
    return hex ? [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * (parseInt(hex[i + 1], 16) / 255) ** 2.2, 0.05) : 1.05;
  };
  const u = light(under), ratio = (c: string) => { const l = light(c); return Math.max(l, u) / Math.min(l, u); };
  return ratio(a) >= ratio(b) ? a : b;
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
  const pen = new StretchPen(), quill = new StretchQuill();
  let plan!: StretchPlan;
  let glyphs: (StretchGlyph | null)[] = [];
  let drawn: string[] = []; // the character in face.ts, or nothing
  let grids: Grid[] = []; // one per state of the plan
  let further: Grid[] = []; // where each of them creeps to
  let poses: Grid[] = []; // between the two, right now
  let done = new Float64Array(0), least = new Float64Array(0);
  let lags: { x: number[]; y: number[] }[] = [];
  let sim: Sim<Pull> | null = null;
  let scale = 1; // px per traced pixel: the same for the whole poster
  let pad = 0; // half the space between two characters
  let stem = 1; // stroke of the poster, in px
  let over = '';

  const seat = (r: number) => plan.first[r] + r; // where row r starts in the seam list

  /** Turn what the plan wants into seam positions on this stage. */
  const fit = () => {
    const { opts: o, width: W, height: H } = host;
    const { rows, first, cells } = plan;
    const R = rows.length;
    drawn = cells.map((ch) => (o.face === 'drawn' && ch ? stretchDrawn(ch) : ''));
    glyphs = cells.map((ch, i) => (drawn[i] ? null : stretchGlyphOf(o.font, ch)));
    scale = (Math.sqrt((W * H) / Math.max(4, cells.length)) * 0.9 * o.weight) / TRACED;
    const strokes = glyphs.filter((g): g is StretchGlyph => !!g && !g.still).map((g) => g.stroke).sort((a, b) => a - b);
    if (drawn.some(Boolean)) strokes.fill(STEM);
    stem = (strokes[strokes.length >> 1] ?? STEM) * scale;
    pad = (Math.min(stem, Math.min(W, H) * 0.09) * o.gap) / 2;
    const edge = pad; // the poster has the same margin as its gutters
    const limits = (i: number, h: number, calm = false): [number, number] => {
      const g = glyphs[i];
      if (drawn[i]) { const least = Math.max(W * 0.012, 5) + pad * 2; return [least, stretchThin(drawn[i]) ? stem * 1.6 + pad * 2 : 1e6]; }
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
        if (wants.every((w, i) => w <= 0 || drawn[first[r] + i])) return [H * 0.03, H * 4];
        const total = (h: number, side: 0 | 1) => wants.reduce((s, w, i) => s + (w > 0 ? limits(first[r] + i, h, calm)[side] : 0), 0);
        const solve = (side: 0 | 1) => { let a = 0, b = H * 4; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (total(m, side) < W - edge * 2) a = m; else b = m; } return b; };
        // A row of marks cannot fill the width at any height.
        return [Math.max((H * 0.52) / R, total(H, 1) < W - edge * 2 ? 0 : solve(1)), solve(0)];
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
    grids = plan.states.map(lay);
    // Whoever has the most goes on taking a little more.
    further = plan.states.map((s) => {
      const grow = (v: number[], k: number) => v.map((w, i) => (i === k ? w * 1.22 : w));
      const all = rows.map((_, r) => { const v = s.cols.slice(first[r], first[r] + rows[r].length); return grow(v, v.indexOf(Math.max(...v))); });
      return lay({ ...s, cols: all.flat(), bands: grow(s.bands, s.bands.indexOf(Math.max(...s.bands))) });
    });
    poses = grids.map(({ x, y }) => ({ x: x.slice(), y: y.slice() }));
    done = new Float64Array(plan.beats.length * STRETCH_LAGS);
    least = new Float64Array(Math.max(R, ...rows.map((row) => row.length)));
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

  /**
   * The choreography alone: where every seam is at time t. A seam adds up what each hit has done to it so far.
   * Hits may run into one another and seams may lag as they like: nothing is ever reset, so nothing can jump.
   */
  const place = (t: number, out: Grid) => {
    const { score } = host;
    const n = lags.length, creep = at(score, 'creep', t);
    for (let k = 0; k <= n; k++) for (const axis of ['x', 'y'] as const) {
      const a = grids[k][axis], b = further[k][axis], to = poses[k][axis];
      for (let s = 0; s < a.length; s++) to[s] = a[s] + (b[s] - a[s]) * creep;
    }
    // How much of hit j has reached a seam that answers `lag` steps late: 0 before, 1 after, past 1 on the overshoot.
    for (let lag = 0; lag < STRETCH_LAGS; lag++) {
      const k = Math.round(at(score, 'count', t, lag)), f = at(score, 'push', t, lag);
      for (let j = 0; j < n; j++) done[j * STRETCH_LAGS + lag] = k < j ? 0 : k > j ? 1 : f;
    }
    const row = (axis: 'x' | 'y', from: number, cells: number) => {
      const v = out[axis], end = from + cells;
      for (let s = from; s <= end; s++) {
        v[s] = poses[0][axis][s];
        for (let j = 0; j < n; j++) v[s] += (poses[j + 1][axis][s] - poses[j][axis][s]) * done[j * STRETCH_LAGS + lags[j][axis][s]];
      }
      // Seams arrive one after another. In between, no cell is squeezed below what it would have if they all kept
      // time: whichever lag gives it least. Those shares never add up to more than there is.
      least.fill(1, 0, cells);
      for (let lag = 0; lag < STRETCH_LAGS; lag++) {
        for (let i = 0, left = 0; i < cells; i++) {
          let right = poses[0][axis][from + i + 1];
          for (let j = 0; j < n; j++) right += (poses[j + 1][axis][from + i + 1] - poses[j][axis][from + i + 1]) * clamp(done[j * STRETCH_LAGS + lag]);
          least[i] = Math.min(least[i], Math.max(0, right - left) * 0.85);
          left = right;
        }
      }
      for (let i = 0; i < cells - 1; i++) v[from + i + 1] = Math.max(v[from + i + 1], (i ? v[from + i] : 0) + least[i]);
      for (let i = cells - 1; i > 0; i--) v[from + i] = Math.min(v[from + i], (i === cells - 1 ? 1 : v[from + i + 1]) - least[i]);
    };
    plan.rows.forEach((cells, r) => row('x', seat(r), cells.length));
    row('y', 0, plan.rows.length);
  };
  /** Seams push one another but never cross, and never leave the stage: no letter is cut by its edge. */
  const tidy = (v: Float64Array, from: number, n: number) => {
    v[from] = 0;
    v[from + n] = 1;
    for (let i = 1; i < n; i++) v[from + i] = clamp(v[from + i], v[from + i - 1], 1);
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

  /** One character in its cell (x, y, w, h). `swap`: the cell is opening or closing, and may be thinner than its character likes. */
  const letter = (i: number, x: number, y: number, w: number, h: number, heft: number, swap: boolean) => {
    const g = glyphs[i], o = host.opts, W = host.width, H = host.height;
    if (!g && !drawn[i]) return;
    // Cells at the wall keep the same distance from it as from their neighbours.
    const wall = (d: number) => pad * clamp(1 - d / (pad * 3 + 1));
    const tight = Math.min(1, w / (pad * 6 + 1), h / (pad * 6 + 1)); // a cell that is hardly open has hardly any margin
    const bx = x + (pad + wall(x)) * tight, by = y + (pad + wall(y)) * tight;
    let cw = x + w - (pad + wall(W - x - w)) * tight - bx, ch = y + h - (pad + wall(H - y - h)) * tight - by;
    if (cw < 0.5 || ch < 0.5) return;
    if (drawn[i]) {
      ctx.beginPath();
      drawStretch(quill, ctx, drawn[i], bx, by, cw, ch, stem / o.weight, o.weight * heft, o.lock, o.square);
      ctx.fill();
      return;
    }
    if (!g) return;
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
    let ox = 0, oy = 0, fx = 1, fy = 1;
    const leastW = g.ratio[0] * ch, leastH = cw / g.ratio[1];
    if (cw < leastW) { if (swap) { fx = cw / leastW; cw = leastW; } else { const k = Math.min(ch, cw / g.ratio[0]); oy = (ch - k) / 2; ch = k; } }
    else if (ch < leastH) { if (swap) { fy = ch / leastH; ch = leastH; } else { const k = Math.min(cw, ch * g.ratio[1]); ox = (cw - k) / 2; cw = k; } }
    // Strokes keep one weight all over the poster, as long as the letter is neither tiny nor huge.
    const size = Math.min(cw / g.width, ch / g.height);
    const s = clamp(scale * heft, size / STRETCH_BIG, size / g.small);
    if (g.narrow && cw > g.width * s) { ox = (cw - g.width * s) / 2; cw = g.width * s; }
    const pressed = fx < 1 || fy < 1;
    if (pressed) { ctx.save(); ctx.translate(bx, by); ctx.scale(fx, fy); ctx.translate(-bx, -by); }
    stamp(g, bx + ox, by + oy, cw, ch, s, g.narrow && g.plain ? 0 : o.lock);
    if (pressed) ctx.restore();
  };
  const stamp = (g: StretchGlyph, x: number, y: number, w: number, h: number, s: number, lock: number) => {
    if (g.picture) { ctx.drawImage(g.picture, x, y, w, h); return; }
    ctx.beginPath();
    pen.draw(ctx, g, x, y, w, h, s, lock);
    ctx.fill();
  };

  let stale = true;
  return {
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, o.text);
      over = o.hot === 'transparent' ? o.ink : stretchOver(ctx, o.hot, o.ink, o.paper === 'transparent' ? '#ffffff' : o.paper);
      if (changed.has('font')) stretchCase.delete(o.font); // it may have been read from a stand-in
      if (any('text', 'perRow', 'contrast', 'seed')) plan = planFor(o);
      // Reading the glyphs waits for the first frame, which waits for the font.
      if (any('font', 'face', 'text', 'perRow', 'contrast', 'seed', 'weight', 'gap', 'size')) stale = true;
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
      const flip = at(score, 'flip', t) > 0.5 && o.paper !== 'transparent' && o.ink !== 'transparent';
      ctx.fillStyle = flip ? o.ink : o.paper;
      ctx.fillRect(0, 0, W, H);

      const last = plan.states.length - 1;
      const pushing = Math.round(at(score, 'field', t)), star = pushing < 0 ? -1 : plan.states[Math.min(pushing, last)].star;
      const k0 = clamp(Math.round(at(score, 'count', t)), 0, last - 1);
      /** Opening or closing, or only just done with it: some seams are late. */
      const swaps = (shut: (s: StretchState) => boolean) => shut(plan.states[Math.max(0, k0 - 1)]) || shut(plan.states[k0]) || shut(plan.states[k0 + 1]);
      const heft = Math.max(0.05, at(score, 'heft', t));
      for (let r = 0; r < rows.length; r++) {
        const top = now.y[r] * H, high = now.y[r + 1] * H - top;
        if (high < 0.4) continue;
        for (let i = 0; i < rows[r].length; i++) {
          const k = first[r] + i, left = now.x[k + r] * W, broad = now.x[k + r + 1] * W - left;
          if (broad < 0.4) continue;
          if (k === star) { ctx.fillStyle = o.hot; ctx.fillRect(left, top, broad, high); }
          ctx.fillStyle = flip ? o.paper : k === star ? over : o.ink;
          letter(k, left, top, broad, high, heft, swaps((s) => !s.cols[k] || !s.bands[r]));
        }
      }
    },
  };
}

export const stretch = define({
  id: 'stretch',
  params,
  score: (o) => scoreStretch(planFor(o), o.bpm, o.bounce),
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 1.6,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
