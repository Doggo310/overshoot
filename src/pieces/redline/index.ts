import {
  at, clamp, color, curves, define, font, fontAt, isCjk, measurer, mix, noise1, num, rgba, smooth, text,
  type CommonOptions, type Host, type Key, type Renderer, type Score, type TextBlock, type Values,
} from '../../core';
import { REDLINE_MAX, redlineCrop, redlineDiff, type RedlineDiff } from './diff';
import { redlineForget } from './hand';
import { RedlineWax, redlineInk, redlineReach, type RedlineHand, type RedlineStroke } from './brush';
import { redlineCase, redlineMarks, redlinePace, type RedlineMark } from './marks';
import { redlineSetting } from './setting';
import { redlineGrip, type RedlineGrip } from './grip';
import { REDLINE_GRAIN, REDLINE_PILE, RedlineScene, redlineCamera, redlineProject, type RedlineCamera, type Vec3 } from './scene';

/**
 * Redline: give it a sentence and its corrected version. It works out which proof marks an editor
 * would make, makes them with a red pencil, taps the page, and the type resets itself.
 *
 * Type and marks are drawn flat, on two canvases the size of the sheet; the scene photographs them.
 * The corrected sentence also lies over the picture as real, invisible text, to select and copy.
 */
const params = {
  before: text('The final\nfinal darft.', '原稿', { multiline: true, max: REDLINE_MAX, hint: '中文逐字比對，英文逐詞比對' }),
  after: text('Not the\nfinal draft.', '定稿', { multiline: true, max: REDLINE_MAX, hint: '校對符號由兩句的差異決定' }),
  slug: text('Front page    Headline    2nd proof', '頁眉', { max: 60, hint: '印在版面上緣的稿名與校次' }),
  font: font('800 "Source Serif 4", "Source Serif Pro", Charter, "Iowan Old Style", Georgia, "Noto Serif TC", "Songti TC", "PMingLiU", serif', '標題字體'),
  hand: font('"Iansui", "Klee One", "Bradley Hand", "Segoe Print", "Kaiti TC", "BiauKai", "DFKai-SB", cursive', '手寫字體', { hint: '中文取這個字體的骨架；英文字母與數字是內建的編輯手寫' }),
  paper: color('#f4f4f2', '紙色'),
  ink: color('#0a0a0a', '油墨顏色'),
  pencil: color('#f0240a', '紅筆顏色'),
  desk: color('#1b1a19', '桌面顏色'),
  neat: num(0.6, '工整度', { min: 0, max: 1, hint: '0 = 火氣很大的主編，1 = 有耐心的校對' }),
  pressure: num(0.65, '下筆力道', { min: 0, max: 1, hint: '越重，線越粗、紙紋越淺' }),
  view: num(0.62, '視角', { min: 0, max: 1, hint: '0 = 正上方，1 = 貼近桌面從側面看' }),
  focus: num(0.5, '景深', { min: 0, max: 1, hint: '越高，前後越模糊；焦點跟著筆尖' }),
  lamp: num(-165, '燈的方位', { min: -180, max: 180, step: 5, unit: '°', hint: '−90 = 紙的上方，0 = 右邊' }),
};
type Options = Values<typeof params> & CommonOptions;

const REDLINE_READ = 1.25; // the sentence is read before anyone touches it
const REDLINE_WIDE = 1000; // the type area is this many units wide, whatever the stage

