import { fontAt, graphemes, isCjk, measurer } from '../../core';

/** Which way the sheets come in. */
export type BarrierWay = 'right' | 'left' | 'down' | 'up';
/** Light words, dark words, or taking turns so that the ground flips together with the word. */
export type BarrierTone = 'turn' | 'back' | 'light' | 'dark';

export interface BarrierSpec {
  text: string;
  font: string;
  way: BarrierWay;
  tone: BarrierTone;
  /** Space between letters, as a share of the short side. */
  gap: number;
  /** Where the word ends, as a share of the way. Past it the print goes on with the next copy. */
  stand: number;
}

interface BarrierInk { left: number; right: number; up: number; down: number }
/** The same place on the stage, one piece of text for every line. */
export interface BarrierCell { x: number; y: number; w: number; h: number; says: string[]; inks: BarrierInk[] }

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

const barrierLines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4);

/** The pictures cut up into the paper, in the order in which the slits find them. A single line takes turns with its own negative, or with nothing. */
export function barrierPictures(text: string, tone: BarrierTone): { line: number; dark: boolean }[] {
  const n = barrierLines(text).length;
  const last = tone === 'back' || tone === 'dark', turns = tone === 'turn' || tone === 'back';
  if (n < 2) return [{ line: turns ? 0 : -1, dark: turns ? !last : last }, { line: 0, dark: last }];
  return Array.from({ length: n }, (_, i) => ({ line: i, dark: turns && (n - 1 - i) % 2 ? !last : last }));
}

/** Where the letters stand. */
export function barrierCells(spec: BarrierSpec, full: number, tall: number): BarrierCell[] {
  const lines = barrierLines(spec.text);
  if (!lines.length) return [];
  const lying = spec.way === 'right' || spec.way === 'left', part = Math.min(1, spec.stand);
  const W = lying ? Math.round(full * part) : full, H = lying ? tall : Math.round(tall * part);
  const gap = Math.max(2, Math.round(spec.gap * Math.min(full, tall)));
  const dense = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]|\p{Extended_Pictographic}/u.test(lines.join(''));
  // How far a letter may be pulled out of its own proportion, wide and tall.
  const most = dense ? 1.3 : 2, least = dense ? 0.72 : 0.4;
  type Row = { says: string[][]; inks: BarrierInk[][]; widths: number[]; width: number; height: number };
  let best: { rows: Row[]; off: number; w: number; h: number } | null = null;
  for (let n = 1; n <= 8; n++) {
    const cut = lines.map((f) => barrierRows(f, n));
    if (cut.some((c) => !c)) continue;
    const rows: Row[] = [];
    for (let r = 0; r < n; r++) {
      const said = cut.map((c) => c![r]);
      const letters = said.map((s) => graphemes(s));
      const alike = letters.every((l) => l.length === letters[0].length) && !said.some((s) => /\s/.test(s));
      // Lines of the same length share their columns letter by letter, others only the row.
      const says = alike ? letters[0].map((_, i) => letters.map((l) => l[i])) : [said];
      const inks = says.map((c) => c.map((s) => barrierInk(s, spec.font)));
      const widths = inks.map((c) => c.reduce((a, k) => a + k.right - k.left, 0) / c.length);
      rows.push({ says, inks, widths, width: widths.reduce((a, b) => a + b, 0), height: Math.max(...inks.flat().map((k) => k.up + k.down)) });
    }
    let w = W, h = H;
    const pull = rows.map((r) => ((w - gap * (r.widths.length + 1)) / r.width) / (((h - gap * (n + 1)) / n) / r.height));
    const wide = Math.max(...pull), slim = Math.min(...pull);
    const off = Math.max(Math.abs(Math.log(wide)), Math.abs(Math.log(slim))) + (n > 1 && lines.every((f) => !/\s/.test(f)) && !dense ? 0.25 : 0);
    if (wide > most) w = Math.max(W * 0.12, (w * most) / wide);
    if (slim < least) h = Math.max(H * 0.12, (h * slim) / least);
    if (!best || off < best.off) best = { rows, off, w, h };
  }
  const { rows, w, h } = best!;
  const cells: BarrierCell[] = [];
  // A word that does not fill its field stands against the grip.
  const x0 = spec.way === 'left' ? full - W : spec.way === 'right' ? W - w : (W - w) / 2;
  const y0 = spec.way === 'up' ? tall - H : spec.way === 'down' ? H - h : (H - h) / 2;
  const rh = (h - gap * (rows.length + 1)) / rows.length;
  rows.forEach((r, j) => {
    const k = (w - gap * (r.widths.length + 1)) / r.width;
    let x = x0 + gap;
    r.widths.forEach((width, i) => {
      cells.push({ x, y: y0 + gap + j * (rh + gap), w: width * k, h: rh, says: r.says[i], inks: r.inks[i] });
      x += width * k + gap;
    });
  });
  return cells;
}

