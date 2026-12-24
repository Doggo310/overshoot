import {
  at, clamp, color, curves, define, flag, font, fontAt, graphemes, measurer, mix, noise1, num, pick, rgba, smooth, text,
  type CommonOptions, type Host, type Key, type Renderer, type Score, type TextBlock, type Values,
} from '../../core';
import { REDLINE_MAX, redlineCrop, redlineDiff, type RedlineDiff } from './diff';
import { redlineForget } from './hand';
import { RedlineWax, redlineInk, redlineReach, redlineStroke, redlineTooth, type RedlineHand, type RedlineStroke } from './brush';
import { redlineMarks, redlinePace, redlineSeal, redlineTick, redlineWrite, type RedlineMark } from './marks';
import { redlineSetting } from './setting';
import { redlinePencil, type RedlinePencil } from './pencil';

/**
 * Redline: give it a sentence and its corrected version. It works out which proof marks an editor
 * would make, makes them with a coloured pencil, then resets the type.
 *
 * The headline is live DOM text with real <del> and <ins>; the pencil is drawn on a canvas above it.
 */
const params = {
  before: text('靈感來了，題標自然就寫出來。', '原稿', { multiline: true, max: REDLINE_MAX, hint: '中文逐字比對，英文逐詞比對' }),
  after: text('死線來了，標題就寫得出來。', '定稿', { multiline: true, max: REDLINE_MAX, hint: '校對符號由兩句的差異決定' }),
  note: text('今晚截稿！', '藍筆批注', { max: 24, hint: '一開始就在紙上的旁注，留空則沒有' }),
  slug: text('標題_最終版_真的最終_v7　三校', '頁眉', { max: 60, hint: '印在裁切線外的檔名與校次' }),
  font: font('900 "Noto Serif TC", "Songti TC", "PMingLiU", serif', '標題字體'),
  hand: font('"Iansui", "Klee One", "Kaiti TC", "BiauKai", "DFKai-SB", cursive', '手寫字體', { hint: '只取骨架，實際筆畫由鉛筆重畫' }),
  pencil: color('#e3311b', '紅筆顏色'),
  ink: color('#121417', '油墨顏色'),
  paper: color('#eceff0', '紙色', { clear: true, hint: '透明時不畫紙與裁切線' }),
  size: num(1, '字級', { min: 0.4, max: 1, unit: '×', hint: '1 = 放到版面容得下的最大' }),
  align: pick('left', '對齊', { left: '靠左', center: '置中', right: '靠右' }),
  neat: num(0.62, '工整度', { min: 0, max: 1, hint: '0 = 火氣很大的主編，1 = 有耐心的校對' }),
  pressure: num(0.6, '下筆力道', { min: 0, max: 1, hint: '越重，線越粗、紙紋越淺' }),
  showPencil: flag(true, '顯示鉛筆'),
  blue: color('#2a5fb4', '藍筆顏色', { hidden: true }),
};
type Options = Values<typeof params> & CommonOptions;

const REDLINE_LEADING = 1.74; // room between lines for a hand to write in

const REDLINE_PIVOT = [0.2, 1.3]; // the leaving sheet turns round this point, as a share of the stage

// Not `all: initial`: browsers write that out as four hundred properties on every letter.
const REDLINE_PLAIN = 'display:inline;position:static;float:none;margin:0;padding:0;border:0;min-width:0;max-width:none;min-height:0;max-height:none;box-sizing:content-box;background:none;box-shadow:none;opacity:1;filter:none;transition:none;animation:none;'
  + 'font:inherit;color:inherit;white-space:inherit;letter-spacing:inherit;word-spacing:inherit;text-transform:inherit;text-indent:0;text-align:left;text-decoration:none;vertical-align:baseline;';

const REDLINE_SPARE = 0.14; // the leaving sheet is larger than the stage by this much on every side

/** Timing. Each correction takes as long as its handwriting needs; everything after follows from that. */
function score(o: Options, n: number): Score {
  const d = redlineDiff(o.before, o.after);
  const E = d.edits.length;
  const pace = redlinePace(d, o.neat);
  const crowd = Math.min(1, 6 / Math.max(1, E)); // many corrections: shorter ways between them
  const pen: Key[] = [];
  let t = E ? 0.8 : 1.5;
  let thought = false;
  d.edits.forEach((e, k) => {
    if (k) {
      const writes = e.kind === 'insert' && !thought && k > 1; // stops to think, once
      thought ||= writes;
      t += (writes ? 0.54 : 0.31) * Math.max(0.4, crowd);
    }
    pen.push({ t, v: k, e: 'linear' }, { t: (t += pace.mark[k] + pace.write[k]), v: k + 1, e: 'hold' });
  });
  const done = t;
  const gone = E ? Math.max(done, 2.5) + 0.32 : 0; // a single quick correction stays up long enough to be seen
  const tick = E ? gone + 0.9 : t;
  pen.push({ t: tick, v: E, e: 'linear' }, { t: tick + 0.34, v: E + 1 });
  const hold = tick + 0.34 + 1.3;
  const drops = Math.max(1, d.edits.reduce((s, e) => s + (e.kind === 'swap' ? 0 : e.a1 - e.a0), 0));
  const rush = Math.min(1, 9 / Math.max(1, n)); // long sentences share the same second
  const fall = Math.min(0.07, 0.5 / drops);
  const presence: Key[] = [{ t: 0.05, v: 0, e: curves.settle }, { t: 0.75, v: 1, e: 'hold' }];
  if (E) presence.push({ t: done + 0.04, v: 1, e: [0.6, 0, 0.7, 0.6] }, { t: done + 0.5, v: 0, e: 'hold' }, { t: tick - 0.42, v: 0, e: [0.2, 0.7, 0.2, 1] }, { t: tick - 0.02, v: 1, e: 'hold' });
  presence.push({ t: tick + 0.42, v: 1, e: [0.6, 0, 0.8, 0.6] }, { t: tick + 0.95, v: 0 });
  return {
    tracks: {
      pen: { label: '校對', unit: '處', count: 1, keys: pen },
      hand: { label: '鉛筆進出', count: 1, keys: presence },
      clear: { label: '收去筆跡', each: Math.min(0.07, 0.4 / Math.max(1, E)), count: Math.max(1, E), keys: [{ t: gone, v: 0, e: [0.6, 0, 0.3, 1] }, { t: gone + 0.42, v: 1 }] },
      reflow: { label: '重排', unit: '字', each: 0.022 * rush, keys: [{ t: gone + 0.2, v: 0, e: { spring: [1, 0.62] } }, { t: gone + 1.2, v: 1 }] },
      drop: { label: '補字落位', unit: '字', each: fall, count: drops, keys: [{ t: gone + 0.05, v: 0, e: [0.45, -0.35, 0.75, 0.55] }, { t: gone + 0.5, v: 1.035, e: [0.3, 0, 0.4, 1] }, { t: gone + 0.68, v: 1 }] },
      ink: { label: '上墨', each: fall, count: drops, keys: [{ t: gone + 0.6, v: 0, e: [0.3, 0, 0.5, 1] }, { t: gone + 1.15, v: 1 }] },
      light: { label: '窗光', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: hold + 1, v: 0 }] },
      pull: { label: '抽換校樣', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.6, 0.3] }, { t: hold + 0.16, v: -0.012, e: [0.62, 0, 0.5, 0.9] }, { t: hold + 0.82, v: 1 }] },
    },
    marks: E ? [{ t: 0.8, label: '下筆' }, { t: done, label: '改完' }, { t: gone + 0.5, label: '補字落定' }, { t: tick, label: '打勾' }] : [{ t: tick, label: '打勾' }],
    hold,
    end: hold + 0.95,
  };
}