/** Timing. Each correction takes as long as its handwriting needs; everything after follows from that. */
function score(o: Options, n: number): Score {
  const d = redlineDiff(o.before, o.after);
  const E = d.edits.length;
  const pace = redlinePace(d, o.neat);
  const crowd = Math.min(1, 6 / Math.max(1, E)); // many corrections: shorter ways between them
  const pen: Key[] = [];
  let t = REDLINE_READ;
  d.edits.forEach((_, k) => {
    // The second one takes a thought; after that the hand knows where it is going.
    if (k) t += (k === 1 ? 0.52 : 0.36) * Math.max(0.4, crowd);
    pen.push({ t, v: k, e: 'linear' }, { t: (t += pace.mark[k] + pace.write[k]), v: k + 1, e: 'hold' });
  });
  const done = t;
  if (E) t += 0.12;
  pen.push({ t, v: E, e: 'linear' }, { t: (t += 0.85), v: E + 1 });
  const tap = t - 0.85 * (1 - REDLINE_TAPS[1]); // the second tap sets the type moving
  const drops = Math.max(1, d.edits.reduce((s, e) => s + (e.kind === 'swap' ? 0 : e.a1 - e.a0), 0));
  const rush = Math.min(1, 14 / Math.max(1, n)); // long sentences share the same second
  const fall = Math.min(0.06, 0.4 / drops);
  const gone = E ? tap : t;
  const hold = gone + (E ? 2.45 : 2);
  return {
    tracks: {
      pen: { label: '校對', unit: '處', count: 1, keys: pen },
      hand: { label: '鉛筆進出', count: 1, keys: [{ t: 0.62, v: 0, e: [0.2, 0.6, 0.25, 1] }, { t: REDLINE_READ - 0.05, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.55, 0, 0.85, 0.5] }, { t: hold + 0.42, v: 0 }] },
      clear: { label: '收去筆跡', each: Math.min(0.07, 0.4 / Math.max(1, E)), count: Math.max(1, E), keys: [{ t: gone, v: 0, e: [0.5, 0, 0.3, 1] }, { t: gone + 0.4, v: 1 }] },
      reflow: { label: '重排', unit: '字', each: 0.016 * rush, keys: [{ t: gone + 0.1, v: 0, e: [0.5, -0.12, 0.2, 1.06] }, { t: gone + 0.82, v: 1 }] },
      drop: { label: '補字落位、上墨', unit: '字', each: fall, count: drops, keys: [{ t: gone + 0.08, v: 0, e: [0.45, -0.3, 0.7, 0.7] }, { t: gone + 0.6, v: 1, e: 'linear' }, { t: gone + 0.74, v: 1, e: [0.3, 0, 0.5, 1] }, { t: gone + 1.35, v: 2 }] },
      lay: { label: '放下鉛筆', count: 1, keys: [{ t: t + 0.1, v: 0, e: [0.5, 0, 0.3, 1] }, { t: t + 0.95, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.4, v: 0.55 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: [0.3, 0.2, 0.7, 0.9] }, { t: hold, v: 1, e: curves.swing }, { t: hold + 0.95, v: 0 }] },
      pull: { label: '抽換校樣', count: 1, keys: [{ t: hold + 0.1, v: 0, e: [0.5, 0, 0.6, 0.3] }, { t: hold + 0.24, v: -0.012, e: [0.6, 0, 0.5, 0.95] }, { t: hold + 0.86, v: 1 }] },
    },
    marks: E ? [{ t: REDLINE_READ, label: '下筆' }, { t: done, label: '改完' }, { t: tap, label: '敲兩下' }, { t: gone + 0.6, label: '補字落定' }] : [{ t: tap, label: '敲兩下' }],
    hold,
    end: hold + 0.95,
  };
}
/** When the point meets the paper during the last gesture, as shares of it. */
const REDLINE_TAPS = [0.5, 0.82] as const;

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
  ch: string;
  /** Half its advance: letters are scaled and turned about the middle of their ink. */
  half: number;
  mid: number;
  /** Index in the first and second text, -1 where it does not appear. */
  b: number;
  a: number;
  /** Which correction removes it, -1 for letters that stay. */
  edit: number;
  /** Order among the letters that move, or among those written in. */
  rank: number;
  /** +1 / -1 for the two halves of a swap: one goes over, the other under. */
  pass: number;
}

/** A canvas nobody sees, the size of the sheet. */
interface RedlineLayer { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }
function redlineLayer(): RedlineLayer {
  const canvas = document.createElement('canvas');
  return { canvas, ctx: canvas.getContext('2d')! };
}

/**
 * Hairlines and small print need pixels more than they need samples. A slow graphics card is given a coarser
 * picture, but this one never goes below 0.8 pixels per CSS pixel on a small stage.
 * The size is therefore set here, where the quality of the frame is known, and not from outside.
 */
