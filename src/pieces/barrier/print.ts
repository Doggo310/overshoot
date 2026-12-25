import { fontAt, graphemes, isCjk, measurer, rasterize, trace } from '../../core';

/** How the word gets from one line to the next while the sheet moves. */
export type BarrierAct = 'roll' | 'turn' | 'pass';

export interface BarrierSpec {
  text: string;
  font: string;
  act: BarrierAct;
  /** How many pictures are cut up into the print. */
  phases: number;

  /** How much the far edge of a turning side shrinks. */
  depth: number;
  /** Space between letters, as a share of the short side. */
  gap: number;
  /** Where the word ends, as a share of the width. Past it the print goes on with the next copy. */
  stand: number;
}

interface BarrierInk { left: number; right: number; up: number; down: number }
/** One drum: the same place on the stage, one piece of text for every line. */
export interface BarrierDrum { x: number; y: number; w: number; h: number; says: string[]; inks: BarrierInk[]; way: number }

const BARRIER_EM = 200;

/** Break one line into `rows` rows without cutting words, as evenly as it goes. Null when that cannot be done. */
function barrierRows(line: string, rows: number): string[] | null {
  const units: string[] = [];
  for (const word of line.split(/\s+/).filter(Boolean)) {
    let first = true;
    for (const ch of graphemes(word)) {
      const tail = units.length ? units[units.length - 1].slice(-1) : '';
      if (first || ((isCjk(ch) || isCjk(tail)) && !/\p{P}/u.test(ch))) units.push((first && units.length ? ' ' : '') + ch);
      else units[units.length - 1] += ch;
      first = false;
    }
  }
  const count = (s: string) => graphemes(s.trim()).length;
  if (units.length < rows) {
    // A single long word may be cut into equal parts.
    const g = graphemes(line.replace(/\s+/g, ''));
    if (units.length !== 1 || g.length % rows) return null;
    const n = g.length / rows;
    return Array.from({ length: rows }, (_, i) => g.slice(i * n, i * n + n).join(''));
  }
  const out: string[] = [];
  let left = units.reduce((a, u) => a + count(u), 0), i = 0;
  for (let r = 0; r < rows; r++) {
    const want = left / (rows - r);
    let row = '';
    while (i < units.length - (rows - r - 1) && (!row || r === rows - 1 || count(row) + count(units[i]) / 2 <= want)) row += units[i++];
    left -= count(row);
    out.push(row.trim());
  }
  return out;
}

/** The box a piece of text fills. Marks and small letters keep their place on the line instead of being blown up. */
function barrierInk(s: string, font: string): BarrierInk {
  const pen = measurer(font, BARRIER_EM);
  const cap = pen.measureText('H').actualBoundingBoxAscent;
  const m = pen.measureText(s);
  let up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
  if (up + down < cap * 0.86 || down > cap * 0.12) { up = Math.max(up, cap); down = Math.max(down, 0); }
  const left = -m.actualBoundingBoxLeft, right = m.actualBoundingBoxRight;
  return { left, right: Math.max(right, left + 1), up, down };
}

