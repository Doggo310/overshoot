import {
  InputTrack, Sim, at, clamp, color, define, font, num, text,
  type CommonOptions, type Host, type Renderer, type Values,
} from '../../core';
import { StretchPen, readStretchGlyph, type StretchGlyph } from './glyph';
import { planStretch, scoreStretch, type StretchPlan } from './plan';

/**
 * Stretch: a type poster whose seams move on the beat while every stroke keeps its weight.
 *
 * glyph.ts turns any glyph of any font into a variable-width, variable-height shape. plan.ts writes
 * the choreography. Here the seams are masses on springs, so a cell that swells really pushes its
 * neighbours, and a seam pulled by hand rings when it is let go.
 */
const params = {
  text: text('寸土\nINCH●\n必爭', '文字', { max: 30, multiline: true, hint: '每行一列；●、■ 會變成填滿格子的色塊' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  perRow: num(0, '每列字數', { min: 0, max: 8, step: 1, unit: '字', hint: '0 = 依換行，只有一行時自動排成方塊' }),
  lock: num(1, '筆畫鎖定', { min: 0, max: 1, hint: '1 = 只拉開筆畫之間的空間，0 = 一般的縮放變形' }),
  weight: num(1.35, '筆畫粗細', { min: 0.4, max: 2.2, step: 0.05, unit: '×', hint: '與格子大小無關，整張海報同一個粗細' }),
  contrast: num(0.7, '長短差', { min: 0, max: 1, hint: '主角的格子比鄰居大多少，0 = 平均分配' }),
  gap: num(0.9, '字距', { min: 0, max: 2.5, step: 0.05, unit: '×', hint: '以筆畫粗細為單位' }),
  bpm: num(126, '節拍', { min: 60, max: 180, step: 1, unit: 'BPM', hint: '每一次推擠都落在拍點上' }),
  swing: num(0.2, '搖擺', { min: 0, max: 1, hint: '半拍往後拖多少' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '接縫到位後晃幾下，拖曳放開時也一樣' }),
  paper: color('#bfe6d3', '底色', { clear: true }),
  ink: color('#2b0f2c', '文字顏色'),
  hot: color('#ff4a2e', '色塊顏色', { clear: true }),
};
type Options = Values<typeof params> & CommonOptions;

const planFor = (o: Options) => planStretch({ text: o.text, perRow: o.perRow, contrast: o.contrast, seed: o.seed });

const STEP = 1 / 240;

/** Seams are stored with both walls: a row of n cells has n + 1 of them. Positions are 0..1. */
interface Seams { x: Float64Array; vx: Float64Array; y: Float64Array; vy: Float64Array; grab: { cols: number[]; bands: number[]; cell: number; band: number; px: number; py: number; from: number[] } | null }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new StretchPen();
  const known = new Map<string, StretchGlyph | null>();
  let plan!: StretchPlan;
  let glyphs: (StretchGlyph | null)[] = [];
  let sim!: Sim<Seams>;

  /** Mix two neighbouring states of the plan. Going past the last one, or before the first, carries on in the same direction. */
  const between = (states: number[][], v: number, i: number) => {
    const k = clamp(Math.floor(v), 0, Math.max(0, states.length - 2));
    const a = states[k][i], b = states[Math.min(k + 1, states.length - 1)][i];
    return Math.max(0, a + (b - a) * (v - k));
  };

  /** Pull a chain of seams towards its target widths. Each cell is a spring between two of them. */
  const relax = (x: Float64Array, v: Float64Array, from: number, want: Float64Array, n: number, soft: number, held: (s: number) => number | undefined) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += want[i];
    const push = 900 * soft, home = 700 * soft;
    const drag = 2 * Math.sqrt(push + home) * (0.86 - 0.66 * host.opts.bounce) * (soft < 1 ? 0.7 : 1);
    // Cells that have not opened yet stay shut, however hard the others bounce.
    let shut = n;
    while (shut > 1 && want[shut - 1] === 0) shut--;
    for (let i = shut; i < n; i++) { x[from + i] = 1; v[from + i] = 0; }
    let goal = 0;
    for (let i = 1; i < shut; i++) {
      goal += want[i - 1] / sum;
      const s = from + i;
      const left = x[s] - x[s - 1] - want[i - 1] / sum, right = x[s + 1] - x[s] - want[i] / sum;
      let force = push * (right - left) + home * (goal - x[s]) - drag * v[s];
      const hand = held(s);
      if (hand !== undefined) force += 26000 * (hand - x[s]) - 190 * v[s];
      v[s] += force * STEP;
    }
    for (let i = 1; i < shut; i++) x[from + i] += v[from + i] * STEP;
    // Cells can be squeezed shut but not turned inside out.
    for (let i = 1; i < n; i++) if (x[from + i] < x[from + i - 1]) { x[from + i] = x[from + i - 1]; v[from + i] = Math.max(0, v[from + i]); }
    for (let i = n - 1; i > 0; i--) if (x[from + i] > x[from + i + 1]) { x[from + i] = x[from + i + 1]; v[from + i] = Math.min(0, v[from + i]); }
  };

  const build = () => {
    const { rows, first, cells } = plan;
    const R = rows.length;
    const wantX = new Float64Array(Math.max(...rows.map((r) => r.length)));
    const wantY = new Float64Array(R);
    const seat = (r: number) => first[r] + r; // where row r starts in the seam list
    const aim = (t: number, grab: Seams['grab'], r: number) => {
      const { score } = host;
      const v = at(score, 'cols', t), d = at(score, 'drift', t);
      rows[r].forEach((_, i) => {
        wantX[i] = between(plan.cols, v, first[r] + i) * (i === plan.wide[r] ? 1 + d * 0.22 : 1);
        if (grab && grab.cell === first[r] + i) wantX[i] = wantX[i] * 1.5 + 0.3;
      });
    };
    const aimY = (t: number, grab: Seams['grab']) => {
      const v = at(host.score, 'bands', t), d = at(host.score, 'drift', t);
      for (let r = 0; r < R; r++) wantY[r] = between(plan.bands, v, r) * (r === plan.tall ? 1 : 1 + d * 0.1) * (grab && grab.band === r ? 1.25 : 1);
    };
    const settle = (x: Float64Array, from: number, want: Float64Array, n: number) => {
      let sum = 0, run = 0;
      for (let i = 0; i < n; i++) sum += want[i];
      for (let i = 0; i <= n; i++) { x[from + i] = run / sum; run += want[i] ?? 0; }
      x[from + n] = 1;
    };
    sim = new Sim<Seams>({
      dt: STEP,
      init: () => {
        const s: Seams = { x: new Float64Array(cells.length + R), vx: new Float64Array(cells.length + R), y: new Float64Array(R + 1), vy: new Float64Array(R + 1), grab: null };
        rows.forEach((row, r) => { aim(0, null, r); settle(s.x, seat(r), wantX, row.length); });
        aimY(0, null);
        settle(s.y, 0, wantY, R);
        return s;
      },
      clone: (s) => ({ x: s.x.slice(), vx: s.vx.slice(), y: s.y.slice(), vy: s.vy.slice(), grab: s.grab }),
      advance(s, clock, input: InputTrack) {
        const taken = input.touches.length > 0;
        const t = taken || !host.opts.exit ? Math.min(clock, host.score.hold) : clock;
        const q = input.at(clock);
        if (!q.down) s.grab = null;
        else if (!s.grab) s.grab = take(s, q.x, q.y);
        const g = s.grab;
        const soft = taken && !g && input.touches[0].t <= clock ? 0.4 : 1; // let go by hand, the seams ring slower than they do on the beat
        const hand = (list: number[] | undefined, at0: number, d: number) => (seam: number) => { const k = list ? list.indexOf(seam) : -1; return k < 0 ? undefined : clamp(g!.from[at0 + k] + d, 0.01, 0.99); };
        for (let r = 0; r < R; r++) { aim(t, g, r); relax(s.x, s.vx, seat(r), wantX, rows[r].length, soft, hand(g?.cols, 0, g ? q.x - g.px : 0)); }
        aimY(t, g);
        relax(s.y, s.vy, 0, wantY, R, soft, hand(g?.bands, g ? g.cols.length : 0, g ? q.y - g.py : 0));
      },
    }, host.input);
    /** What a finger at (px, py) has hold of: a seam if one is near, otherwise the whole cell. */
    const take = (s: Seams, px: number, py: number): Seams['grab'] => {
      let r = 0;
      while (r < R - 1 && py > s.y[r + 1]) r++;
      const n = rows[r].length, base = seat(r);
      let c = 0;
      while (c < n - 1 && px > s.x[base + c + 1]) c++;
      const near = (a: number, b: number, size: number) => Math.abs(a - b) * size < 16;
      const col = [c, c + 1].filter((k) => k > 0 && k < n);
      const row = [r, r + 1].filter((k) => k > 0 && k < R);
      const onCol = col.filter((k) => near(px, s.x[base + k], host.width));
      const onRow = row.filter((k) => near(py, s.y[k], host.height));
      const seam = onCol.length || onRow.length;
      const cols = (seam ? onCol : col).map((k) => base + k), bands = seam ? onRow : row;
      return { cols, bands, cell: seam ? -1 : first[r] + c, band: seam ? -1 : r, px, py, from: [...cols.map((k) => s.x[k]), ...bands.map((k) => s.y[k])] };
    };
  };

  // Edges of the coloured field at a (fractional) star: left, top, right, bottom.
  const a = [0, 0, 0, 0], b = [0, 0, 0, 0];
  const cellBox = (s: Seams, i: number, out: number[]) => {
    let r = 0;
    while (r < plan.rows.length - 1 && i >= plan.first[r + 1]) r++;
    out[0] = s.x[i + r];
    out[1] = s.y[r];
    out[2] = s.x[i + r + 1];
    out[3] = s.y[r + 1];
  };
  const fieldBox = (s: Seams, v: number, out: number[], other: number[]) => {
    const k = clamp(Math.floor(v), 0, Math.max(0, plan.stars.length - 2)), f = clamp(v - k);
    cellBox(s, plan.stars[k], out);
    cellBox(s, plan.stars[Math.min(k + 1, plan.stars.length - 1)], other);
    for (let e = 0; e < 4; e++) out[e] += (other[e] - out[e]) * f;
  };
  const now = [0, 0, 0, 0], ago = [0, 0, 0, 0];

  return {
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, o.text);
      if (any('font')) known.clear();
      if (any('text', 'perRow', 'contrast', 'seed')) plan = planFor(o);
      if (any('font', 'text', 'perRow')) {
        glyphs = plan.cells.map((ch) => {
          if (!known.has(ch)) known.set(ch, readStretchGlyph(ch, o.font));
          return known.get(ch)!;
        });
      }
      if (['*', 'text', 'perRow', 'contrast', 'seed', 'bpm', 'swing', 'bounce', 'exit', 'score'].some((k) => changed.has(k))) build();
      return plan.cells.length;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock }) {
      const { opts: o, score, width: W, height: H } = host;
      const s = sim.at(clock);
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = o.paper;
      ctx.fillRect(0, 0, W, H);

      const wide = clamp(at(score, 'wide', t), 0.001, 1);
      const tall = clamp(at(score, 'tall', t));
      const em = Math.sqrt((W * H) / Math.max(4, plan.cells.length)) * 0.9 * o.weight;
      const unit = em * 0.1; // about one stroke
      const w = W * wide, h = H * tall;
      const ox = (W - w) / 2, oy = (H - h) / 2;

      // The line everything comes from and goes back to. Shorter means thicker: it is one lump of ink.
      const hair = Math.max(1.5, H * 0.005);
      const line = Math.min(hair / wide, W * wide) * (1 - clamp(tall * 14));
      ctx.fillStyle = o.ink;
      if (line > 0) ctx.fillRect(ox, (H - line) / 2, w, line);
      if (h < 0.5) return;

      // The field's leading edge goes first and its trailing edge follows: a smear drawn with a ruler.
      fieldBox(s, at(score, 'field', t), now, a);
      fieldBox(s, at(score, 'field', t - 0.06), ago, b);
      const l = Math.min(now[0], ago[0]), u = Math.min(now[1], ago[1]);
      ctx.fillStyle = o.hot;
      ctx.fillRect(ox + l * w, oy + u * h, (Math.max(now[2], ago[2]) - l) * w, (Math.max(now[3], ago[3]) - u) * h);

      ctx.fillStyle = o.ink;
      const pad = (unit * o.gap) / 2;
      const flat = unit * 0.45; // a cell thinner than this has no room for a drawing: it is a bar
      for (let r = 0; r < plan.rows.length; r++) {
        const top = oy + s.y[r] * h, high = (s.y[r + 1] - s.y[r]) * h;
        if (high < 0.4) continue;
        const py = Math.min(pad, high * 0.14);
        for (let i = 0; i < plan.rows[r].length; i++) {
          const k = plan.first[r] + i;
          const g = glyphs[k];
          const left = ox + s.x[k + r] * w, broad = (s.x[k + r + 1] - s.x[k + r]) * w;
          if (!g || broad < 0.4) continue;
          const px = Math.min(pad, broad * 0.14, high * 0.5);
          const cw = broad - px * 2, ch = high - py * 2;
          if (Math.min(cw, ch) < flat) { ctx.fillRect(left + px, top + py, cw, ch); continue; }
          if (g.picture) { ctx.drawImage(g.picture, left + px, top + py, cw, ch); continue; }
          ctx.beginPath();
          pen.draw(ctx, g, left + px, top + py, cw, ch, em / 380, o.lock);
          ctx.fill();
        }
      }
    },
  };
}

export const stretch = define({
  id: 'stretch',
  params,
  score: (o) => scoreStretch(planFor(o), o.bpm, o.swing),
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 1.6,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