/** First and last moment at which a rising track passes a value. */
function redlineWhen(keys: readonly Key[], v: number): [number, number] {
  let first = keys[keys.length - 1].t;
  let last = keys[0].t;
  for (const k of keys) { if (k.v >= v - 1e-6) { first = k.t; break; } }
  for (const k of keys) if (k.v <= v + 1e-6) last = k.t;
  return [first, Math.max(first, last)];
}

const redlineEase = (p: number) => { const q = clamp(p); return q * q * q * (q * (q * 6 - 15) + 10); };

/** One letter on the sheet. */
interface RedlineType {
  el: HTMLElement;
  /** Index in the first and second text, -1 where it does not appear. */
  b: number;
  a: number;
  /** Which correction removes it or sets it, -1 for letters that stay. */
  edit: number;
  /** Order among the letters that move, or among those written in. */
  rank: number;
  ch: string;
  wide: boolean;
  /** +1 / -1 for the two halves of a swap: one goes over, the other under. */
  pass: number;
  last: string;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const fill: Partial<CSSStyleDeclaration> = { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%' };
  // Rules the page has for p, span, del, ins or canvas must not reach this type: everything starts from zero.
  const make = (style: Partial<CSSStyleDeclaration>, tag = 'div') => {
    const e = document.createElement(tag);
    e.style.cssText = REDLINE_PLAIN;
    Object.assign(e.style, style);
    return e;
  };

  // Two sheets: the one being corrected, and the next proof waiting underneath.
  const sheet = () => {
    const el = make({ ...fill, transformOrigin: `${REDLINE_PIVOT[0] * 100}% ${REDLINE_PIVOT[1] * 100}%` });
    const stock = make({ position: 'absolute', inset: `${-REDLINE_SPARE * 100}%` });
    const print = make({ ...fill, display: 'block', pointerEvents: 'none' }, 'canvas') as HTMLCanvasElement;
    const line = make({ position: 'absolute', left: '0', top: '0', margin: '0', padding: '0', whiteSpace: 'pre', width: 'max-content' }, 'p');
    el.append(stock, print, line);
    return { el, stock, print, line };
  };
  const under = sheet();
  const top = sheet();
  const waxLayer = host.canvas();
  waxLayer.style.pointerEvents = 'none';
  top.el.append(waxLayer);
  const light = make({ position: 'absolute', inset: '-30%', pointerEvents: 'none', mixBlendMode: 'multiply' });
  host.root.append(under.el, top.el, light);
  const toolLayer = host.canvas();
  toolLayer.style.pointerEvents = 'none';
  under.line.setAttribute('aria-hidden', 'true');
  under.line.style.userSelect = 'none';

  for (const c of [waxLayer, toolLayer]) c.style.maxWidth = c.style.maxHeight = 'none';

  const wctx = waxLayer.getContext('2d')!;
  const tctx = toolLayer.getContext('2d')!;
  const dry = document.createElement('canvas'); // strokes that are finished and lie still
  const dctx = dry.getContext('2d')!;
  const mist = document.createElement('canvas'); // where one colour of a blurred picture is added up
  const mctx = mist.getContext('2d')!;
  /** A small picture and its place on the sheet. */
  interface Sprite { art: HTMLCanvasElement; x: number; y: number; w: number; h: number }
  let note: Sprite | null = null;
  let tickArt: Sprite | null = null;
  let printed: '' | 'full' | 'bare' = ''; // what is on the upper sheet right now: everything, or bare paper while its print is a blur
  let dried = 0;
  let dryKey = '';

  let d: RedlineDiff = redlineDiff('', '');
  let A!: TextBlock;
  let B!: TextBlock;
  let S = 60;
  let grown = 1; // size of the corrected version, relative to S
  let seats: { x: number; y: number; w: number }[] = [];
  let margin = 18;
  let sheetDpr = 1; // both sheets are printed at this resolution, whatever the quality while playing
  let ox = 0;
  let oy = 0;
  let base = 0; // baseline inside a letter's box
  let grain = 0.5;
  let crowded = false; // the tick needs the corner where the blue note usually sits
  let types: RedlineType[] = [];
  let marks: RedlineMark[] = [];
  let queue: { s: RedlineStroke; mark: number }[] = [];
  let tick: RedlineStroke[] = [];
  let red!: RedlineWax;
  let blue!: RedlineWax;
  let tool: RedlinePencil | null = null;
  let toolKey = '';
  let version = 0;
  let rgbInk = '0,0,0';
  let rgbRed = '0,0,0';

  const bare = () => rgba(host.opts.paper)[3] < 0.02;

  /* ---- building ---- */
  function letter(ch: string, w: number, height: number, wide: boolean): HTMLElement {
    const el = make({
      display: 'inline-block', width: `${w.toFixed(2)}px`, marginRight: `${(-w).toFixed(2)}px`, height: `${height}px`,
      transformOrigin: `${(w / 2).toFixed(2)}px ${(base - S * (wide ? 0.37 : 0.25)).toFixed(2)}px`,
    }, 'span');
    el.textContent = ch;
    return el;
  }

  function set() {
    const o = host.opts;
    const height = Math.ceil(S * 1.5);
    const m = measurer(o.font, S).measureText('國x');
    base = (height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    for (const line of [top.line, under.line]) {
      line.replaceChildren();
      line.style.font = fontAt(o.font, S).replace(`${S}px `, `${S}px/${height}px `);
      line.style.fontKerning = 'none';
    }
    types = [];
    let written = 0;
    const put = (into: HTMLElement, b: number, a: number, edit: number) => {
      const g = b >= 0 ? B.glyphs[b] : A.glyphs[a];
      const el = letter(g.ch, b >= 0 ? g.w : seats[a].w, height, g.cjk);
      into.append(el);
      types.push({ el, b, a, edit, rank: b < 0 ? written++ : 0, ch: g.ch, wide: g.cjk, pass: 0, last: '' });
    };
    // Reading order is that of the corrected sentence, so selecting and copying gives clean text.
    const from = new Int32Array(d.after.length).fill(-1);
    d.to.forEach((a, b) => { if (a >= 0) from[a] = b; });
    const space = (into: HTMLElement) => { const s = make({ fontSize: '0' }, 'span'); s.textContent = ' '; into.append(s); };
    for (let a = 0; a <= d.after.length; a++) {
      const k = d.edits.findIndex((e) => e.a0 === a && e.kind !== 'swap');
      let end = a;
      d.edits.forEach((e, q) => {
        if (e.a0 !== a || e.kind === 'swap') return;
        if (e.b1 > e.b0) {
          const del = make({}, 'del');
          for (let b = e.b0; b < e.b1; b++) put(del, b, -1, q);
          top.line.append(del);
        }
        if (e.a1 > e.a0) {
          const ins = make({}, 'ins');
          for (let i = e.a0; i < e.a1; i++) { if (i && d.spaced[i]) space(ins); put(ins, -1, i, q); }
          top.line.append(ins);
          end = e.a1;
        }
      });
      if (k >= 0 && end > a) { a = end - 1; continue; }
      if (a < d.after.length) { if (a && d.spaced[a]) space(top.line); put(top.line, from[a], a, -1); }
    }
    let moved = 0;
    for (const q of types.filter((v) => v.a >= 0 && v.b >= 0).sort((p, r) => p.a - r.a)) {
      const p = B.glyphs[q.b], r = seats[q.a];
      q.rank = grown !== 1 || Math.hypot(p.x - r.x, p.y - r.y) > 0.5 || moved ? moved++ : 0;
      d.edits.forEach((e, k) => { if (e.kind === 'swap') { if (q.b >= e.b0 && q.b < e.b1) { q.pass = -1; q.edit = k; } else if (q.b >= e.c0 && q.b < e.c1) { q.pass = 1; q.edit = k; } } });
    }
    for (const g of B.glyphs) {
      const el = letter(g.ch, g.w, height, g.cjk);
      el.style.transform = `translate(${(ox + g.x).toFixed(2)}px,${(oy + g.y - base).toFixed(2)}px)`;
      under.line.append(el);
    }
  }

  /** Draw something into a canvas just big enough for it. Coordinates are those of the stage. */
  function sprite(x: number, y: number, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Sprite {
    const art = document.createElement('canvas');
    const k = host.dpr;
    art.width = Math.max(1, Math.ceil(w * k));
    art.height = Math.max(1, Math.ceil(h * k));
    const ctx = art.getContext('2d', { willReadFrequently: true })!;
    ctx.setTransform(k, 0, 0, k, -x * k, -y * k);
    paint(ctx);
    return { art, x, y, w: art.width / k, h: art.height / k };
  }

  /** The printed parts of a proof, in one ink: crop marks, registration targets, density wedge, slug line. */
  function printMarks(ctx: CanvasRenderingContext2D, ink: string) {
    const { width: W, height: H, opts: o } = host;
    if (bare()) return;
    const m = margin;
    ctx.lineWidth = Math.max(0.6, S * 0.006);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.globalAlpha = 0.55;
    const reach = m * 0.52, gap = m * 0.2;
    for (const [x, y, sx, sy] of [[m, m, -1, -1], [W - m, m, 1, -1], [m, H - m, -1, 1], [W - m, H - m, 1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * gap, y);
      ctx.lineTo(x + sx * (gap + reach), y);
      ctx.moveTo(x, y + sy * gap);
      ctx.lineTo(x, y + sy * (gap + reach));
      ctx.stroke();
    }
    const r = m * 0.17;
    const mx = m * 0.5;
    for (const [x, y] of [[W / 2, H - mx], [mx, H / 2], [W - mx, H / 2]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.moveTo(x - r * 1.9, y);
      ctx.lineTo(x + r * 1.9, y);
      ctx.moveTo(x, y - r * 1.9);
      ctx.lineTo(x, y + r * 1.9);
      ctx.stroke();
    }
    // A short density wedge, as printed on every sheet for checking the press.
    const q = m * 0.2;
    for (let i = 0; i < 5; i++) { ctx.globalAlpha = 1 - i * 0.2; ctx.fillRect(W - m - q * (5 - i), H - mx - q / 2, q, q); }
    const plain = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '');
    const slug = redlineCrop(o.slug, 60);
    let px = clamp(m * 0.235, 9, 40);
    ctx.globalAlpha = 0.72;
    ctx.textBaseline = 'middle';
    ctx.font = fontAt(`600 ${plain}`, px);
    const wide = ctx.measureText(slug).width;
    const room = W - m * 2.6;
    if (wide > room) { px *= room / wide; ctx.font = fontAt(`600 ${plain}`, px); }
    ctx.fillText(slug, m * 1.3, mx);
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1;
  }

  /** Someone from production was here first, with a blue pencil. */
  function writeNote(tail: { x: number; y: number; left: boolean }): Sprite | null {
    const { width: W, height: H, opts: o } = host;
    const chars = graphemes(redlineCrop(o.note, 24));
    const solid = chars.filter((q) => q.trim());
    if (!solid.length) return null;
    const spaced = solid.map(() => false);
    let k = 0;
    chars.forEach((q, i) => { if (q.trim()) { spaced[k] = i > 0 && !chars[i - 1].trim(); k++; } });
    let size = clamp(S * 0.4, 14, Math.max(14, Math.min(W, H) * 0.085));
    const hand: RedlineHand = { width: size * 0.085, pressure: 0.55, neat: 0.5, seed: o.seed + 40 };
    const room = W - margin * 2 - size * 1.2;
    let w = redlineWrite(solid, spaced, 0, 0, size, hand, o.hand).width;
    if (w > room) { size *= room / w; hand.width = Math.max(1, size * 0.085); w = room; }
    const x = tail.left ? W - tail.x : Math.max(margin + size * 0.6, tail.x - w);
    const { strokes } = redlineWrite(solid, spaced, x, tail.y, size, hand, o.hand);
    strokes.push(...redlineSeal([redlineStroke([x - size * 0.1, tail.y + size * 0.34, x + w * 0.5, tail.y + size * 0.27, x + w + size * 0.12, tail.y + size * 0.29, x + w * 0.55, tail.y + size * 0.4, x + w * 0.3, tail.y + size * 0.47], hand, { scale: size, flick: 0.9 })]));
    const pad = size * 0.6 + w * 0.03;
    return sprite(x - pad, tail.y - size * 1.1 - pad, w + pad * 2, size * 1.7 + pad * 2, (ctx) => {
      ctx.translate(x + w / 2, tail.y);
      ctx.rotate(-0.055);
      ctx.translate(-x - w / 2, -tail.y);
      for (const s of strokes) redlineInk(ctx, s, blue, grain, {});
    });
  }

  /** Paper, and unless it is wanted bare, everything that was on it before the red pencil came. */
  function printSheet(into: HTMLCanvasElement, full: boolean) {
    const k = sheetDpr;
    // Bare paper is only seen on its way out, when it shows more of itself than the stage did.
    const over = full ? 0 : REDLINE_SPARE;
    into.style.left = into.style.top = `${-over * 100}%`;
    into.style.width = into.style.height = `${(1 + 2 * over) * 100}%`;
    into.width = Math.max(1, Math.round(host.width * (1 + 2 * over) * k));
    into.height = Math.max(1, Math.round(host.height * (1 + 2 * over) * k));
    // Drawn once and then left alone: no need for the GPU, and hairlines come out the same every time.
    const ctx = into.getContext('2d', { willReadFrequently: true })!;
    if (!bare()) {
      const tooth = ctx.createPattern(redlineStock(), 'repeat')!;
      const size = (Math.round(256 * grain * 1.5) / 256) * k;
      tooth.setTransform({ a: size, b: 0, c: 0, d: size, e: host.width * over * k, f: host.height * over * k });
      ctx.fillStyle = tooth;
      ctx.fillRect(0, 0, into.width, into.height);
    }
    if (!full) return;
    ctx.scale(k, k);
    printMarks(ctx, host.opts.ink);
    if (note) ctx.drawImage(note.art, note.x, note.y, note.w, note.h);
  }

  function layout(changed: ReadonlySet<string>): number {
    const o = host.opts;
    const { width: W, height: H } = host;
    const has = (...k: string[]) => changed.has('*') || k.some((q) => changed.has(q));
    host.needFont(o.font, o.before + o.after + o.slug + '國x');
    host.needFont(o.hand, o.after + o.note);
    if (has('font')) redlineForget();
    if (red?.color !== o.pencil) red = new RedlineWax(o.pencil);
    if (blue?.color !== o.blue) blue = new RedlineWax(o.blue);
    const rgb = (c: string) => rgba(c).slice(0, 3).map((v) => Math.round(v * 255)).join(',');
    rgbInk = rgb(o.ink);
    rgbRed = rgb(o.pencil);

    d = redlineDiff(o.before, o.after);
    const small = Math.min(W, H);
    margin = clamp(small * 0.085, 18, 200);
    const side = margin * (W > H ? 1.75 : 1.3);
    // Colours come last and never set type or plan marks again.
    const planned = has('size', 'font', 'before', 'after', 'hand', 'align', 'neat', 'pressure', 'seed');
    if (planned) {
      if (graphemes(o.before).length > REDLINE_MAX || graphemes(o.after).length > REDLINE_MAX) console.warn(`overshoot: redline sets the first ${REDLINE_MAX} characters of a text`);
      const width = Math.max(40, W - side * 2);
      // The first line needs head room for notes too, hence less than the whole height.
      const room = Math.max(30, (H - margin * 2.5 - small * 0.09) / 1.22);
      [B, A] = redlineSetting(redlineCrop(o.before, REDLINE_MAX), redlineCrop(o.after, REDLINE_MAX), { font: o.font, leading: REDLINE_LEADING, width, height: room, max: small * 0.36, scale: o.size, align: o.align });
      S = B.size;
      const L = A.size; // em of the corrected version
      grown = L / S;
      // Letters keep the box they were made in and are scaled about the middle of their ink: where that box goes.
      seats = A.glyphs.map((g) => ({ x: g.x + (g.w - g.w / grown) / 2, y: g.y - (L - S) * (g.cjk ? 0.37 : 0.25), w: g.w / grown }));
      const tall = Math.max(A.height, B.height);
      ox = side;
      oy = (H - tall) / 2 + S * (tall < H * 0.75 ? 0.1 : 0.2);
      grain = clamp(small / 600, 0.6, 3) * 0.4;
      const hand: RedlineHand = { width: S * (0.058 + 0.026 * o.pressure + 0.012 * (1 - o.neat)), pressure: o.pressure, neat: o.neat, seed: o.seed };
      marks = redlineMarks(d, B, { S, x: ox, y: oy, left: margin * 1.15, right: W - margin * 1.15, hand, handFont: o.hand, pace: redlinePace(d, o.neat) });
      queue = marks.flatMap((q, k) => q.strokes.map((s) => ({ s, mark: k })));
      // The tick goes where the last line leaves room, or else under it.
      const end = A.lines[A.lines.length - 1];
      const foot = oy + (tall + A.height) / 2;
      const beside = ox + end.x + end.w + L * 1.3 < W - margin && end.w > 0;
      crowded = !beside && H - margin - (oy + tall) < S * 1.9;
      const tx = beside ? ox + end.x + end.w + L * 0.4 : W - side - S * 0.9;
      const ty = beside ? oy + (A.glyphs[A.glyphs.length - 1]?.y ?? S) + L * 0.02 : Math.min(H - margin * 1.2, foot + S * 0.75);
      const tickSize = beside ? L * 0.8 : clamp((ty - foot) * 0.95, S * 0.4, S * 0.8);
      tick = redlineTick(tx, ty, tickSize, { ...hand, width: hand.width * 1.25 * Math.sqrt(beside ? grown : 1), seed: o.seed + 9 });
      set();
    }
    if (planned || has('pencil')) version++;

    if (planned || has('note', 'blue')) {
      const body = oy + Math.max(A.height, B.height);
      note = writeNote({ x: W - side, y: Math.min(H - margin * 1.35, body + (H - margin - body) * 0.62), left: crowded });
    }
    if (planned || has('note', 'blue', 'ink', 'slug', 'paper')) {
      sheetDpr = host.dpr;
      printSheet(under.print, true);
      printed = '';
    }
    for (const s of [top, under]) {
      s.line.style.color = o.ink;
      s.stock.style.background = bare() ? 'none' : o.paper;
    }
    light.style.background = bare() ? 'none' : 'linear-gradient(108deg, #d5d9dd 0%, #e8eaec 22%, #fdfdfc 38%, #ffffff 46%, #eef0f1 49.5%, #fcfcfb 53%, #f9f9f8 64%, #e2e5e8 82%, #ced3d8 100%)';
    return Math.max(1, types.filter((q) => q.a >= 0 && q.b >= 0).length);
  }

  /* ---- drawing ---- */
  const blurShadow = (rgb: string, dx: number, dy: number, alpha: number, rich: boolean) => {
    const n = clamp(Math.ceil(Math.hypot(dx, dy) / (rich ? 1.6 : 4)), 4, rich ? 24 : 9);
    // Many thin layers of a nearly black colour round to odd tints; plain black does not.
    if (rgb.split(',').every((v) => +v < 50)) rgb = '0,0,0';
    // Dense enough to stay black where all exposures overlap, thin where the letter only passed by.
    const a = (1 - 0.1 ** (1 / n)) * alpha;
    let s = '';
    for (let i = 0; i < n; i++) { const u = i / (n - 1) - 0.5; s += `${i ? ',' : ''}${(dx * u).toFixed(1)}px ${(dy * u).toFixed(1)}px 0 rgba(${rgb},${a.toFixed(3)})`; }
    return s;
  };

  /** Where one letter is at time t. */
  function pose(q: RedlineType, t: number) {
    const s = host.score;
    if (q.b >= 0 && q.a >= 0) {
      const p = B.glyphs[q.b], r = seats[q.a];
      const u = at(s, 'reflow', t, q.rank);
      const hop = q.pass ? Math.sin(Math.PI * clamp(u)) * S * 0.62 * q.pass : 0;
      return { x: mix(p.x, r.x, u), y: mix(p.y, r.y, u) - hop, k: mix(1, grown, u), sy: 1, turn: q.pass ? Math.sin(2 * Math.PI * clamp(u)) * 0.1 * q.pass : 0, seen: 1 };
    }
    if (q.b >= 0) {
      const p = B.glyphs[q.b];
      const u = at(s, 'clear', t, q.edit);
      // Pressed flat into the line that crossed it out.
      return { x: p.x, y: p.y, k: 1, sy: 1 - 0.97 * smooth(0, 0.62, u), turn: 0, seen: u < 0.62 ? 1 : 0 };
    }
    const r = seats[q.a];
    const n = notesOf.get(q.a);
    const u = at(s, 'drop', t, q.rank);
    if (!n) return { x: r.x, y: r.y, k: grown, sy: 1, turn: 0, seen: u > 0.5 ? 1 : 0 };
    const k = mix(n.size / S, grown, u);
    const lead = u > 0 && u < 1 ? 1 - (1 - u) ** 2 : u; // over its place first, then down into it
    return { x: mix(n.x - ox, r.x, lead), y: mix(n.y - oy, r.y, u), k, sy: 1, turn: mix(n.turn, 0, clamp(u)), seen: smooth(0.42, 0.86, u) };
  }
  let notesOf = new Map<number, { x: number; y: number; size: number; turn: number }>();

  function placeType(t: number, still: boolean) {
    const s = host.score;
    const open = 1 / 48; // a 180° shutter at 24 frames per second
    for (const q of types) {
      const p = pose(q, t);
      const v0 = pose(q, t - open / 2), v1 = pose(q, t + open / 2);
      const dx = v1.x - v0.x, dy = v1.y - v0.y;
      const fast = Math.hypot(dx, dy) > S * 0.018;
      const wet = q.b < 0 ? 1 - at(s, 'ink', t, q.rank) : 0;
      let rgb = rgbInk;
      if (wet > 0) { const a = rgbInk.split(',').map(Number), b = rgbRed.split(',').map(Number); rgb = a.map((v, i) => Math.round(mix(v, b[i], wet))).join(','); }
      const css = `translate(${(ox + p.x).toFixed(2)}px,${(oy + p.y - base).toFixed(2)}px)${p.turn ? ` rotate(${p.turn.toFixed(4)}rad)` : ''}${p.k !== 1 || p.sy !== 1 ? ` scale(${p.k.toFixed(4)},${(p.k * p.sy).toFixed(4)})` : ''}`;
      const shown = p.seen <= 0.002 ? 'hidden' : 'visible';
      const paint = fast ? 'transparent' : `rgba(${rgb},${p.seen.toFixed(3)})`;
      const shadow = fast ? blurShadow(rgb, dx / p.k, dy / p.k, p.seen, still) : 'none';
      const key = css + shown + paint + shadow;
      if (key === q.last) continue;
      q.last = key;
      const st = q.el.style;
      st.transform = css;
      st.visibility = shown;
      st.color = paint;
      st.textShadow = shadow;
    }
  }

  /** A stroke at progress `u` of its mark. */
  const strokeEnd = (s: RedlineStroke, u: number) => redlineReach(s, (u - s.from) / Math.max(1e-6, s.to - s.from));

  function drawWax(t: number, quality: number) {
    const s = host.score;
    const dpr = waxLayer.width / host.width;
    const E = marks.length;
    const P = at(s, 'pen', t);
    const cleared = marks.some((_, k) => at(s, 'clear', t, k) > 0);
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, waxLayer.width, waxLayer.height);
    if (!cleared) {
      const key = `${version}|${waxLayer.width}|${waxLayer.height}`;
      let full = 0;
      while (full < queue.length && P >= queue[full].mark + queue[full].s.to - 1e-9) full++;
      if (key !== dryKey || full < dried) {
        dry.width = waxLayer.width;
        dry.height = waxLayer.height;
        dryKey = key;
        dried = 0;
      }
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      while (dried < full) redlineInk(dctx, queue[dried++].s, red, grain);
      if (full) wctx.drawImage(dry, 0, 0);
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const now = queue[full];
      if (now && P > now.mark + now.s.from) redlineInk(wctx, now.s, red, grain, { to: strokeEnd(now.s, P - now.mark) });
    } else {
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rich = quality > 0.6;
      marks.forEach((m, k) => {
        const c = at(s, 'clear', t, k);
        for (const q of m.strokes) {
          if (q.glyph < 0) {
            // Pulled out from the tail, like a thread.
            const u = smooth(0.18, 1, c);
            redlineInk(wctx, q, red, grain, { from: u * (q.n - 1), fade: smooth(0.5, 1, c) * 0.6, rich });
            continue;
          }
          const n = m.notes[q.glyph];
          const type = byAfter.get(n.a);
          const p = type ? pose(type, t) : null;
          const u = type ? at(s, 'drop', t, type.rank) : c;
          const fade = smooth(0.5, 0.95, u);
          if (fade >= 1) continue;
          if (p) {
            const turn = p.turn - n.turn;
            const g = (p.k * S) / n.size;
            wctx.save();
            wctx.translate(ox + p.x, oy + p.y);
            wctx.rotate(turn);
            wctx.scale(g, g);
            wctx.translate(-n.x, -n.y);
            redlineInk(wctx, q, red, grain, { fade, rich });
            wctx.restore();
          } else redlineInk(wctx, q, red, grain, { fade, rich });
        }
      });
    }
    if (P > E) for (const q of tick) redlineInk(wctx, q, red, grain, { to: strokeEnd(q, P - E) });
  }
  let byAfter = new Map<number, RedlineType>();

  /**
   * The sheet leaves faster than the eye can follow, so for that moment everything on it is one
   * picture, exposed several times along its path: an exact motion blur, the same for type and pencil.
   * Each colour is added up as plain coverage and tinted afterwards. Adding up thirty faint layers of
   * the colour itself would round red, green and blue differently and turn black type brown or violet.
   */
  function drawLeaving(t: number, still: boolean, quality: number) {
    const { width: W, height: H, opts: o } = host;
    const dpr = waxLayer.width / W;
    const key = `flat|${version}|${waxLayer.width}|${waxLayer.height}|${o.slug}|${bare()}`;
    if (key !== dryKey) {
      dry.width = waxLayer.width;
      dry.height = waxLayer.height;
      dryKey = key;
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      printMarks(dctx, '#fff');
      dctx.font = fontAt(o.font, A.size);
      dctx.fontKerning = 'none';
      dctx.fillStyle = '#fff';
      for (const g of A.glyphs) dctx.fillText(g.ch, ox + g.x, oy + g.y);
      const q = tick[0];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < q.n; i++) { x0 = Math.min(x0, q.x[i]); x1 = Math.max(x1, q.x[i]); y0 = Math.min(y0, q.y[i]); y1 = Math.max(y1, q.y[i]); }
      const pad = S * 0.12;
      tickArt = sprite(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, (ctx) => redlineInk(ctx, q, red, grain));
    }
    const now = slide(at(host.score, 'pull', t));
    const open = 1 / 48;
    const edge = slide(at(host.score, 'pull', t + open / 2)), back = slide(at(host.score, 'pull', t - open / 2));
    const far = Math.hypot(edge.x - back.x, edge.y - back.y);
    const n = clamp(Math.ceil(far / 2), 1, still ? 36 : 4 + Math.round(8 * quality));
    if (mist.width !== dry.width || mist.height !== dry.height) { mist.width = dry.width; mist.height = dry.height; }
    const px = W * REDLINE_PIVOT[0], py = H * REDLINE_PIVOT[1];
    const c = Math.cos(-now.turn), q = Math.sin(-now.turn);
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, waxLayer.width, waxLayer.height);
    const smear = (art: Sprite, css: string) => {
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, mist.width, mist.height);
      mctx.globalCompositeOperation = 'lighter';
      mctx.globalAlpha = 1 / n;
      for (let i = 0; i < n; i++) {
        const p = slide(at(host.score, 'pull', t + ((i + 0.5) / n - 0.5) * open));
        const dx = p.x - now.x, dy = p.y - now.y;
        mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mctx.translate(px + dx * c - dy * q, py + dx * q + dy * c);
        mctx.rotate(p.turn - now.turn);
        mctx.translate(-px, -py);
        mctx.drawImage(art.art, art.x, art.y, art.w, art.h);
      }
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalAlpha = 1;
      mctx.globalCompositeOperation = 'source-in';
      mctx.fillStyle = css;
      mctx.fillRect(0, 0, mist.width, mist.height);
      wctx.drawImage(mist, 0, 0);
    };
    smear({ art: dry, x: 0, y: 0, w: W, h: H }, o.ink);
    if (note) smear(note, o.blue);
    if (tickArt) smear(tickArt, o.pencil);
  }
  /** Where the leaving sheet has got to: pulled away to the left, turning round the hand that holds it. */
  const slide = (v: number) => {
    const reach = Math.hypot(host.width, host.height) * 1.35 * v;
    return { x: -0.94 * reach, y: 0.34 * reach, turn: -0.227 * v };
  };