/** Bars per long side that these letters need to be read: a few for each, more for a Chinese character. */
export const barrierNeed = (cells: BarrierCell[], lying: boolean, long: number) => Math.max(0, ...cells.map((d) => {
  const each = (s: string) => graphemes(s).reduce((a, ch) => a + (isCjk(ch) ? 10 : 4.5), 0);
  return lying ? (Math.max(...d.says.map(each)) * long) / d.w : ((d.says.some((s) => graphemes(s).some(isCjk)) ? 12 : 7) * long) / d.h;
}));

/** One picture: a line of the text over its ground, and past the end of the field the same again. Light is white. */
function barrierPicture(ctx: CanvasRenderingContext2D, W: number, H: number, cells: BarrierCell[], spec: BarrierSpec, line: number, dark: boolean) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  const lying = spec.way === 'right' || spec.way === 'left', on = Math.round((lying ? W : H) * Math.min(1, spec.stand));
  const back = spec.way === 'left' || spec.way === 'up' ? -1 : 1;
  if (line >= 0) for (const d of cells) for (let r = 0; r < 2; r++) {
    const k = d.inks[line], sx = d.w / (k.right - k.left), sy = d.h / (k.up + k.down), by = r * on * back;
    ctx.save();
    ctx.transform(sx, 0, 0, sy, d.x - k.left * sx + (lying ? by : 0), d.y + k.up * sy + (lying ? 0 : by));
    ctx.fillText(d.says[line], 0, 0);
    ctx.restore();
  }
  if (!dark) return;
  // A true negative, so that a picture with tones of its own, like an emoji, turns over as well.
  ctx.save();
  ctx.globalCompositeOperation = 'difference';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** The paper: strip after strip, `strip` whole pixels wide, each cut out of the next picture. And the last picture in one piece, for the second sheet. */
export function barrierPrint(paper: HTMLCanvasElement, whole: HTMLCanvasElement, W: number, H: number, spec: BarrierSpec, cells: BarrierCell[], strip: number, guard: number) {
  const pictures = barrierPictures(spec.text, spec.tone), n = pictures.length;
  const lying = spec.way === 'right' || spec.way === 'left', long = lying ? W : H, turned = spec.way === 'left' || spec.way === 'up';
  for (const canvas of [paper, whole]) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = fontAt(spec.font, BARRIER_EM);
    /** Strip number k of every round, less the lines on both sides. */
    const cut = (k: number) => {
      ctx.beginPath();
      for (let a = k * strip; a < long; a += strip * n) {
        const from = (turned ? long - a - strip : a) + guard, wide = strip - 2 * guard;
        if (lying) ctx.rect(from, 0, wide, H); else ctx.rect(0, from, W, wide);
      }
      ctx.clip();
    };
    const { line, dark } = pictures[n - 1], any = cells.length > 0;
    // Between two pictures runs a line no slit ever stops at. The last word stands there in negative, so that the bare paper does not give it away.
    barrierPicture(ctx, W, H, cells, spec, any ? line : -1, canvas === paper ? !dark : dark);
    if (canvas === paper) pictures.forEach((q, k) => {
      ctx.save();
      cut(k);
      barrierPicture(ctx, W, H, cells, spec, any ? q.line : -1, q.dark);
      ctx.restore();
    });
  }
}