/** Where the drums stand and what is on their sides. */
export function barrierDrums(spec: BarrierSpec, full: number, H: number): BarrierDrum[] {
  const faces = spec.text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, Math.max(1, Math.floor(spec.phases / 2)));
  if (!faces.length) return [];
  const W = full * Math.min(1, spec.stand);
  const gap = Math.round(spec.gap * Math.min(full, H));
  const dense = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]|\p{Extended_Pictographic}/u.test(faces.join(''));
  // How far a letter may be pulled out of its own proportion, wide and tall.
  const wide = dense ? 1.3 : 2, tall = dense ? 0.72 : 0.4;
  type Row = { says: string[][]; inks: BarrierInk[][]; widths: number[]; width: number; height: number };
  let best: { rows: Row[]; off: number; w: number; h: number } | null = null;
  for (let n = 1; n <= 8; n++) {
    const cut = faces.map((f) => barrierRows(f, n));
    if (cut.some((c) => !c)) { if (n > 1) continue; else return []; }
    const rows: Row[] = [];
    for (let r = 0; r < n; r++) {
      const said = cut.map((c) => c![r]);
      const letters = said.map((s) => graphemes(s));
      const alike = letters.every((l) => l.length === letters[0].length) && !said.some((s) => /\s/.test(s));
      // Lines of the same length turn letter by letter, others as one long drum.
      const says = alike ? letters[0].map((_, i) => letters.map((l) => l[i])) : [said];
      const inks = says.map((c) => c.map((s) => barrierInk(s, spec.font)));
      const widths = inks.map((c) => c.reduce((a, k) => a + k.right - k.left, 0) / c.length);
      rows.push({ says, inks, widths, width: widths.reduce((a, b) => a + b, 0), height: Math.max(...inks.flat().map((k) => k.up + k.down)) });
    }
    let w = W, h = H;
    const room = (r: Row) => w - gap * (r.widths.length + 1);
    const pull = () => rows.map((r) => (room(r) / r.width) / (((h - gap * (n + 1)) / n) / r.height));
    const most = Math.max(...pull()), least = Math.min(...pull());
    const off = Math.max(Math.abs(Math.log(most)), Math.abs(Math.log(least))) + (n > 1 && faces.every((f) => !/\s/.test(f)) && !dense ? 0.25 : 0);
    if (most > wide) w = Math.max(W * 0.12, (w * wide) / most);
    if (least < tall) h = Math.max(H * 0.12, (h * least) / tall);
    if (!best || off < best.off) best = { rows, off, w, h };
  }
  const { rows, w, h } = best!;
  const drums: BarrierDrum[] = [];
  // A word that does not fill the width stands against the grip.
  const x0 = W - w, y0 = (H - h) / 2, rh = (h - gap * (rows.length + 1)) / rows.length;
  rows.forEach((r, j) => {
    const k = (w - gap * (r.widths.length + 1)) / r.width;
    let x = x0 + gap;
    r.widths.forEach((width, i) => {
      drums.push({ x, y: y0 + gap + j * (rh + gap), w: width * k, h: rh, says: r.says[i], inks: r.inks[i], way: (i + j) % 2 ? -1 : 1 });
      x += width * k + gap;
    });
  });
  // The print is a frieze: where the word is over, it begins again.
  const once = drums.length;
  for (let i = 0; i < once; i++) if (drums[i].x + w < full) drums.push({ ...drums[i], x: drums[i].x + w, way: -drums[i].way });
  return drums;
}

/** Draw a text so that its ink fills a box exactly. */
function barrierSet(ctx: CanvasRenderingContext2D, s: string, k: BarrierInk, x: number, y: number, w: number, h: number) {
  if (w < 0.3 || h < 0.3) return;
  const sx = w / (k.right - k.left), sy = h / (k.up + k.down);
  ctx.save();
  ctx.transform(sx, 0, 0, sy, x - k.left * sx, y + k.up * sy);
  ctx.fillText(s, 0, 0);
  ctx.restore();
}

const barrierShapes = new Map<string, { points: number[]; w: number; h: number }[]>();
/** Outlines of a text in the unit square of its ink box. */
function barrierShape(s: string, font: string, k: BarrierInk) {
  const key = `${font}|${s}`;
  let hit = barrierShapes.get(key);
  if (!hit) {
    const px = Math.min(420, (1800 / Math.max(k.right - k.left, 1)) * BARRIER_EM), u = px / BARRIER_EM;
    const r = rasterize(s, font, px, 3);
    const w = (k.right - k.left) * u, h = (k.up + k.down) * u, x0 = r.ox + k.left * u, y0 = r.oy - k.up * u;
    hit = trace(r, 0.12).map((o) => ({ points: o.points.map((v, i) => (i % 2 ? (v - y0) / h : (v - x0) / w)), w, h }));
    if (barrierShapes.size > 200) barrierShapes.clear();
    barrierShapes.set(key, hit);
  }
  return hit;
}

/** A side of the drum that is turned away: its far edge is smaller than its near one. Scales are those of the top and bottom edge, or left and right. */
function barrierSide(ctx: CanvasRenderingContext2D, s: string, font: string, k: BarrierInk, x: number, y: number, w: number, h: number, first: number, last: number, lying: boolean) {
  if (w < 0.3 || h < 0.3) return;
  ctx.beginPath();
  for (const { points } of barrierShape(s, font, k)) {
    for (let i = 0; i < points.length; i += 2) {
      let u = points[i], v = points[i + 1];
      if (lying) v = 0.5 + (v - 0.5) * (first + (last - first) * u); else u = 0.5 + (u - 0.5) * (first + (last - first) * v);
      if (i) ctx.lineTo(x + u * w, y + v * h); else ctx.moveTo(x + u * w, y + v * h);
    }
    ctx.closePath();
  }
  ctx.fill();
}