  /** Where the pencil is: on the paper while it draws, in the air between marks. */
  function tip(t: number): { x: number; y: number; lift: number } {
    const s = host.score;
    const keys = s.tracks.pen.keys;
    const E = marks.length;
    const P = at(s, 'pen', t);
    const all = (k: number) => (k < E ? marks[k].strokes : tick);
    const start = (q: RedlineStroke) => ({ x: q.x[0], y: q.y[0] });
    const stop = (q: RedlineStroke) => ({ x: q.x[q.n - 1], y: q.y[q.n - 1] });
    const fly = (a: { x: number; y: number }, b: { x: number; y: number }, u: number, high: number) => {
      const e = redlineEase(u);
      const far = Math.hypot(b.x - a.x, b.y - a.y) / S;
      const up = Math.min(1, far * 0.55 + 0.12) * high * Math.sin(Math.PI * clamp(u)) ** 0.8;
      return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e) - up * S * 0.1, lift: up };
    };
    const k = Math.min(E, Math.floor(P + 1e-9));
    const u = P - k;
    const list = all(k);
    if (P > E + 1 - 1e-6 || !list.length) {
      const q = tick[tick.length - 1];
      const since = clamp((t - redlineWhen(keys, E + 1)[0]) / 0.3);
      return { x: q.x[q.n - 1] + since * S * 0.3, y: q.y[q.n - 1] - since * S * 0.2, lift: since };
    }
    if (u > 1e-6) {
      const i = list.findIndex((q) => u <= q.to);
      const q = list[i < 0 ? list.length - 1 : i];
      if (u >= q.from) {
        const e = strokeEnd(q, u);
        const m = Math.min(q.n - 2, Math.floor(e));
        return { x: mix(q.x[m], q.x[m + 1], e - m), y: mix(q.y[m], q.y[m + 1], e - m), lift: 0 };
      }
      const p = list[i - 1];
      if (!p) return { ...start(q), lift: 0 };
      return fly(stop(p), start(q), (u - p.to) / Math.max(1e-6, q.from - p.to), 0.5);
    }
    const [t0, t1] = redlineWhen(keys, k);
    const to = start(list[0]);
    if (k === 0) {
      // Reading: the pencil runs along under the line before it settles on the first mistake.
      const g = B.glyphs[Math.min(B.glyphs.length - 1, 0)];
      const from = { x: ox + (g?.x ?? 0) + S * 1.4, y: oy + (g?.y ?? S) + S * 0.32 };
      const far = clamp(t / Math.max(0.01, t1));
      const a = fly(from, to, smooth(0.35, 1, far), 0);
      return { x: a.x + Math.sin(far * Math.PI) * S * 0.9, y: a.y, lift: 0.75 * (1 - smooth(0.8, 1, far)) };
    }
    // At thumbnail sizes a note can be too small to write, and its mark has no strokes.
    let j = k - 1;
    while (j > 0 && !all(j).length) j--;
    const last = all(j);
    const from = last.length ? stop(last[last.length - 1]) : to;
    const span = t1 - t0;
    const v = (t - t0) / Math.max(1e-6, span);
    if (span > 0.42 && k < E) {
      // Thinking: get there early, hover, tap the air twice, then commit.
      const go = clamp(v / 0.42);
      const f = fly(from, { x: to.x + S * 0.1, y: to.y - S * 0.12 }, go, 0.9);
      const wait = clamp((v - 0.42) / 0.46);
      const taps = Math.abs(Math.sin(wait * Math.PI * 2)) * 0.22;
      const land = smooth(0.86, 1, v);
      return { x: f.x - S * 0.1 * land, y: f.y + S * 0.12 * land, lift: Math.max(f.lift, 0.3 * smooth(0.3, 0.42, v) + taps * (go >= 1 ? 1 : 0)) * (1 - land) };
    }
    return fly(from, to, v, 0.9);
  }

  function drawTool(t: number, still: boolean, quality: number) {
    const s = host.score;
    const { width: W, height: H, opts: o } = host;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, toolLayer.width, toolLayer.height);
    if (!o.showPencil || (at(s, 'hand', t) <= 0.001 && at(s, 'hand', t + 0.02) <= 0.001)) return;
    const dpr = toolLayer.width / W;
    const key = `${o.pencil}|${o.blue}|${Math.min(W, H)}|${dpr.toFixed(3)}`;
    if (!tool || toolKey !== key) { tool = redlinePencil(o.pencil, o.blue, Math.min(W, H) * 0.056, Math.min(3, dpr)); toolKey = key; }
    // Fingers move the point; the barrel rests in the hand, which follows more slowly. So the pencil
    // pivots about a steadier spot half way up instead of being waved about with every stroke.
    const rest = tool.long * 0.5;
    const steady = (q: number) => {
      let x = 0, y = 0, w = 0;
      for (let i = -3; i <= 3; i++) { const p = tip(q + i * 0.055), k = 4 - Math.abs(i); x += p.x * k; y += p.y * k; w += k; }
      return [x / w, y / w];
    };
    const where = (q: number, palm: number[]) => {
      const p = tip(q);
      const e = at(s, 'hand', q);
      const away = 1 - e;
      const lean = 0.86 + (palm[0] / W - 0.5) * 0.26 + noise1(q * 1.9, o.seed + 3) * 0.03;
      const pivot = Math.atan2(palm[1] + Math.sin(lean) * rest - p.y, palm[0] + Math.cos(lean) * rest - p.x);
      const x = mix(W + S * 0.8, p.x, e), y = mix(H + S * 0.6, p.y, e) + Math.sin(Math.PI * clamp(e)) * -S * 0.3;
      return { x, y, lift: clamp(p.lift + away * 1.6, 0, 2), turn: pivot + p.lift * 0.05 - away * 0.25 };
    };
    const open = 1 / 72; // shorter than the type's shutter: the point has to stay readable
    const palm = steady(t - open / 2), palm2 = steady(t + open / 2);
    const hold = (v: number) => where(t + v * open, [mix(palm[0], palm2[0], v + 0.5), mix(palm[1], palm2[1], v + 0.5)]);
    const a = hold(-0.5), b = hold(0.5);
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const n = far < 1.5 ? 1 : Math.min(still ? 40 : 3 + Math.round(5 * quality), Math.ceil(far / 1.5));
    tctx.globalCompositeOperation = n > 1 ? 'lighter' : 'source-over';
    const k = tool;
    const h = k.body.height / k.scale / 2, hs = k.shade.height / k.scale / 2;
    for (let i = 0; i < n; i++) {
      const p = hold((i + 0.5) / n - 0.5);
      const c = Math.cos(p.turn + 0.2), q = Math.sin(p.turn + 0.2);
      tctx.setTransform(c * dpr, q * dpr, -q * dpr, c * dpr, (p.x + p.lift * S * 0.05) * dpr, (p.y + p.lift * S * 0.2) * dpr);
      tctx.globalAlpha = (1 / n) * (1 - 0.35 * clamp(p.lift));
      tctx.drawImage(k.shade, -k.pad, -hs, k.shade.width / k.scale, k.shade.height / k.scale);
    }
    // The barrel must cover its own shadow, sample by sample, so it goes on in a second pass.
    for (let i = 0; i < n; i++) {
      const p = hold((i + 0.5) / n - 0.5);
      const c = Math.cos(p.turn), q = Math.sin(p.turn);
      const near = 1 + p.lift * 0.03;
      tctx.setTransform(c * dpr * near, q * dpr * near, -q * dpr * near, c * dpr * near, p.x * dpr, p.y * dpr);
      tctx.globalAlpha = 1 / n;
      tctx.drawImage(k.body, -k.pad, -h, k.body.width / k.scale, k.body.height / k.scale);
    }
    tctx.globalAlpha = 1;
    tctx.globalCompositeOperation = 'source-over';
  }

  return {
    layout(changed) {
      const n = layout(changed);
      notesOf = new Map(marks.flatMap((m) => m.notes.map((q) => [q.a, q] as const)));
      byAfter = new Map(types.filter((q) => q.b < 0).map((q) => [q.a, q]));
      return n;
    },
    draw({ t, still, quality }) {
      const s = host.score;
      const { width: W } = host;
      const pull = at(s, 'pull', t);
      const going = pull !== 0;
      const p = slide(pull);
      top.el.style.transform = going ? `translate(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px) rotate(${p.turn.toFixed(5)}rad)` : 'none';
      top.el.style.visibility = pull >= 1 ? 'hidden' : 'visible';
      top.line.style.display = going ? 'none' : 'block';
      if (printed !== (going ? 'bare' : 'full')) { printSheet(top.print, !going); printed = going ? 'bare' : 'full'; }
      const paper = !bare();
      top.stock.style.boxShadow = going && paper ? `0 0 ${(S * 0.05).toFixed(1)}px rgba(16,24,40,.34),${(S * 0.05).toFixed(1)}px ${(S * 0.14).toFixed(1)}px ${(S * 0.5).toFixed(1)}px rgba(16,24,40,.3)` : 'none';
      under.el.style.display = going ? 'block' : 'none';
      // The lower sheet is dragged along a little by friction, then lies still.
      const drag = Math.sin(Math.PI * clamp(pull * 1.15)) * S * 0.09;
      under.el.style.transform = drag > 0.01 ? `translate(${(-0.94 * drag).toFixed(2)}px,${(0.34 * drag).toFixed(2)}px) rotate(${(-drag * 0.02).toFixed(3)}deg)` : 'none';
      under.el.style.opacity = paper ? '1' : clamp(pull * 1.6 - 0.6).toFixed(3); // no paper to hide behind
      const l = at(s, 'light', t);
      light.style.transform = `translate(${((l - 0.5) * W * 0.12).toFixed(2)}px,0)`;
      placeType(t, still);
      if (going) drawLeaving(t, still, quality);
      else drawWax(t, quality);
      drawTool(t, still, quality);
    },
  };
}

/** Fibres and tooth of uncoated stock, as a faint tiling picture that suits any paper colour. */
let redlineStockArt: HTMLCanvasElement | null = null;
function redlineStock(): HTMLCanvasElement {
  if (redlineStockArt) return redlineStockArt;
  const { data, size: n } = redlineTooth();
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      // Lit from the upper left: slope of the tooth, plus a little of its height.
      const slope = data[((y + 1) % n) * n + ((x + 1) % n)] - data[i];
      const v = slope * 0.6 + (0.5 - data[i]) * 0.25;
      const o = i * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v > 0 ? 255 : 20;
      img.data[o + 3] = Math.min(255, Math.abs(v) * (v > 0 ? 84 : 26));
    }
  }
  ctx.putImageData(img, 0, 0);
  return (redlineStockArt = c);
}

export const redline = define({
  id: 'redline',
  params,
  score,
  mount,
  poster: 0.52, // always a marked-up proof, see `gone` above
  ratio: 0.625,
  say: (o) => redlineCrop(o.after, REDLINE_MAX).replace(/\s+/g, ' ').trim(),
});
