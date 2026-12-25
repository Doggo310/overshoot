import {
  Sim, clamp, colors, define, fitText, font, mediaKit, media, measurer, num, pick, scrollKit, scrollParams, text,
  type CommonOptions, type Host, type Renderer, type TextBlock, type Values,
} from '../../core';
import { runaroundMeasure, runaroundSet, runaroundUnits, type RunaroundGrid, type RunaroundPage, type RunaroundType, type RunaroundUnit } from './set';
import { runaroundBroken, runaroundCut, runaroundDisc, runaroundLetter, runaroundPlace, runaroundReach, runaroundSpan, runaroundSquare, type RunaroundStone } from './stone';
import { RUNAROUND_DT, runaroundBall, runaroundPace, runaroundPull, runaroundRest, runaroundScore, type RunaroundBall, type RunaroundHand, type RunaroundStations } from './way';

/**
 * Runaround: a page of justified text with a heavy thing in it. The thing falls, bounces on a line, rolls along it and ends as
 * the full stop of the headline; the text is set again round its outline for every moment.
 *
 * set.ts composes the page, stone.ts knows the outline, way.ts moves the ball. The words of one moment are a weighted mean of
 * the pages just before and just after it. A word that changes lines columns slide as blocks, so nothing ever flies across the text.
 */
