import {
  Sim, at, clamp, color, define, font, num, pick, text,
  type CommonOptions, type Host, type Renderer, type Score, type Values,
} from '../../core';
import { MODULE_TAP, moduleHands, moduleReach, moduleRipple, type ModuleHands } from './hand';
import { MODULE_LANES, MODULE_LEAD, MODULE_STEPS, moduleForget, modulePattern, moduleSpin, moduleStep, planModule, scoreModule, type ModulePlan } from './plan';
import { ModulePen, moduleFine, moduleTurned } from './shape';

/**
 * Module: one square grid from edge to edge, a handful of elements, and only three moves: a quarter turn, a push
 * along the row, a flip. They make a pattern, then a word.
 *
 * Nothing is ever swapped behind the scenes. Every row is a strip that carries the pattern, a solid bar and, further
 * along, its slice of the word; every column is another one that carries the word and the opening pattern. shape.ts draws the
 * elements, alphabet.ts builds letters from them, plan.ts lays out the strips and the timing.
 */
const params = {
  text: text('SORT', '文字', { max: 30, multiline: true, hint: 'A–Z、0–9 與標點用內建字母；其他字自動換成細格' }),
  set: pick('all', '元素', { all: '全部', round: '圓', cut: '斜', square: '方' }, { hint: '圖案用哪些形狀，字母的轉角也跟著換' }),
  mix: num(0.5, '混合', { min: 0, max: 1, hint: '主要元素以外的形狀佔多寬' }),
  cols: num(0, '橫向格數', { min: 0, max: 48, step: 1, unit: '格', hint: '0 = 依文字排到最大；加到兩倍以上，字用更細的格子重拼' }),
  tall: num(0, '字高', { min: 0, max: 9, step: 1, unit: '格', hint: '0 = 依畫面撐到最高，最低 5 格' }),
  order: pick('diagonal', '波的走向', { diagonal: '斜向', across: '橫向', centre: '由中央', rows: '由上而下' }, { hint: '轉向從哪裡開始傳，翻面從另一頭回來' }),
  bpm: num(132, '節拍', { min: 70, max: 200, step: 1, unit: 'BPM', hint: '每一步都落在拍點上' }),
  bounce: num(0.5, '重量', { min: 0, max: 1, hint: '起步前往後坐多少、到位時衝過頭多少' }),
  cool: num(0.22, '餘溫', { min: 0, max: 0.8, step: 0.02, unit: '秒', hint: '停下來以後紅色多久才退' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '細格字體', { hint: '內建字母沒有的字，照這個字體用元素拼出來' }),
  paper: color('#0a0a0a', '底色', { clear: true }),
  ink: color('#f4f4f2', '圖形顏色'),
  hot: color('#f0240a', '移動色', { hint: '只給正在動的格子' }),
};
type Options = Values<typeof params> & CommonOptions;

const MODULE_SHUTTER = 1 / 75;
/**
 * How far a strip smears. True to the shutter while the shapes can still be told apart; beyond half a cell it grows
 * fast, so that a strip is either a row of shapes or a bar, and never a bar with splinters in it.
 */
const moduleSmear = (d: number) => { const a = Math.abs(d); return Math.sign(d) * Math.min(5, a + 8 * Math.max(0, a - 0.5) ** 2); };

/** Where a staggered unit stands: before 0 it has not started, 0 it moves, up to 1 it cools, after that it is done. */
const moduleHeat = (score: Score, id: string, t: number, unit: number, cool: number) => {
  const track = score.tracks[id], keys = track.keys, local = t - (track.each ?? 0) * unit;
  if (!keys.length || local < keys[0].t) return -1;
  const rest = local - keys[keys.length - 1].t;
  return rest < 0 ? 0 : cool > 0 ? Math.min(2, Math.max(1e-6, rest / cool)) : 2;
};
/** A travel track runs from 0 to 1; what lies outside is counted in cells, so a long way and a short one bounce alike. */
const moduleTravel = (v: number, by: number) => Math.sign(by) * (Math.abs(by) * clamp(v) + Math.min(0, v) + Math.max(0, v - 1));

/** A cell caught in the act. */
interface ModuleAct { cell: number; c: number; r: number; angle: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new ModulePen(ctx);
  let plan!: ModulePlan;
  let sim: Sim<ModuleHands> | null = null;
  let turns = new Float32Array(0), flips = new Float32Array(0); // when each wave gets to each cell
  let stale = true;
  const acts: ModuleAct[] = [], embers: ModuleAct[] = [], cards: { from: number; to: number; c: number; r: number; p: number }[] = [];

  const fit = () => {
    plan = planModule(host.opts, host.width, host.height);
    const { cols, rows } = plan, n = cols * rows, order = host.opts.order;
    turns = Float32Array.from({ length: n }, (_, k) => moduleStep(plan, order, 0, k % cols, Math.floor(k / cols)));
    flips = Float32Array.from({ length: n }, (_, k) => moduleStep(plan, order, 1, k % cols, Math.floor(k / cols)));
    sim = null;
  };
  const wordIn = (t: number) => t >= host.score.tracks.slide.keys.slice(-1)[0].t + (host.score.tracks.slide.each ?? 0) * (MODULE_LANES - 1);
  const hands = () => new Sim(moduleHands({
    cols: plan.cols, rows: plan.rows, wide: host.width / plan.cell, high: host.height / plan.cell, x: plan.x / plan.cell, y: plan.y / plan.cell,
    px: plan.cell, bounce: host.opts.bounce, ring: (t) => wordIn(Math.min(t, host.score.hold)),
  }), host.input);

  return {
    layout(changed) {
      const o = host.opts;
      if (changed.has('font')) moduleForget(); // letters may have been read from a stand-in
      host.needFont(o.font, `${o.text}國`);
      if (['*', 'size', 'text', 'set', 'mix', 'cols', 'tall', 'order', 'font', 'seed'].some((k) => changed.has(k))) stale = true;
      sim = null;
      return MODULE_STEPS;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      if (stale) { fit(); stale = false; }
      const { opts: o, score, width: W } = host;
      const { cols, rows, word, last, tries, shunts, slides, drops } = plan;
      const s = canvas.width / W, size = plan.cell * s, clear = o.paper === 'transparent';
      const { cool } = o;
      pen.fine = moduleFine(size);

      // Grid lines lie on whole pixels; in between, positions run on smoothly from one line to the next.
      const line = (origin: number, u: number) => {
        const i = Math.floor(u), f = u - i, a = Math.round((origin + i * plan.cell) * s);
        return f < 1e-7 ? a : a + (Math.round((origin + (i + 1) * plan.cell) * s) - a) * f;
      };
      const X = (u: number) => line(plan.x, u), Y = (u: number) => line(plan.y, u);
      const wash = (x: number, y: number, w: number, h: number) => {
        if (clear) ctx.clearRect(x, y, w, h);
        else { ctx.fillStyle = o.paper; ctx.fillRect(x, y, w, h); }
      };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      wash(0, 0, canvas.width, canvas.height);

      /* ---- what is where ---- */
      const hand = host.input.touches.length ? (sim ??= hands()).at(clock) : null;
      const drop = score.tracks.drop, reading = t >= drop.keys[0].t + Math.min(0, (drop.each ?? 0) * (MODULE_LANES - 1));
      const set = wordIn(t);
      const late = at(score, 'last', t);
      /**
       * The word stands, but one cell at a time tries another turn. Colour is handed on with the turn: the cell that
       * came last keeps it until the next one starts, the last to try keeps it until the columns leave.
       */
      const taken = tries.length > 0 && moduleHeat(score, 'try', t, tries[0].unit, 0) >= 0;
      const lone = (k: number) => {
        if (k === last) return taken ? null : { angle: late };
        const own = tries.find((u) => u.cell === k);
        if (!own) return null;
        const heat = moduleHeat(score, 'try', t, own.unit, cool);
        return heat < 0 || (heat >= 1 && !own.keeps) ? null : { angle: at(score, 'try', t, own.unit) * own.way };
      };
      const wordAt = (k: number) => { const own = lone(k); return own ? moduleTurned(word[k], Math.round(own.angle)) : word[k]; };

      /** Cell i on the strip of row r. Fills in what a turning or flipping cell is doing, if asked. */
      const act = { heat: -1, angle: 0, flip: -1, from: 0 };
      const rowCell = (i: number, r: number, full: boolean): number => {
        act.heat = act.flip = -1;
        act.angle = 0;
        const far = shunts[r].by + slides[r].by, c = i + far;
        const side = Math.sign(slides[r].by) * -c; // how far beyond the word, seen from the pattern
        if (set || side > -cols && (c >= 0 && c < cols || side > 0)) return wordAt(r * cols + (((c % cols) + cols) % cols));
        // Between the pattern and the word the strip is one solid bar.
        const out = slides[r].by > 0 ? -i : i - cols + 1;
        if (out > MODULE_LEAD && moduleHeat(score, 'slide', t, slides[r].unit, 0) >= 0) return 1;
        const here = clamp(i + shunts[r].by, 0, cols - 1), k = r * cols + here;
        const flipping = moduleHeat(score, 'flip', t, flips[k], 0);
        if (flipping >= 0) {
          const to = modulePattern(plan, 3, i, r);
          if (flipping >= 1 || !full) return to;
          const from = modulePattern(plan, 2, i, r);
          if (from !== to) { act.flip = clamp(at(score, 'flip', t, flips[k])); act.from = from; }
          return to;
        }
        const turning = moduleHeat(score, 'turn', t, turns[k], cool / 2);
        if (turning < 0) return modulePattern(plan, 0, i, r);
        const to = modulePattern(plan, 2, i, r);
        if (turning < 1) { act.heat = turning; act.angle = (at(score, 'turn', t, turns[k]) - 1) * moduleSpin(r); }
        return to;
      };
      const rowAt = (r: number, q: number) => {
        const { unit, by } = shunts[r];
        return (unit < 0 ? 0 : by * at(score, 'shunt', q, unit)) + moduleTravel(at(score, 'slide', q, slides[r].unit), slides[r].by);
      };
      /** Cell i on the strip of column c: the word, and as far away as the column travels, the opening pattern. */
      const colCell = (i: number, c: number): number => {
        if (i >= 0 && i < rows) return wordAt(i * cols + c);
        const r = i + drops[c].by;
        return r >= 0 && r < rows ? modulePattern(plan, 0, c, r) : 0;
      };
      const colAt = (c: number, q: number) => moduleTravel(at(score, 'drop', q, drops[c].unit), drops[c].by);

      /** One strip into the current path, off by some cells, smeared by d. */
      const strip = (across: boolean, lane: number, off: number, d: number, cellAt: (i: number) => number) => {
        const n = across ? cols : rows, U = across ? X : Y;
        const a = (across ? Y : X)(lane), b = (across ? Y : X)(lane + 1);
        const far = moduleSmear(d), smear = Math.abs(d) < 0.02 ? 0 : -far * size;
        for (let i = Math.floor(-off - 1 + Math.min(0, far)), end = Math.ceil(n - off + Math.max(0, far)); i <= end; i++) {
          const cell = cellAt(i);
          if (!cell) continue;
          const p = U(i + off), q = U(i + 1 + off);
          if (across) pen.light(cell, p, a, q, b, smear, 0); else pen.light(cell, a, p, b, q, 0, smear);
        }
      };
      const ring = (i: number, n: number) => ((i % n) + n) % n;

      /* ---- strips that move or have just stopped, and all the others ---- */
      interface Lane { across: boolean; lane: number; off: number; d: number; heat: number; way: number; cellAt: (i: number) => number }
      const hot: Lane[] = [];
      /** The colour leaves a strip in the direction it came, cell by cell. Has it left place c of n? */
      const left = (c: number, n: number, heat: number, way: number) => (way > 0 ? c < heat * (n + 1) - 1 : c > n - heat * (n + 1));
      const sorted = (l: Lane, cold: boolean) => (i: number) => (left(Math.round(i + l.off), l.across ? cols : rows, l.heat, l.way) === cold ? l.cellAt(i) : 0);
      acts.length = embers.length = cards.length = 0;
      const pushed = hand && !reading ? hand : null;
      const shove = (axis: 1 | 2, i: number) => (pushed && pushed.axis === axis ? pushed.off[i] : 0);
      const shoveHeat = (axis: 1 | 2, i: number) => {
        if (!pushed || pushed.axis !== axis) return 9;
        return pushed.mode[i] === 1 ? 0 : cool > 0 ? Math.max(0, clock - pushed.moved[i] - 0.01) / cool : clock - pushed.moved[i] > 0.01 ? 9 : 0;
      };
      const settled: Lane[] = [];
      ctx.beginPath();
      if (!reading) {
        for (let r = 0; r < rows; r++) {
          const own = rowAt(r, t), h = shove(1, r), off = own + h;
          const sh = shunts[r].unit < 0 ? 9 : moduleHeat(score, 'shunt', t, shunts[r].unit, cool), sl = moduleHeat(score, 'slide', t, slides[r].unit, cool), hh = shoveHeat(1, r);
          const heat = Math.min(sh < 0 ? 9 : sh, sl < 0 ? 9 : sl, hh);
          if (heat <= 0 || h) {
            const d = off - rowAt(r, t - MODULE_SHUTTER) - h + (h && hh < 1 ? pushed!.vel[r] * MODULE_SHUTTER : 0);
            const lane: Lane = { across: true, lane: r, off, d: heat > 0 ? 0 : d, heat, way: hh < 1 ? pushed!.way[r] : Math.sign(sl >= 0 ? slides[r].by : shunts[r].by), cellAt: (i) => rowCell(i, r, false) };
            (heat < 1 ? hot : settled).push(lane);
            continue;
          }
          const whole = Math.round(off), way = hh < 1 ? pushed!.way[r] : Math.sign(sl >= 0 ? slides[r].by : shunts[r].by);
          for (let c = 0; c < cols; c++) {
            const cell = rowCell(c - whole, r, true), k = r * cols + c;
            let { angle, heat: warm } = act;
            if (act.flip >= 0) { cards.push({ from: act.from, to: cell, c, r, p: act.flip }); continue; }
            if (pushed && pushed.down && !pushed.grip && Math.floor(pushed.px) === c && Math.floor(pushed.py) === r) warm = 0; // under the finger
            const own = set ? lone(k) : null;
            if (own) { warm = 0; angle += own.angle - Math.round(own.angle); }
            if (pushed) for (const tap of pushed.taps) {
              const far = Math.hypot(tap.c - c, tap.r - r), since = clock - tap.t;
              if (far > moduleReach || since > MODULE_TAP + 1) continue;
              const v = moduleRipple(far, since, o.bounce), v0 = moduleRipple(far, since - Math.max(cool, 0.02), o.bounce);
              angle += v;
              if (Math.abs(v - v0) > 1e-3 || Math.abs(v - Math.round(v)) > 1e-3) warm = 0;
            }
            if (!cell) continue;
            if (warm >= 0 && warm < 1) {
              acts.push({ cell, c, r, angle });
              if (cell & 1 && cell >> 3) pen.light(1, X(c), Y(r), X(c + 1), Y(r + 1));
            } else if (heat < 1 && !left(c, cols, heat, way)) embers.push({ cell, c, r, angle });
            else pen.light(angle ? moduleTurned(cell, Math.round(angle)) : cell, X(c), Y(r), X(c + 1), Y(r + 1));
          }
        }
        for (const l of settled) strip(l.across, l.lane, l.off, 0, l.cellAt);
      } else {
        for (let c = 0; c < cols; c++) {
          const heat = moduleHeat(score, 'drop', t, drops[c].unit, cool), off = colAt(c, t);
          if (heat >= 0 && heat < 1) { hot.push({ across: false, lane: c, off, d: heat > 0 ? 0 : off - colAt(c, t - MODULE_SHUTTER), heat, way: Math.sign(drops[c].by), cellAt: (i) => colCell(i, c) }); continue; }
          for (let r = 0; r < rows; r++) {
            const cell = colCell(r - Math.round(off), c), own = heat < 0 ? lone(r * cols + c) : null;
            if (own) {
              acts.push({ cell, c, r, angle: own.angle - Math.round(own.angle) });
              if (cell & 1 && cell >> 3) pen.light(1, X(c), Y(r), X(c + 1), Y(r + 1));
            } else if (cell) pen.light(cell, X(c), Y(r), X(c + 1), Y(r + 1));
          }
        }
      }
      for (const l of hot) if (l.heat > 0) strip(l.across, l.lane, l.off, 0, sorted(l, true));
      ctx.fillStyle = o.ink;
      ctx.fill();

      /* A hand on the columns: they are laid over what is there. */
      if (pushed && pushed.axis === 2) for (let c = 0; c < cols; c++) {
        const heat = shoveHeat(2, c), off = pushed.off[c];
        if (!off && heat >= 1) continue;
        const l: Lane = { across: false, lane: c, off, d: heat > 0 ? 0 : pushed.vel[c] * MODULE_SHUTTER, heat, way: pushed.way[c], cellAt: (i) => { const r = ring(i, rows); return rowCell(c - Math.round(rowAt(r, t)), r, false); } };
        wash(X(c), 0, X(c + 1) - X(c), canvas.height);
        for (const list of [acts, embers]) for (let k = list.length - 1; k >= 0; k--) if (list[k].c === c) list.splice(k, 1);
        for (let k = cards.length - 1; k >= 0; k--) if (cards[k].c === c) cards.splice(k, 1);
        if (heat < 1) hot.push(l);
        if (heat > 0) { ctx.beginPath(); strip(false, c, off, 0, heat < 1 ? sorted(l, true) : l.cellAt); ctx.fillStyle = o.ink; ctx.fill(); }
      }

      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const l of hot) strip(l.across, l.lane, l.off, l.d, l.heat > 0 ? sorted(l, false) : l.cellAt);
      for (const a of embers) pen.light(moduleTurned(a.cell, Math.round(a.angle)), X(a.c), Y(a.r), X(a.c + 1), Y(a.r + 1));
      ctx.fill();

      /* ---- single cells ---- */
      // Nearly open is open and nearly shut is shut: a card shows no slivers.
      const leaf = (k: { c: number; p: number }) => {
        const l = X(k.c), r = X(k.c + 1), open = Math.abs(Math.cos(Math.PI * k.p)), half = Math.round(((r - l) / 2) * (open > 0.74 ? 1 : open < 0.2 ? 0 : open)), mid = Math.round((l + r) / 2);
        return [Math.max(l, mid - half), Math.min(r, mid + half)] as const;
      };
      // Behind a card that turns over there is colour; the card gets narrow and comes back as its other side.
      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r - l < X(k.c + 1) - X(k.c)) pen.light(1, X(k.c), Y(k.r), X(k.c + 1), Y(k.r + 1)); }
      ctx.fill();
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r > l) pen.light(1, l, Y(k.r), r, Y(k.r + 1)); }
      if (clear) { ctx.globalCompositeOperation = 'destination-out'; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      else { ctx.fillStyle = o.paper; ctx.fill(); }
      ctx.fillStyle = o.ink;
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r > l) pen.light(k.p < 0.5 ? k.from : k.to, l, Y(k.r), r, Y(k.r + 1)); }
      ctx.fill();
      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const a of acts) {
        const x0 = X(a.c), y0 = Y(a.r), x1 = X(a.c + 1), y1 = Y(a.r + 1);
        if (Math.abs(a.angle - Math.round(a.angle)) < 1e-4) {
          const cell = moduleTurned(a.cell, Math.round(a.angle));
          pen.light(cell >> 3 ? cell & ~1 : 1, x0, y0, x1, y1);
        } else pen.turned(a.cell, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0 + y1 - y0) / 2, (a.angle * Math.PI) / 2);
      }
      ctx.fill();
    },
  };
}

export const module = define({
  id: 'module',
  params,
  score: scoreModule,
  mount,
  poster: 1,
  ratio: 0.4,
  interactive: 'press',
  settle: 2.8,
  say: (o: Options) => o.text.replace(/\s*\n\s*/g, ' ').trim(),
});