function redlineOwnSize(c: HTMLCanvasElement): (w: number, h: number) => void {
  const real = (['width', 'height'] as const).map((k) => {
    const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k)!;
    Object.defineProperty(c, k, { configurable: true, get: () => own.get!.call(c), set: () => {} });
    return (v: number) => { const n = Math.max(1, Math.round(v)); if (c[k] !== n) own.set!.call(c, n); };
  });
  return (w, h) => { real[0](w); real[1](h); };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const view = host.canvas();
  const resize = redlineOwnSize(view);
  const scene = new RedlineScene(view);
  // Rules the page has for p or span must not reach this text, hence the plain element and inline styles.
  const copy = document.createElement('div');
  copy.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;color:transparent;white-space:pre;user-select:text;cursor:text;';
  host.root.append(copy);

  const plain = redlineLayer(); // what is printed besides the headline
  const type = redlineLayer();
  const live = redlineLayer(); // wax as it is now
  const dry = redlineLayer(); // strokes that are finished and lie still
  let dried = 0;
  let dryKey = '';
  let typeKey = '';
  let waxKey = '';
  let liveKey = '';

  let d: RedlineDiff = redlineDiff('', '');
  let A!: TextBlock;
  let B!: TextBlock;
  let S = 100;
  let grown = 1; // size of the corrected version, relative to S
  let sheet: [number, number] = [1400, 1100];
  let k = 1; // canvas pixels per unit
  let headY = 0; // baseline of the running head
  let ox = 0;
  let oy = 0;
  let frame: [number, number, number, number] = [0, 0, 1, 1]; // what the picture must show
  let types: RedlineType[] = [];
  let marks: RedlineMark[] = [];
  let queue: { s: RedlineStroke; mark: number }[] = [];
  let taps: { x: number; y: number } = { x: 0, y: 0 };
  let rest: { x: number; y: number; turn: number } = { x: 0, y: 0, turn: 0 };
  let grips: RedlineGrip[] = []; // how the pencil is held for each correction, and for the taps
  let girth = 20;
  let red!: RedlineWax;
  let version = 0;
  let rgbInk = [0, 0, 0];
  let rgbRed = [0, 0, 0];
  let notesOf = new Map<number, { x: number; y: number; size: number; turn: number }>();
  let byAfter = new Map<number, RedlineType>();

  /* ---- building ---- */
  function set() {
    types = [];
    let written = 0;
    const put = (b: number, a: number, edit: number) => {
      const g = b >= 0 ? B.glyphs[b] : A.glyphs[a];
      const size = b >= 0 ? S : A.size;
      types.push({ ch: g.ch, half: g.w / size / 2, mid: g.cjk ? 0.37 : 0.25, b, a, edit, rank: b < 0 ? written++ : 0, pass: 0 });
    };
    d.to.forEach((a, b) => put(b, a, a < 0 ? d.edits.findIndex((e) => e.kind !== 'swap' && b >= e.b0 && b < e.b1) : -1));
    d.edits.forEach((e, q) => { if (e.kind !== 'swap') for (let i = e.a0; i < e.a1; i++) put(-1, i, q); });
    let moved = 0;
    for (const q of types.filter((v) => v.a >= 0 && v.b >= 0).sort((p, r) => p.a - r.a)) {
      const p = B.glyphs[q.b], r = A.glyphs[q.a];
      q.rank = grown !== 1 || Math.hypot(p.x - r.x, p.y - r.y) > 0.5 || moved ? moved++ : 0;
      d.edits.forEach((e, i) => { if (e.kind === 'swap') { if (q.b >= e.b0 && q.b < e.b1) { q.pass = -1; q.edit = i; } else if (q.b >= e.c0 && q.b < e.c1) { q.pass = 1; q.edit = i; } } });
    }
    byAfter = new Map(types.filter((q) => q.b < 0).map((q) => [q.a, q]));
    notesOf = new Map(marks.flatMap((m) => m.notes.map((q) => [q.a, q] as const)));
  }

  /** The printed furniture of a proof: slug line, trim marks, a register cross. */
  function furnish(ctx: CanvasRenderingContext2D) {
    const [W, H] = sheet;
    const o = host.opts;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = ctx.fillStyle = o.ink;
    const left = ox, right = W - ox;
    const css = (frame[2] - frame[0]) / (host.width * 0.86); // units per CSS pixel
    let px = Math.max(29, 16 * css); // small stage, larger print
    const line = Math.max(2.4, 1.1 * css), y = headY;
    ctx.fillRect(left, y - px * 1.25, right - left, line);
    const plainFont = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '');
    const slug = redlineCrop(o.slug, 60);
    ctx.font = fontAt(`600 ${plainFont}`, px);
    const wide = ctx.measureText(slug).width;
    if (wide > (right - left) * 0.8) { px *= ((right - left) * 0.8) / wide; ctx.font = fontAt(`600 ${plainFont}`, px); }
    if (px < 8 * css) return; // nobody could read it
    // Spread over the measure, as a running head is.
    const parts = slug.split(/\s{2,}/).filter(Boolean);
    parts.forEach((s, i) => {
      const w = ctx.measureText(s).width;
      ctx.fillText(s, parts.length < 2 ? left : left + (right - left - w) * (i / (parts.length - 1)), y);
    });
    ctx.lineWidth = Math.max(1.5, 0.9 * css);
    const m = 30, l = 34;
    ctx.beginPath();
    for (const [x, q, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      ctx.moveTo(x, q + sy * 10);
      ctx.lineTo(x, q + sy * (10 + l));
      ctx.moveTo(x + sx * 10, q);
      ctx.lineTo(x + sx * (10 + l), q);
    }
    ctx.stroke();
  }

  const drawLetters = (ctx: CanvasRenderingContext2D, block: TextBlock) => {
    ctx.font = fontAt(host.opts.font, block.size);
    ctx.fontKerning = 'none';
    ctx.fillStyle = host.opts.ink;
    for (const g of block.glyphs) ctx.fillText(g.ch, ox + g.x, oy + g.y);
  };

  function layout(changed: ReadonlySet<string>): number {
    const o = host.opts;
    const { width: W, height: H } = host;
    const has = (...names: string[]) => changed.has('*') || names.some((q) => changed.has(q));
    host.needFont(o.font, o.before + o.after + o.slug + '國x');
    host.needFont(o.hand, o.after);
    if (has('font')) redlineForget();
    if (red?.color !== o.pencil) { red = new RedlineWax(o.pencil); version++; }
    const rgb = (c: string) => rgba(c).slice(0, 3).map((v) => v * 255);
    rgbInk = rgb(o.ink);
    rgbRed = rgb(o.pencil);

    d = redlineDiff(o.before, o.after);
    const planned = has('size', 'font', 'before', 'after', 'hand', 'neat', 'pressure', 'seed', 'view');
    if (planned) {
      const aspect = W / Math.max(1, H);
      const slant = Math.cos(0.04 + o.view * 0.98); // a page seen from the side has room for more lines
      const height = clamp(REDLINE_WIDE / aspect / slant, 420, 2600);
      const box = { font: o.font, width: REDLINE_WIDE, height: height * 0.93, max: Math.min(REDLINE_WIDE, height) * 0.42 };
      const first = redlineCrop(o.before, REDLINE_MAX), last = redlineCrop(o.after, REDLINE_MAX);
      // Set tight. Only when words have to be written between two lines do the lines stand further apart.
      const wide = [...first + last].some(isCjk);
      for (const leading of wide ? [1.26, 1.72] : [0.98, 1.5]) {
        [B, A] = redlineSetting(first, last, { ...box, leading, tracking: wide ? 0 : -0.028 });
        const line = (i: number) => B.glyphs[Math.min(i, B.glyphs.length - 1)]?.line ?? 0;
        if (!d.edits.some((e, i) => (e.kind === 'swap' ? line(e.b0) !== line(e.c0) : (e.kind === 'insert' || (e.kind === 'replace' && !redlineCase(d, i))) && line(e.b0) > 0))) break;
      }
      S = B.size;
      grown = A.size / S;
      const tall = Math.max(A.height, B.height);
      ox = 150;
      
      const inkRight = Math.max(200, ...[A, B].flatMap((b) => b.lines.map((l) => l.x + l.w)));
      // The sheet runs out of the picture on the right; its left edge stays in sight.
      sheet = [Math.max(REDLINE_WIDE, (height * slant * aspect) / 0.8) + ox * 2, Math.max(tall + 500, height * 1.16)];
      oy = 250 + (sheet[1] - tall - 500) * 0.36;
      // Room for the running head above anything written over the first line.
      const extra = Math.max(0, S * 0.8 + 170 - oy);
      oy += extra;
      sheet[1] += extra;
      const pen: RedlineHand = { width: S * (0.062 + 0.05 * o.pressure + 0.012 * (1 - o.neat)), pressure: o.pressure, neat: o.neat, seed: o.seed };
      marks = redlineMarks(d, B, { S, x: ox, y: oy, left: ox * 0.5, right: sheet[0] - ox * 0.5, hand: pen, handFont: o.hand, pace: redlinePace(d, o.neat) });
      queue = marks.flatMap((q, i) => q.strokes.map((s) => ({ s, mark: i })));
      girth = clamp(S * 0.115, 13, 30);

      const top = Math.min(...[A, B].map((b) => (b.lines[0]?.y ?? S) - b.size * 0.74));
      const foot = Math.max(...[A, B].map((b) => (b.lines[b.lines.length - 1]?.y ?? S) + b.size * 0.22));
      const notes = marks.flatMap((m) => m.notes);
      const head = Math.max(S * 0.1, oy + top - Math.min(1e6, ...notes.map((q) => q.y - q.size * 0.8)));
      frame = [ox, oy + top - head, ox + inkRight, oy + foot + S * 0.12];
      headY = Math.min(oy - 74, frame[1] - 26);
      const tail = B.lines[B.lines.length - 1];
      const foothold = oy + (tail?.y ?? S), beside = ox + (tail ? tail.x + tail.w : 0) + S * 0.32;
      // Beside the last line, or below it where that line fills the picture.
      taps = beside < frame[2] ? { x: Math.min(beside, sheet[0] - 60), y: foothold - S * 0.1 } : { x: frame[2] - S * 0.5, y: foothold + S * 0.3 };
      const end = A.lines[A.lines.length - 1];
      const low = oy + (end?.y ?? S) + A.size * 0.2;
      rest = { x: ox + REDLINE_WIDE * 0.42, y: Math.max(low + girth * 3, Math.min(frame[3] - S * 0.1, low + S * 0.55)), turn: -0.09 };
      set();
      version++;
    }
    if (planned || has('lamp')) {
      const eye = redlineCamera(frame, W / H, o.view, 0.89);
      const boxes = B.glyphs.map((g): [number, number, number, number] => [ox + g.x, oy + g.y - S * (g.cjk ? 0.86 : 0.7), ox + g.x + g.w, oy + g.y + S * 0.04]);
      grips = [];
      for (const m of [...marks.map((q) => q.strokes), []]) {
        const way = m.length ? m.flatMap((q) => [0, 0.5, 1].map((u) => { const i = Math.round(u * (q.n - 1)); return { x: q.x[i], y: q.y[i] }; })) : [taps];
        grips.push(redlineGrip(eye, way, boxes, lampAt().lamp, girth, grips[grips.length - 1]));
      }
    }
    // As many pixels as the picture will show, and no more.
    // The quality of the moment has no say in it: it changes without a new layout.
    const want = Math.min(2048 / Math.max(...sheet), (host.width * Math.max(host.dpr, Math.min(1.6, window.devicePixelRatio || 1)) * 1.15) / (frame[2] - frame[0]));
    if (planned || Math.abs(want - k) > 1e-6 || has('ink', 'slug')) {
      k = want;
      for (const l of [plain, type, live, dry]) { l.canvas.width = Math.max(1, Math.round(sheet[0] * k)); l.canvas.height = Math.max(1, Math.round(sheet[1] * k)); }
      furnish(plain.ctx);
      type.ctx.setTransform(1, 0, 0, 1, 0, 0);
      type.ctx.clearRect(0, 0, type.canvas.width, type.canvas.height);
      type.ctx.drawImage(plain.canvas, 0, 0);
      type.ctx.setTransform(k, 0, 0, k, 0, 0);
      drawLetters(type.ctx, B);
      scene.under.send(type.canvas); // the next proof still has all the mistakes
      typeKey = waxKey = dryKey = liveKey = '';
    }
    if (planned) {
      const m = measurer(o.font, A.size).measureText('國x');
      const high = A.size * 1.3, base = (high + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      copy.replaceChildren(...A.lines.map((l) => {
        const line = document.createElement('span');
        const run = A.glyphs.slice(l.from, l.to);
        // A copied sentence is one line of text: a Latin line ends in a space.
        line.textContent = run.map((g, i) => (i && d.spaced[l.from + i] ? ' ' : '') + g.ch).join('') + (d.spaced[l.to] ? ' ' : '');
        line.style.cssText = `position:absolute;left:${(ox + l.x).toFixed(1)}px;top:${(oy + l.y - base).toFixed(1)}px;font:${fontAt(o.font, A.size).replace(`${A.size}px `, `${A.size}px/${high}px `)};letter-spacing:${isCjk(run[0]?.ch ?? '') ? 0 : -0.028}em;`;
        return line;
      }));
    }
    return Math.max(1, types.filter((q) => q.a >= 0 && q.b >= 0).length);
  }

  /* ---- drawing ---- */
  /** Where one letter is at time t: origin of its box, size in em, turn. */
  function pose(q: RedlineType, t: number) {
    const s = host.score;
    if (q.b >= 0 && q.a >= 0) {
      const p = B.glyphs[q.b], r = A.glyphs[q.a];
      const u = at(s, 'reflow', t, q.rank);
      const hop = q.pass ? Math.sin(Math.PI * clamp(u)) * S * 0.36 * q.pass : 0;
      return { x: mix(p.x, r.x, u), y: mix(p.y, r.y, u) - hop, size: S * mix(1, grown, u), flat: 1, turn: q.pass ? Math.sin(2 * Math.PI * clamp(u)) * 0.12 * q.pass : 0, seen: 1 };
    }
    if (q.b >= 0) {
      const p = B.glyphs[q.b];
      const u = at(s, 'clear', t, q.edit);
      // Pressed flat into the line that crossed it out.
      return { x: p.x, y: p.y, size: S, flat: 1 - 0.97 * smooth(0, 0.62, u), turn: 0, seen: 1 - smooth(0.42, 0.6, u) };
    }
    const r = A.glyphs[q.a];
    const n = notesOf.get(q.a);
    const u = clamp(at(s, 'drop', t, q.rank), -1, 1);
    if (!n) return { x: r.x, y: r.y, size: A.size, flat: 1, turn: 0, seen: u > 0.5 ? 1 : 0 };
    const lead = u > 0 ? 1 - (1 - u) ** 2 : u; // over its place first, then down into it
    return { x: mix(n.x - ox, r.x, lead), y: mix(n.y - oy, r.y, u), size: mix(n.size, A.size, u), flat: 1, turn: mix(n.turn, 0, clamp(u)), seen: smooth(0.42, 0.86, u) };
  }

  /** The part of the sheet where letters and marks can be, in canvas pixels. The rest never changes. */
  function field(): [number, number, number, number] {
    const m = S * 0.7, { width, height } = live.canvas;
    const l = clamp(Math.floor((Math.min(frame[0], ox * 0.5) - m) * k), 0, width - 1), u = clamp(Math.floor((frame[1] - m) * k), 0, height - 1);
    return [l, u, clamp(Math.ceil((frame[2] + m) * k), l + 1, width) - l, clamp(Math.ceil((frame[3] + m) * k), u + 1, height) - u];
  }

  /** Draw the headline only when a letter has moved since the last time. */
  function setType(t: number, still: boolean) {
    const s = host.score;
    const open = 1 / 48; // a 180° shutter at 24 frames per second
    let key = `${version}|${still}`;
    const list = types.map((q) => {
      const p = pose(q, t);
      const v0 = pose(q, t - open / 2), v1 = pose(q, t + open / 2);
      const wet = q.b < 0 ? 1 - clamp(at(s, 'drop', t, q.rank) - 1) : 0;
      const dx = v1.x - v0.x, dy = v1.y - v0.y;
      key += `|${p.x.toFixed(2)},${p.y.toFixed(2)},${p.size.toFixed(2)},${p.flat.toFixed(3)},${p.turn.toFixed(4)},${p.seen.toFixed(3)},${wet.toFixed(3)},${dx.toFixed(1)},${dy.toFixed(1)}`;
      return { q, p, dx, dy, wet };
    });
    if (key === typeKey) return;
    const box = typeKey ? field() : undefined;
    typeKey = key;
    const { ctx, canvas } = type;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    const [l, u, w, h] = box ?? [0, 0, canvas.width, canvas.height];
    ctx.clearRect(l, u, w, h);
    ctx.drawImage(plain.canvas, l, u, w, h, l, u, w, h);
    ctx.font = fontAt(host.opts.font, 100);
    ctx.fontKerning = 'none';
    for (const { q, p, dx, dy, wet } of list) {
      if (p.seen <= 0.002) continue;
      const far = Math.hypot(dx, dy);
      const n = far < S * 0.012 ? 1 : clamp(Math.ceil(far / (still ? 1.6 : 4)), 3, still ? 24 : 9);
      ctx.fillStyle = `rgb(${rgbInk.map((v, i) => Math.round(mix(v, rgbRed[i], wet))).join(',')})`;
      // Dense enough to stay black where all exposures overlap, thin where the letter only passed by.
      ctx.globalAlpha = n > 1 ? (1 - 0.004 ** (1 / n)) * p.seen : p.seen;
      const f = p.size / 100;
      const c = Math.cos(p.turn) * f * k, z = Math.sin(p.turn) * f * k;
      const cx = p.x + q.half * p.size, cy = p.y - q.mid * p.size;
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) - 0.5 : 0;
        ctx.setTransform(c, z, -z * p.flat, c * p.flat, (ox + cx + dx * u) * k, (oy + cy + dy * u) * k);
        ctx.fillText(q.ch, -q.half * 100, q.mid * 100);
      }
    }
    ctx.globalAlpha = 1;
    scene.print.send(canvas, box);
  }

  /** A stroke at progress `u` of its mark. */
  const strokeEnd = (s: RedlineStroke, u: number) => redlineReach(s, (u - s.from) / Math.max(1e-6, s.to - s.from));

  function setWax(t: number, quality: number) {
    const s = host.score;
    const E = marks.length;
    const P = Math.min(at(s, 'pen', t), E);
    const clearing = marks.map((_, i) => at(s, 'clear', t, i));
    const drops = [...byAfter.values()].map((q) => at(s, 'drop', t, q.rank));
    const cleared = clearing.some((v) => v > 0);
    const over = cleared && clearing.every((v) => v >= 1) && drops.every((v) => v >= 1);
    const key = `${version}|${k}|${over ? 'none' : cleared ? `${clearing.map((v) => v.toFixed(4))}|${drops.map((v) => v.toFixed(4))}` : P.toFixed(5)}`;
    if (key === waxKey) return;
    waxKey = key;
    const { ctx, canvas } = live;
    let box: number[] | undefined;
    if (!cleared) {
      let full = 0;
      while (full < queue.length && P >= queue[full].mark + queue[full].s.to - 1e-9) full++;
      const now = `${version}|${canvas.width}`;
      if (now !== dryKey || full < dried) {
        dry.ctx.setTransform(1, 0, 0, 1, 0, 0);
        dry.ctx.clearRect(0, 0, dry.canvas.width, dry.canvas.height);
        dryKey = now;
        dried = 0;
      }
      dry.ctx.setTransform(k, 0, 0, k, 0, 0);
      while (dried < full) redlineInk(dry.ctx, queue[dried++].s, red, REDLINE_GRAIN);
      const last = queue[full];
      // Between two frames of one stroke nothing changes outside it.
      const same = `${now}|${full}`;
      if (same === liveKey && last) {
        let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
        for (let i = 0; i < last.s.n; i++) { x0 = Math.min(x0, last.s.x[i]); x1 = Math.max(x1, last.s.x[i]); y0 = Math.min(y0, last.s.y[i]); y1 = Math.max(y1, last.s.y[i]); }
        const rim = girth * 2;
        const l = clamp(Math.floor((x0 - rim) * k), 0, canvas.width), u = clamp(Math.floor((y0 - rim) * k), 0, canvas.height);
        const w = clamp(Math.ceil((x1 + rim) * k), 0, canvas.width) - l, h = clamp(Math.ceil((y1 + rim) * k), 0, canvas.height) - u;
        if (w > 0 && h > 0) box = [l, u, w, h];
      }
      liveKey = same;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const [l, u, w, h] = box ?? [0, 0, canvas.width, canvas.height];
      ctx.clearRect(l, u, w, h);
      if (full) ctx.drawImage(dry.canvas, l, u, w, h, l, u, w, h);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      if (last && P > last.mark + last.s.from) redlineInk(ctx, last.s, red, REDLINE_GRAIN, { to: strokeEnd(last.s, P - last.mark) });
    } else {
      if (liveKey === 'cleared') box = field();
      liveKey = 'cleared';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(...(box ?? [0, 0, canvas.width, canvas.height]) as [number, number, number, number]);
    }
    if (cleared && !over) {
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const rich = quality > 0.6;
      marks.forEach((m, i) => {
        const c = clearing[i];
        for (const q of m.strokes) {
          if (q.glyph < 0) {
            // Pulled out from the tail, like a thread.
            redlineInk(ctx, q, red, REDLINE_GRAIN, { from: smooth(0.1, 1, c) * (q.n - 1), fade: smooth(0.5, 1, c) * 0.6, rich });
            continue;
          }
          const n = m.notes[q.glyph];
          const letter = byAfter.get(n.a);
          const u = letter ? at(s, 'drop', t, letter.rank) : c;
          const fade = smooth(0.5, 0.95, u);
          if (fade >= 1) continue;
          const p = letter ? pose(letter, t) : null;
          if (p && letter) {
            const g = p.size / n.size;
            ctx.save();
            ctx.translate(ox + p.x, oy + p.y);
            ctx.rotate(p.turn - n.turn);
            ctx.scale(g, g);
            ctx.translate(-n.x, -n.y);
            redlineInk(ctx, q, red, REDLINE_GRAIN, { fade, rich });
            ctx.restore();
          } else redlineInk(ctx, q, red, REDLINE_GRAIN, { fade, rich });
        }
      });
    }
    scene.wax.send(canvas, box);
  }

  /** Where the point is: on the paper while it draws, in the air between marks. `lift` counts in ems. */
  function tip(t: number): { x: number; y: number; lift: number } {
    const keys = host.score.tracks.pen.keys;
    const E = marks.length;
    const P = at(host.score, 'pen', t);
    const start = (q: RedlineStroke) => ({ x: q.x[0], y: q.y[0] });
    const stop = (q: RedlineStroke) => ({ x: q.x[q.n - 1], y: q.y[q.n - 1] });
    const fly = (a: { x: number; y: number }, b: { x: number; y: number }, u: number, high: number) => {
      const e = redlineEase(u);
      const far = Math.hypot(b.x - a.x, b.y - a.y) / S;
      return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e), lift: Math.min(1, far * 0.4 + 0.08) * high * Math.sin(Math.PI * clamp(u)) ** 0.8 };
    };
    const lastOf = (i: number) => { while (i > 0 && !marks[i].strokes.length) i--; return marks[i]?.strokes ?? []; };
    const i = Math.min(E, Math.floor(P + 1e-9));
    const u = P - i;
    if (i >= E) {
      // Over to the free side of the line, and two taps: go on, set it.
      const from = E ? lastOf(E - 1) : [];
      const a = from.length ? stop(from[from.length - 1]) : taps;
      const [one, two] = REDLINE_TAPS;
      if (u <= one) {
        const f = fly(a, taps, u / (one * 0.8), 0.8);
        return { x: f.x, y: f.y, lift: u <= 1e-6 ? 0 : Math.max(f.lift, 0.42 * smooth(0.3, 0.72, u / one)) * (1 - smooth(0.78, 1, u / one)) };
      }
      const v = u <= two ? (u - one) / (two - one) : (u - two) / (1 - two);
      return { ...taps, lift: u <= two ? 0.3 * Math.sin(Math.PI * v) : 0.16 * smooth(0, 1, v) };
    }
    const list = marks[i].strokes;
    if (!list.length) return { ...taps, lift: 0.4 };
    if (u > 1e-6) {
      const n = list.findIndex((q) => u <= q.to);
      const q = list[n < 0 ? list.length - 1 : n];
      if (u >= q.from) {
        const e = strokeEnd(q, u);
        const m = Math.min(q.n - 2, Math.floor(e));
        return { x: mix(q.x[m], q.x[m + 1], e - m), y: mix(q.y[m], q.y[m + 1], e - m), lift: 0 };
      }
      const p = list[n - 1];
      if (!p) return { ...start(q), lift: 0 };
      return fly(stop(p), start(q), (u - p.to) / Math.max(1e-6, q.from - p.to), 0.4);
    }
    const [t0, t1] = redlineWhen(keys, i);
    const to = start(list[0]);
    // The first time it comes straight in along its own barrel, waits a moment above the place, and goes down.
    if (i === 0) return { ...to, lift: 0.22 * (1 - smooth(t1 - 0.2, t1, t)) };
    const from = lastOf(i - 1);
    const a = from.length ? stop(from[from.length - 1]) : to;
    const span = t1 - t0;
    const v = (t - t0) / Math.max(1e-6, span);
    if (span > 0.45) {
      // Thinking: get there early, hang over the word, then commit.
      const f = fly(a, { x: to.x + S * 0.04, y: to.y - S * 0.05 }, v / 0.55, 0.7);
      const land = smooth(0.78, 1, v);
      return { x: f.x - S * 0.04 * land, y: f.y + S * 0.05 * land, lift: Math.max(f.lift, (0.17 + 0.05 * Math.sin(v * 14)) * smooth(0.25, 0.5, v)) * (1 - land) };
    }
    return fly(a, to, v, 0.7);
  }

  /** The way the pencil is held; it changes on the way from one correction to the next. */
  function grip(t: number): RedlineGrip {
    const E = marks.length;
    const P = at(host.score, 'pen', t);
    const i = Math.min(E, Math.floor(P + 1e-9)), u = P - i;
    const b = grips[i], a = grips[i - 1] ?? b;
    let v = 1;
    if (i >= E) v = u / 0.45;
    else if (u <= 1e-6) { const [t0, t1] = redlineWhen(host.score.tracks.pen.keys, i); v = (t - t0) / Math.max(1e-6, (t1 - t0) * 0.8); }
    const e = redlineEase(v);
    return { turn: mix(a.turn, b.turn, e), rise: mix(a.rise, b.rise, e) };
  }

  /** The pencil in space: its point, and the way its barrel goes from there. */
  function hold(t: number): { p: Vec3; dir: Vec3 } {
    const s = host.score, o = host.opts;
    const q = tip(t);
    // Fingers move the point; the barrel rests in the hand, which follows more slowly.
    let px = 0, py = 0, w = 0;
    for (let i = -3; i <= 3; i++) { const h = tip(t + i * 0.055), f = 4 - Math.abs(i); px += h.x * f; py += h.y * f; w += f; }
    const g = grip(t);
    const turn = g.turn + clamp((q.x - px / w) / S, -1, 1) * 0.1 + clamp((q.y - py / w) / S, -1, 1) * 0.16 + noise1(t * 1.7, o.seed + 3) * 0.03;
    const rise = g.rise + q.lift * 0.1 + noise1(t * 1.3, o.seed + 5) * 0.03;
    const e = at(s, 'hand', t), l = at(s, 'lay', t), away = 1 - e;
    // Put down: the end sinks first, the point follows, the barrel comes to lie on one of its faces.
    const sink = smooth(0, 1, l);
    const x = mix(q.x, rest.x, redlineEase(l)), y = mix(q.y, rest.y, redlineEase(l));
    const high = mix(q.lift * S, girth * 0.93, l) + Math.sin(Math.PI * clamp(l)) * S * 0.34;
    const el = mix(rise, 0, sink) + away * 0.1, tu = mix(turn, rest.turn, sink);
    const dir: Vec3 = [Math.cos(el) * Math.cos(tu), Math.cos(el) * Math.sin(tu), Math.sin(el)];
    const far = away * REDLINE_WIDE * 1.15;
    return { p: [x + dir[0] * far, y + dir[1] * far, high + dir[2] * far + away * S * 0.2], dir };
  }

  /** One lamp, standing off the page; and the place it is turned to. */
  function lampAt(): { lamp: Vec3; aim: Vec3 } {
    const angle = (host.opts.lamp * Math.PI) / 180;
    const aim: Vec3 = [(frame[0] + frame[2]) / 2 + Math.cos(angle) * 110, (frame[1] + frame[3]) / 2 + Math.sin(angle) * 60, 0];
    const away = Math.max(1150, (frame[3] - frame[1]) * 1.25, (frame[2] - frame[0]) * 1.1);
    return { lamp: [aim[0] + Math.cos(angle) * away, aim[1] + Math.sin(angle) * away, away * 0.92], aim };
  }

  /** Where the leaving sheet has got to: pulled away to the left, turning round the hand that holds it. */
  const slide = (v: number): Vec3 => [-v * sheet[0] * 1.75, v * sheet[1] * 0.42, -0.3 * v];

  /** Lay the invisible text exactly over the photographed one. */
  function register(c: RedlineCamera) {
    const { width: W, height: H } = host;
    const row = (a: Vec3, z: number): Vec3 => [a[0] * z, a[1] * z, -(a[0] * c.eye[0] + a[1] * c.eye[1] + a[2] * c.eye[2]) * z];
    const w = row(c.fwd, 1), r = row(c.right, 1 / (c.tan * c.aspect)), u = row(c.up, 1 / c.tan);
    const m = [0, 1, 2].map((i) => [((w[i] + r[i]) * W) / 2 / w[2], ((w[i] - u[i]) * H) / 2 / w[2], 0, w[i] / w[2]]);
    copy.style.transform = `matrix3d(${[...m[0], ...m[1], 0, 0, 1, 0, ...m[2]].map((v) => +v.toFixed(9)).join(',')})`;
  }

  return {
    layout,
    draw({ t, still, quality }) {
      const s = host.score, o = host.opts;
      const { width: W, height: H, dpr } = host;
      const best = dpr / Math.max(0.42, Math.sqrt(quality));
      const scale = Math.max(dpr, Math.min(best, 0.8, Math.sqrt(160000 / (W * H))));
      resize(W * scale, H * scale);
      setType(t, still);
      setWax(t, quality);
      const cam = at(s, 'camera', t);
      const c = redlineCamera(frame, host.width / host.height, o.view, 0.89 + 0.035 * cam, cam);
      if (still) register(c);
      const open = 1 / 72; // shorter than the type's shutter: the point has to stay readable
      const one = hold(t - open / 2), two = hold(t + open / 2);
      const shown = at(s, 'hand', t) > 0.002 || at(s, 'hand', t + open / 2) > 0.002;
      // The focus puller stays with the pencil's point, a little late, and never leaves the type.
      let fx = 0, fy = 0;
      for (let i = 0; i < 5; i++) { const q = tip(t - i * 0.07); fx += q.x / 5; fy += q.y / 5; }
      const l = at(s, 'lay', t), my = (frame[1] + frame[3]) / 2;
      const sharp: Vec3 = [mix(fx, (frame[0] + frame[2]) / 2, 0.5), mix(mix(my, fy, 0.55 * at(s, 'hand', t)), mix(my, oy + (A.lines[A.lines.length - 1]?.y ?? S), 0.4), clamp(l)), 0];
      const pull = at(s, 'pull', t), drag = smooth(0, 0.45, pull);
      const from = slide(at(s, 'pull', t - open / 2)), to = slide(at(s, 'pull', t + open / 2)), here = slide(pull);
      scene.draw({
        camera: c, sharp, lens: o.focus * redlineProject(c, sharp)[2] * 0.016,
        pull: here, rush: [to[0] - from[0], to[1] - from[1], to[2] - from[2]], lift: 46 * smooth(0, 0.1, Math.abs(pull)),
        next: [REDLINE_PILE[0] * (1 - drag), REDLINE_PILE[1] * (1 - drag), REDLINE_PILE[2] * (1 - drag)],
        waxed: !waxKey.endsWith('|none'), ...lampAt(),
        paper: o.paper, desk: o.desk, red: o.pencil,
        tip: [one.p, two.p], dir: [one.dir, two.dir], girth: shown ? girth : 0, reach: Math.max(girth * 60, Math.hypot(frame[2] - frame[0], frame[3] - frame[1]) * 1.4), still, quality,
      }, sheet);
    },
    dispose: () => scene.dispose(),
  };
}

export const redline = define({
  id: 'redline',
  params,
  score,
  mount,
  poster: 0.66, // marked up, the pencil about to tap
  ratio: 0.625,
  say: (o) => redlineCrop(o.after, REDLINE_MAX).replace(/\s+/g, ' ').trim(),
});