const params = {
  ...scrollParams,
  title: text('No moss', '標題', { max: 60, multiline: true, hint: '不用寫句點，石頭會停在那裡' }),
  body: text(
    'A rolling stone gathers no moss. Nobody mentions what it loses.\nNo stone starts round. It breaks off a cliff with corners, and falls into a river with all of them.\nThen it is knocked. A corner sticks out, so the corner is hit first, and it has less rock behind it to take the blow. It chips. The flat sides are hardly touched.\nFor a long while the stone loses its edges and almost none of its width. Only when the last flat side has gone does it begin to shrink, evenly, from all round. A river makes things round first and small later.\nSo a pebble is a kind of clock. Sharp gravel has only just set out; a smooth stone has come a long way. In 2012 a rover on Mars photographed rounded pebbles in old rock, too large for any wind to carry. Water had rolled them there, in a stream between ankle and hip deep, more than three billion years ago.\nPick one up. It turns easily in the hand, and every side of it is the same side. All that is missing is everything that stuck out.',
    '內文', { max: 6000, multiline: true, hint: '換行 = 新段落；字級自動配到剛好一頁' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '標題字體'),
  face: font('400 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '內文字體'),
  shape: pick('stone', '形狀', { stone: '石頭（越滾越圓）', disc: '圓', square: '方', letter: '一個字', cut: '圖片去背外形' }),
  sign: text('&', '哪個字', { max: 8, hint: '形狀選「一個字」時用' }),
  picture1: media('', '圖一', { hint: '貼在石頭上；去背的圖可以直接當外形。留空 = 純色' }),
  ball: num(0.34, '石頭大小', { min: 0.12, max: 0.5, step: 0.01, unit: '×' }),
  gap: num(0.62, '文字讓開', { min: 0.1, max: 2, step: 0.02, unit: 'em', hint: '石頭和文字之間的距離' }),
  cols: num(0, '欄數', { min: 0, max: 5, step: 1, hint: '0 = 依寬度決定' }),
  pages: num(0, '內文分幾屏', { min: 0, max: 6, step: 1, hint: '0 = 播放時一屏、捲動時兩屏；字太多會自己加' }),
  colors: colors(['#f4f4f2', '#0a0a0a', '#f0240a'], '底、字、石頭'),
};
type Options = Values<typeof params> & CommonOptions;

/** Seconds the words look ahead and behind. */
const RUNAROUND_LEAD = 0.075, RUNAROUND_LAG = 0.15, RUNAROUND_STEP = 1 / 60;

interface RunaroundPlan {
  type: RunaroundType;
  grid: RunaroundGrid;
  head: TextBlock | null;
  /** Middle of the headline block on the stage. */
  hx: number;
  hy: number;
  /** Ink of each headline line. */
  bars: { x0: number; x1: number; top: number; bottom: number }[];
  at: RunaroundStations;
  /** First line that carries the ball, for each of the two floors in the text. */
  under: [number, number];
  stone: RunaroundStone;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas(), ctx = canvas.getContext('2d')!;
  const layer = document.createElement('canvas').getContext('2d')!;
  const ruler = document.createElement('canvas').getContext('2d')!;
  ruler.textRendering = 'geometricPrecision';
  let units: RunaroundUnit[] = [];
  let plan: RunaroundPlan;
  let placed: Float64Array = new Float64Array(0);
  let now = { t: 0, limit: 0 };
  let seen: { x: number; y: number; r: number } | null = null;

  /* ---- the page ---- */

  const stoneFor = (turns: number[]): RunaroundStone => {
    const o = host.opts;
    if (o.shape === 'disc') return runaroundDisc();
    if (o.shape === 'square') return runaroundSquare();
    if (o.shape === 'letter') return runaroundLetter(o.sign, o.font);
    if (o.shape === 'cut' && o.picture1) return runaroundCut(host.plate('picture1', 600, 600).canvas);
    // A flat side is down wherever it rests.
    return runaroundBroken(o.seed, turns.map((a) => Math.PI / 2 - a));
  };

  /** The free pieces of a line: the column, without the headline and without the stone. */
  const freeFor = (p: Pick<RunaroundPlan, 'type' | 'grid' | 'bars'>, line: Float64Array | null, page: number) => {
    const { type, grid } = p, gap = host.opts.gap * type.size, H = host.height;
    const memo = new Map<number, [number, number] | null>();
    return (row: number, spread: number, from: number, to: number) => {
      const y = grid.base[row], out = [from, to];
      const take = (a: number, b: number) => {
        for (let i = 0; i < out.length; i += 2) {
          if (b <= out[i] || a >= out[i + 1]) continue;
          const l = [out[i], a], r = [b, out[i + 1]];
          out.splice(i, 2, ...(l[1] - l[0] > 1 ? l : []), ...(r[1] - r[0] > 1 ? r : []));
          i -= 2;
          if (i < -1 && !out.length) return;
        }
      };
      if (spread === grid.spreads - 1) for (const b of p.bars) if (y + type.descent > b.top - type.size * 0.55 && y - type.x < b.bottom) take(b.x0 - type.size, b.x1 + type.size * 0.9);
      if (line) {
        const key = spread * 1000 + row;
        let hit = memo.get(key);
        if (hit === undefined) {
          const up = (spread - page) * H;
          memo.set(key, (hit = runaroundSpan(line, y + up - type.x - gap * 0.55, y + up + type.descent * 0.4 + gap * 0.45)));
        }
        if (hit) take(hit[0] - gap, hit[1] + gap);
      }
      return out;
    };
  };

  const build = () => {
    const { opts: o, width: W, height: H } = host;
    const m = clamp(Math.min(W, H) * 0.045, 16, 48), mean = Math.sqrt(W * H);
    const r = Math.min(o.ball * mean, W * (o.ball + 0.02), H * 0.8) / 2;
    const cjk = units.filter((u) => u.cjk).length > units.length / 2;
    // The headline and its full stop share the width.
    let head: TextBlock | null = null, hx = m, hy = 0;
    const bars: RunaroundPlan['bars'] = [];
    let end = m;
    if (o.title.trim()) {
      head = fitText(o.title.trim(), { font: o.font, tracking: -0.035, leading: 0.86 }, { width: Math.max(40, W - 2 * m - r * 2), height: H * 0.36, max: mean * 0.3 });
      const last = head.lines[head.lines.length - 1], pen = measurer(o.font, head.size);
      hy = H - m - last.y;
      const first = head.glyphs[0];
      if (first) hx = m + pen.measureText(first.ch).actualBoundingBoxLeft; // the stem stands on the margin, not its side bearing
      for (const l of head.lines) {
        const g = head.glyphs.slice(l.from, l.to);
        if (!g.length) continue;
        let top = 0, bottom = 0;
        for (const q of g) { const b = pen.measureText(q.ch); top = Math.max(top, b.actualBoundingBoxAscent); bottom = Math.max(bottom, b.actualBoundingBoxDescent); }
        const z = g[g.length - 1], x1 = hx + z.x + pen.measureText(z.ch).actualBoundingBoxRight;
        bars.push({ x0: m, x1, top: hy + l.y - top, bottom: hy + l.y + bottom });
        end = x1;
      }
      end += head.size * 0.05;
    } else end = W - m - r * 2;
    const x2 = Math.min(end + r, W - m * 0.5 - r);

    const compose = (type: RunaroundType, spreads: number): RunaroundPlan => {
      const s = type.size;
      let cols = Math.round(o.cols);
      if (!cols) cols = clamp(Math.round((W - 2 * m) / (s * (cjk ? 19 : 18.5))), 1, W < 520 ? 1 : W > H * 1.3 ? 4 : 2);
      const gutter = Math.max(s * 1.5, W * 0.024), colW = (W - 2 * m - gutter * (cols - 1)) / cols;
      const rows = Math.max(2, Math.round((H - 2 * m - type.cap) / (s * (cjk ? 1.62 : 1.38))) + 1), lead = (H - 2 * m - type.cap) / (rows - 1);
      const grid: RunaroundGrid = { cols, rows, spreads, colX: Array.from({ length: cols }, (_, i) => m + i * (colW + gutter)), colW, base: Array.from({ length: rows }, (_, i) => m + type.cap + i * lead), lead, turn: colW + s * 1.6 };
      // The ball stands on the letters of a line, not on its baseline.
      const stand = (row: number) => grid.base[row] - type.x - s * 0.16;
      const top = bars.length ? bars[0].top : H - m - r;
      let low = rows - 1;
      while (low > 1 && grid.base[low] + type.descent > top - s * 0.55) low--;
      const row1 = Math.max(1, low);
      let row0 = 0;
      while (row0 < row1 && stand(row0) - r * 2 < m * 0.8) row0++;
      const x0 = cols === 1 ? W - m - r : cols === 2 ? W * 0.655 : grid.colX[cols - 1] - gutter / 2 + r * 0.16;
      const x1 = cols === 1 ? m + r * 1.04 : cols === 2 ? W * 0.47 : grid.colX[1] - gutter / 2 + r * 0.3;
      const stations: RunaroundStations = { x: [x0, x1, x2], floor: [stand(row0), stand(row1), bars.length ? hy + head!.lines[head!.lines.length - 1].y : H - m], r, height: H };
      return { type, grid, head, hx, hy, bars, at: stations, under: [row0, row1], stone: stoneFor([(x0 - x2) / r, (x1 - x2) / r]) };
    };
    /** Lines too many, at the fullest of the moments that matter. */
    const over = (p: RunaroundPlan) => {
      let most = -Infinity;
      for (const [k, wear] of [[0, 0], [1, 0.5], [2, 1]] as const) {
        const turn = (p.at.x[k] - p.at.x[2]) / r, line = p.stone.outline(wear);
        const page = k ? p.grid.spreads - 1 : 0;
        const set = runaroundSet(p.type, p.grid, freeFor(p, runaroundPlace(line, r, turn, p.at.x[k], p.at.floor[k] - runaroundReach(line, turn) * r + (k < 2 ? p.type.size * 0.22 : 0), new Float64Array(0)), page));
        most = Math.max(most, set.used - p.grid.rows * p.grid.cols * p.grid.spreads);
      }
      return most;
    };
    const least = Math.max(W, H) >= 800 ? 12.5 : 9.6, large = mean * (cjk ? 0.034 : 0.032);
    let spreads = Math.round(o.pages) || (host.scrolled ? 2 : 1);
    const rough = runaroundMeasure(units, o.face, 100, ruler);
    const scaled = (s: number): RunaroundType => {
      const f = s / 100, by = (a: Float64Array) => a.map((v) => v * f);
      return { ...rough, size: s, w: by(rough.w), left: by(rough.left), right: by(rough.right), hyphen: rough.hyphen * f, space: rough.space * f, cap: rough.cap * f, x: rough.x * f, descent: rough.descent * f };
    };
    let size = least;
    for (;; spreads++) {
      const fits = (s: number) => over(compose(scaled(s), spreads)) <= -1;
      if (!fits(least)) { if (spreads < 12) continue; break; }
      let lo = least, hi = Math.max(least, large);
      if (fits(hi)) lo = hi;
      else for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      size = lo;
      break;
    }
    // Measured again at its real size; a face may be drawn differently when it is small.
    for (let i = 0; i < 6; i++, size *= 0.985) {
      plan = compose(runaroundMeasure(units, o.face, size, ruler), spreads);
      if (over(plan) <= -1) break;
    }
  };

  /* ---- time ---- */

  const reach = (turn: number, wear: number) => runaroundReach(plan.stone.outline(wear), turn);
  const chosen = (t: number) => runaroundBall(host.score, t, plan.at, plan.type.size, reach);
  const sim = new Sim<RunaroundHand>({
    dt: RUNAROUND_DT, every: 24, init: runaroundRest, clone: (s) => ({ ...s }),
    advance: (s, t, input) => runaroundPull(s, t, input, { w: host.width, h: host.height, r: plan.at.r, em: plan.type.size, home: (q) => chosen(host.scrolled ? now.t : Math.min(q, now.limit)) }),
  }, host.input);
  /** The ball at `clock`: what the score says, and what a hand has added. */
  const ballAt = (t: number, clock: number): RunaroundBall => {
    const b = chosen(t);
    if (!host.input.touches.length) return b;
    const h = sim.at(Math.max(0, clock));
    b.x += h.x;
    b.y += h.y + (h.y ? 0 : h.sag);
    b.turn += h.x / plan.at.r;
    b.sag = b.sag * clamp(1 + (h.y * 3) / plan.at.r) + h.sag;
    return b;
  };
  const pageFor = (b: RunaroundBall): RunaroundPage => {
    placed = runaroundPlace(plan.stone.outline(b.wear), plan.at.r, b.turn, b.x, b.y, placed);
    return runaroundSet(plan.type, plan.grid, freeFor(plan, placed, b.page));
  };

  /** Pages on a fixed raster of moments; each is composed once. */
  let kept = new Map<number, RunaroundPage>();
  const pageAt = (k: number): RunaroundPage => {
    const key = now.limit === host.score.hold ? k + 1e6 : k;
    let p = kept.get(key);
    if (!p) {
      if (kept.size > 900) kept.clear();
      const c = Math.max(0, k * RUNAROUND_STEP);
      kept.set(key, (p = pageFor(ballAt(Math.min(c, now.limit), c))));
    }
    return p;
  };
  /** Where the words are: place on the line, line, room between letters, and how far that is from a moment ago. */
  let X = new Float64Array(0), Y = X, dX = X, dY = X, hair = X;
  /** The same on the way there: places added up from page to page. */
  let cx = X, cy = X, ax = X, ay = X;
  /**
   * The way from one page to the next. The text is a ribbon: a word runs along its line, out at one edge of the column, behind the
   * stone if that is where it leads, and in at the other edge one line on. When a whole block has to give way by a line or more
   * it slides up or down instead. Neighbours always choose alike, so their order is kept and nothing collides.
   * A place (x, line) and (x - turn, line + 1) are the same place.
   */
  const step = (from: RunaroundPage, to: RunaroundPage) => {
    const { turn } = plan.grid;
    let slide = 0;
    for (let i = 0; i < cx.length; i++) {
      const way = to.x[i] - from.x[i] + (to.line[i] - from.line[i]) * turn;
      if (units[i].joint === 'para' || Math.abs(way - slide * turn) > turn * 0.8) slide = Math.round(way / turn);
      cx[i] += way - slide * turn;
      cy[i] += slide;
    }
  };
  const bell = (q: number) => {
    const p = (q - (RUNAROUND_LAG - RUNAROUND_LEAD) / 2) / ((RUNAROUND_LAG + RUNAROUND_LEAD) / 2), v = 1 - p * p;
    return v > 0 ? v * v : 0;
  };
  /** Words have mass: where they are is a mean over the pages around this moment, with a bell for weights. */
  const blend = (clock: number) => {
    const n = X.length, ago = clock - 1 / 60;
    for (const a of [X, Y, dX, dY, hair]) a.fill(0);
    let sum = 0, sum0 = 0, before: RunaroundPage | null = null;
    for (let k = Math.ceil((ago - RUNAROUND_LAG) / RUNAROUND_STEP); k * RUNAROUND_STEP < clock + RUNAROUND_LEAD; k++) {
      const p = pageAt(k), w = bell(clock - k * RUNAROUND_STEP), w0 = bell(ago - k * RUNAROUND_STEP);
      if (before) step(before, p);
      else { cx.set(p.x); cy.set(p.line); }
      before = p;
      sum += w;
      sum0 += w0;
      for (let i = 0; i < n; i++) {
        X[i] += cx[i] * w;
        Y[i] += cy[i] * w;
        dX[i] += cx[i] * w0;
        dY[i] += cy[i] * w0;
        hair[i] += p.track[i] * w;
      }
    }
    for (let i = 0; i < n; i++) {
      X[i] /= sum;
      Y[i] /= sum;
      hair[i] /= sum;
      // The shutter is open for half of a sixtieth of a second.
      dX[i] = (X[i] - dX[i] / sum0) / 2;
      dY[i] = (Y[i] - dY[i] / sum0) / 2;
    }
  };

  /** For scrolling there is no before and after, only the hand on the wheel: the words follow the page in real time and then stand. */
  let trail: { page: RunaroundPage; when: number } | null = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const follow = (b: RunaroundBall) => {
    const p = pageFor(b), when = performance.now(), n = X.length;
    hair.set(p.track);
    if (trail && !calm.matches) {
      step(trail.page, p);
      const k = 1 - Math.exp(-Math.min(0.05, (when - trail.when) / 1000) / 0.045);
      let left = 0;
      for (let i = 0; i < n; i++) {
        ax[i] += (cx[i] - ax[i]) * k;
        ay[i] += (cy[i] - ay[i]) * k;
        X[i] += (ax[i] - X[i]) * k;
        Y[i] += (ay[i] - Y[i]) * k;
        left = Math.max(left, Math.abs(cx[i] - X[i]), Math.abs(cy[i] - Y[i]) * 20);
      }
      trail = { page: p, when };
      if (left > 0.2) return host.invalidate();
    }
    for (const a of [X, ax, cx]) a.set(p.x);
    for (const a of [Y, ay, cy]) a.set(p.line);
    trail = { page: p, when };
  };

  /* ---- drawing ---- */

  return {
    layout(changed) {
      const o = host.opts;
      if (changed.has('*') || changed.has('body')) units = runaroundUnits(o.body);
      if (X.length !== units.length) [X, Y, dX, dY, hair, cx, cy, ax, ay] = Array.from({ length: 9 }, () => new Float64Array(units.length));
      host.needFont(o.font, o.title + o.sign);
      host.needFont(o.face, o.body || 'x');
      build();
      trail = null;
      kept = new Map();
      sim.forget(0);
      return plan.grid.spreads;
    },
    onInput(t) {
      sim.forget(t);
      for (const k of kept.keys()) if ((k > 5e5 ? k - 1e6 : k) * RUNAROUND_STEP > t - 1e-6) kept.delete(k);
    },
    grab: (x, y) => !!seen && Math.hypot(x * host.width - seen.x, y * host.height - seen.y) < Math.max(seen.r * 1.12, 26),
    draw({ t, clock, still }) {
      const { width: W, height: H, opts: o } = host, { type, grid, at: st } = plan, s = type.size;
      const [paper = '#f4f4f2', ink = '#0a0a0a', red = '#f0240a'] = o.colors, px = canvas.width / W;
      now = { t, limit: !host.scrolled && o.exit && t >= clock ? host.score.end : host.score.hold };
      const film = !host.scrolled, b = ballAt(t, clock);
      seen = { x: b.x, y: b.y, r: st.r };
      let blurred = false;
      if (film) {
        blend(clock);
        for (let i = 0; i < X.length && !blurred; i++) blurred = Math.abs(dX[i]) + Math.abs(dY[i]) * grid.lead > 0.6;
      } else follow(b);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.textRendering = 'geometricPrecision';
      ctx.fontKerning = 'normal';
      ctx.fillStyle = ink;

      /** How far a point of the page gives way under the ball: lines below it follow less and less. */
      const under = b.floor < 2 ? grid.base[plan.under[b.floor]] : Infinity;
      const give = (x: number, y: number) => {
        if (y < under - 1) return 0;
        const q = (x - b.x) / (st.r * 1.1), deep = (y - under) / grid.lead;
        if (Math.abs(q) > 3 || deep > 14) return 0;
        return Math.exp(-q * q) * (b.sag * Math.exp(-deep / 3.2) + b.lean * q * 1.3 * Math.exp(-deep / 2.4));
      };

      /* text */
      ctx.save();
      ctx.setTransform(px, 0, 0, px, 0, 0);
      ctx.beginPath();
      const hang = s * 0.32, sky = grid.base[0] - type.cap - s * 0.3, foot = grid.base[grid.rows - 1] + s * 0.45;
      for (let q = Math.floor(b.page); q <= Math.ceil(b.page); q++) for (const x of grid.colX) ctx.rect(x - hang, sky + (q - b.page) * H, grid.colW + hang * 2, foot - sky);
      ctx.clip();
      ctx.font = o.face.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, `$1${s}px `);
      const bends = !!(b.sag || b.lean) && b.floor < 2;
      const lay = (i: number, x0: number, l0: number, alpha: number) => {
        const w = type.w[i] + hair[i] * units[i].chars.length, turns = Math.floor((x0 + hang) / grid.turn);
        // At the end of a line a word leaves through the edge of the column and comes in at the next. So does a line at the foot of it.
        for (let x = x0 - turns * grid.turn, line = l0 + turns; x + w > -hang; x -= grid.turn, line++) {
          if (x > grid.colW + hang) continue;
          const part = Math.floor(line / grid.rows), low = line - part * grid.rows;
          for (let c = part, row = low; row > -1.2; c++, row -= grid.rows) {
            if (c < 0 || c >= grid.cols * grid.spreads) continue;
            const y0 = grid.base[0] + row * grid.lead + (Math.floor(c / grid.cols) - b.page) * H, at = grid.colX[c % grid.cols] + x;
            if (y0 < -s || y0 > H + s * 2) continue;
            if (alpha !== 1) ctx.globalAlpha = alpha;
            const y = bends ? y0 + give(at + w / 2, y0) : y0, slope = bends ? (give(at + w / 2 + 2, y0) - give(at + w / 2 - 2, y0)) / 4 : 0;
            if (Math.abs(slope) > 0.002) {
              const p = Math.cos(slope) * px, q = Math.sin(slope) * px;
              ctx.setTransform(p, q, -q, p, (at + w / 2) * px, y * px);
              word(i, -w / 2, 0);
              ctx.setTransform(px, 0, 0, px, 0, 0);
            } else word(i, at, y);
            if (alpha !== 1) ctx.globalAlpha = 1;
          }
        }
      };
      const word = (i: number, x: number, y: number) => {
        const { chars, s: str } = units[i];
        if (hair[i] < 0.01) ctx.fillText(str, x, y);
        else for (let k = 0; k < chars.length; k++) ctx.fillText(chars[k], x + type.letters[i][k] + hair[i] * k, y);
        // Where a divided word has come apart, there is a hyphen in the gap.
        if (units[i + 1]?.joint !== 'divide') return;
        const end = type.w[i] + hair[i] * chars.length;
        if (X[i + 1] + Math.round(Y[i + 1] - Y[i]) * grid.turn - X[i] - end > type.hyphen * 0.9) ctx.fillText('-', x + end, y);
      };
      const most = still ? 14 : 5;
      if (blurred) ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < units.length; i++) {
        const run = blurred ? Math.hypot(dX[i], dY[i] * grid.lead) * px : 0, n = run > 0.6 ? Math.min(most, Math.ceil(run / 1.5) + 1) : 1;
        if (n === 1) lay(i, X[i], Y[i], 1);
        else for (let j = 0; j < n; j++) { const q = (j + 0.5) / n - 0.5; lay(i, X[i] + dX[i] * q, Y[i] + dY[i] * q, 1 / n); }
      }
      // What is on its way keeps clear of the stone and of the headline.
      const line = plan.stone.outline(b.wear), clear = Math.min(o.gap * 0.6, 0.4) * s;
      ctx.globalCompositeOperation = 'destination-out';
      for (const q of plan.bars) ctx.fillRect(0, q.top - clear - (b.page - grid.spreads + 1) * H, q.x1 + clear, q.bottom - q.top + clear * 2);
      ctx.beginPath();
      runaroundPlace(line, st.r, b.turn, b.x, b.y, placed).forEach((v, i, all) => { if (!(i % 2)) ctx.lineTo(v, all[i + 1]); });
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = clear * 2;
      ctx.stroke();
      ctx.restore();

      /* headline: the last line of the page, it gives as well */
      if (plan.head) {
        const h = plan.head;
        ctx.setTransform(px, 0, 0, px, 0, 0);
        ctx.font = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, `$1${h.size}px `);
        for (const g of h.glyphs) {
          const x = plan.hx + g.x, last = g.line === h.lines.length - 1;
          const near = b.floor === 2 && last ? Math.exp(-(((st.x[2] - st.r - x - g.w) / (st.r * 1.5)) ** 2)) : 0;
          ctx.fillText(g.ch, x, plan.hy + g.y + b.sag * near * 0.9 - (b.page - grid.spreads + 1) * H);
        }
      }
      if (paper !== 'transparent') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
      }

      /* the stone, with the shutter open for as long as it moves */
      const c0 = film ? ballAt(Math.min(Math.max(0, clock - 1 / 120), now.limit), clock - 1 / 120) : b;
      let dx = b.x - c0.x, dy = b.y - c0.y, da = b.turn - c0.turn;
      if (Math.abs(dy) > H * 0.4 || Math.abs(b.wear - c0.wear) > 0.5) dx = dy = da = 0;
      const run = (Math.hypot(dx, dy) + Math.abs(da) * st.r) * px, n = run > 1 ? Math.min(still ? 24 : 9, Math.ceil(run / 1.5) + 1) : 1;
      const skin = o.picture1 && o.shape !== 'letter' ? host.plate('picture1', o.shape === 'cut' ? 600 : st.r * 2.9, o.shape === 'cut' ? 600 : st.r * 2.9).canvas : null;
      const cast = (c: CanvasRenderingContext2D, ox: number, oy: number, x: number, y: number, a: number) => {
        c.save();
        c.setTransform(px, 0, 0, px, -ox, -oy);
        c.translate(x, y);
        c.rotate(a);
        c.fillStyle = red;
        const letter = plan.stone.letter;
        if (letter) {
          c.textRendering = 'geometricPrecision';
          c.font = letter.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, `$1${letter.size * st.r}px `);
          c.fillText(letter.ch, letter.x * st.r, letter.y * st.r);
        } else {
          if (!skin || o.shape !== 'cut') {
            c.beginPath();
            if (o.shape === 'disc' || (o.shape === 'stone' && b.wear >= 1)) c.arc(0, 0, st.r, 0, Math.PI * 2);
            else for (let i = 0; i < line.length; i += 2) c.lineTo(line[i] * st.r, line[i + 1] * st.r);
            c.closePath();
          }
          if (!skin) c.fill();
          else { const half = st.r * (o.shape === 'cut' ? 1 : 1.45); if (o.shape !== 'cut') c.clip(); c.drawImage(skin, -half, -half, half * 2, half * 2); }
        }
        c.restore();
      };
      if (b.y - st.r * 1.6 > H || b.y + st.r * 1.6 < 0) return;
      if (n === 1) cast(ctx, 0, 0, b.x, b.y, b.turn);
      else {
        const size = Math.ceil((st.r * 3.1 + Math.hypot(dx, dy)) * px), ox = Math.round(b.x * px - size / 2), oy = Math.round(b.y * px - size / 2);
        if (layer.canvas.width < size) layer.canvas.width = layer.canvas.height = size;
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
        layer.globalCompositeOperation = 'lighter';
        layer.globalAlpha = 1 / n;
        for (let k = 0; k < n; k++) { const q = (k + 0.5) / n - 0.5; cast(layer, ox, oy, b.x + dx * q, b.y + dy * q, b.turn + da * q); }
        layer.globalAlpha = 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(layer.canvas, 0, 0, size, size, ox, oy, size, size);
      }
    },
  };
}

export const runaround = define({
  id: 'runaround',
  params,
  score: (_o: Options, units) => runaroundScore(units),
  mount,
  media: mediaKit,
  scroll: scrollKit,
  pace: runaroundPace,
  poster: 0.45,
  least: () => 2,
  ratio: 0.64,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.8,
  say: (o) => `${o.title.trim().replace(/\s*\n\s*/g, ' ')}${/[.!?。！？]$/.test(o.title.trim()) || !o.title.trim() ? '' : '.'}\n${o.body.replace(/\u00ad/g, '')}`,
});