/** Picture number `phase` of the movement. One full round shows every line once. */
function barrierPhase(ctx: CanvasRenderingContext2D, drums: BarrierDrum[], spec: BarrierSpec, phase: number, gap: number) {
  const open = barrierOpen(spec.text, spec.phases);
  for (const d of drums) {
    const n = d.says.length, per = spec.phases / n;
    const pos = phase / per, side = Math.floor(pos + 1e-6);
    // The line stands for as many pictures as a slit shows, then turns through the rest.
    const f = Math.max(0, ((pos - side) * per - open + 1) / (per - open + 1));
    const i = side % n, j = (i + 1) % n;
    if (f < 1e-6) { barrierSet(ctx, d.says[i], d.inks[i], d.x, d.y, d.w, d.h); continue; }
    if (spec.act === 'pass') {
      ctx.save();
      ctx.beginPath(); ctx.rect(d.x - gap, d.y, d.w + 2 * gap, d.h); ctx.clip();
      barrierSet(ctx, d.says[i], d.inks[i], d.x, d.y - d.way * f * (d.h + gap), d.w, d.h);
      barrierSet(ctx, d.says[j], d.inks[j], d.x, d.y + d.way * (1 - f) * (d.h + gap), d.w, d.h);
      ctx.restore();
      continue;
    }
    // A square drum: two sides at a time, together always as large as one, meeting in the edge that is nearest.
    const a = Math.cos((f * Math.PI) / 2), b = Math.sin((f * Math.PI) / 2), share = a / (a + b);
    const farA = 1 / (1 + spec.depth * b), farB = 1 / (1 + spec.depth * a), ahead = d.way > 0;
    const lying = spec.act === 'turn', g = lying ? Math.min(gap, d.w * 0.12) : gap, all = lying ? d.w : d.h;
    const one = share * (all + g) - g, two = all - one - g;
    const put = (q: number, from: number, long: number, far: number, farFirst: boolean) => {
      const box = lying ? ([d.x + from, d.y, long, d.h] as const) : ([d.x, d.y + from, d.w, long] as const);
      barrierSide(ctx, d.says[q], spec.font, d.inks[q], ...box, farFirst ? far : 1, farFirst ? 1 : far, lying);
    };
    put(i, ahead ? 0 : two + g, one, farA, ahead);
    put(j, ahead ? one + g : 0, two, farB, !ahead);
  }
}

/** Bars per long side that these letters need to be read: a few for each, more for a Chinese character. */
export const barrierNeed = (drums: BarrierDrum[], long: number) => Math.max(0, ...drums.map((d) => {
  const count = Math.max(...d.says.map((s) => graphemes(s).reduce((a, ch) => a + (isCjk(ch) ? 14 : 5), 0)));
  return (count * long) / d.w;
}));

/** The print: strip after strip, `strip` whole pixels wide, each cut out of the next picture. */
export function barrierPrint(canvas: HTMLCanvasElement, W: number, H: number, spec: BarrierSpec, drums: BarrierDrum[], strip: number) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = fontAt(spec.font, BARRIER_EM);
  const pitch = strip * spec.phases, gap = Math.max(2, Math.round(spec.gap * Math.min(W, H)));
  for (let k = 0; k < spec.phases; k++) {
    ctx.save();
    ctx.beginPath();
    for (let x = k * strip; x < W; x += pitch) ctx.rect(x, 0, strip, H);
    ctx.clip();
    barrierPhase(ctx, drums, spec, k, gap);
    ctx.restore();
  }
}
/** How many lines the print can hold, and so how many times per round the word stands whole. */
export const barrierFaces = (text: string, phases: number) =>
  Math.max(1, Math.min(Math.floor(phases / 2), text.split('\n').filter((l) => l.trim()).length));

/** Strips under one slit: with pictures to spare, a line stands for two of them and lets twice the light through. */
export const barrierOpen = (text: string, phases: number) =>
  Math.max(1, Math.min(2, Math.floor(phases / (2 * barrierFaces(text, phases)))));
