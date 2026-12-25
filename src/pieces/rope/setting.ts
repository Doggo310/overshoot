import { clamp, graphemes } from '../../core';
import { ropeGlyph } from './trail';
import { ropeFormsOf, ropePegs, ropeSpell, type RopeForm, type RopePoint, type RopeTurn } from './script';

export interface RopeSet {
  /** Stage in units; one unit is as tall as a letter is wide and a bit. */
  hx: number; hy: number;
  r: number; rp: number;
  lines: RopeTurn[][];
  /** Pegs that carry nothing. */
  dots: RopePoint[];
  letters: number;
}

/** Ways of breaking a text into lines. A single long word may be cut when nothing else fits. */
function ropeBreaks(said: string): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const words = given[0].split(/\s+/), solid = words.length === 1, parts = solid ? graphemes(given[0]) : words, glue = solid ? '' : ' ';
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(6, solid ? Math.ceil(parts.length / 2) : parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let k = 0; k < rows; k++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - k - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - k)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

/**
 * Find the largest lettering for this stage. Letters keep their width and their rope; only their height gives, so a
 * tall stage gets tall letters.
 */
export function ropeSetting(width: number, height: number, o: { text: string; font: string; thick: number; tall: number }): RopeSet {
  const lines = ropeBreaks(o.text), fine = lines[0].some((l) => graphemes(l).some((c) => c.trim() && !ropeFormsOf(c)));
  const r = 0.085 * o.thick * (fine ? 0.55 : 1), print = lines[0].some((l) => graphemes(l).some((c) => c.trim() && !ropeFormsOf(c)?.[0].joined)),
    /* capitals stand on doubled strokes: thin pegs keep the two strands together */
    rp = r * (print && !fine ? 0.36 : 0.6), R = r + rp, gap = 0.3 + R, space = 0.62;
  let best = { k: 0, score: 0, rows: [''], H: 1, full: 1 };
  const forms = new Map<string, RopeForm[]>();
  const formsFor = (ch: string) => {
    let f = forms.get(ch);
    if (!f) forms.set(ch, (f = ropeFormsOf(ch) ?? ropeGlyph(ch, o.font)));
    return f;
  };
  const measure = (row: string) => {
    let w = 0;
    const list = graphemes(row);
    list.forEach((ch, i) => { w += ch.trim() ? formsFor(ch)[0].wide + (i < list.length - 1 ? after(list, i) : 0) : space; });
    return Math.max(0.3, w);
  };
  /* script runs on by itself; anything else keeps a gap */
  const after = (list: string[], i: number) => (formsFor(list[i])[0].joined && !(list[i + 1]?.trim() && !formsFor(list[i + 1])[0].joined) ? 0 : gap);
  /* how far a row reaches above and below the line, in letter heights */
  const reach = (row: string) => {
    let up = 0.3, down = 0;
    for (const ch of graphemes(row)) if (ch.trim()) { const f = formsFor(ch)[0]; for (const p of f.at) { up = Math.max(up, p.y); down = Math.max(down, -p.y); } for (const p of f.dots ?? []) up = Math.max(up, p.y); }
    return { up, down };
  };
  const room = [width * 0.77, height * (width < height ? 0.62 : 0.68)];
  for (const rows of lines) {
    if (!rows.length) continue;
    const wide = Math.max(...rows.map(measure)), n = rows.length, square = rows.some((l) => graphemes(l).some((c) => c.trim() && formsFor(c)[0].square)), script = !rows.some((l) => graphemes(l).some((c) => c.trim() && !formsFor(c)[0].joined)), low = square ? 2.2 : script ? 1.5 : 1.25, high = !script ? 2.7 : height > width ? 3.2 : 2.3, apart = 0.62, full = rows.reduce((a, l) => { const q = reach(l); return a + q.up + q.down; }, 0);
    /* as large as the width allows, unless the lines would then not fit in height */
    let k = Math.min(room[0] / wide, room[1] / (full * low + (n - 1) * apart));
    const H = clamp((room[1] / k - (n - 1) * apart) / full, low, high);
    k = Math.min(k, 0.36 * Math.min(width, height));
    /* a word cut in two has to be a good deal larger to be worth it */
    const score = k * (0.6 + 0.4 * Math.min(1, H / 1.7)) * (n > 1 && !/\s/.test(o.text.trim()) ? (rows.some((l) => l.length < 2) ? 0.4 : 0.62) : 1);
    if (score > best.score) best = { k, score, rows, H, full };
  }
  const H = clamp(best.H * o.tall, 0.8, 3.2), n = best.rows.length, k = Math.min(best.k || Math.min(width, height) * 0.3, (room[1] * 1.12) / (best.full * H + (n - 1) * 0.62));
  const hx = width / 2 / k, hy = height / 2 / k, out: RopeTurn[][] = [], dots: RopePoint[] = [];
  let letters = 0, floor = (best.full * H + (n - 1) * 0.62) / 2;
  best.rows.forEach((row) => {
    const list = graphemes(row), told = list.filter((c) => c.trim()), { up, down } = reach(row), foot = floor - up * H;
    floor = foot - down * H - 0.62;
    if (!told.length) { out.push([{ x: -hx * 4, y: foot + H * 0.5, way: 0, r: 0 }, { x: hx * 4, y: foot + H * 0.5, way: 0, r: 0 }]); return; }
    letters += told.length;
    const way = ropeSpell(told.map(formsFor)), level = (e: string) => foot + (e === 'T' ? H : 0);
    const walk: RopePoint[] = [];
    let x = -measure(row) / 2, i = 0;
    list.forEach((ch, k) => {
      if (!ch.trim()) { x += space; return; }
      const f = way[i++];
      for (const p of f.at) walk.push({ x: x + p.x, y: foot + p.y * H });
      for (const p of f.dots ?? []) dots.push({ x: x + p.x, y: foot + p.y * H });
      x += f.wide + after(list, k);
    });
    const y0 = level(way[0].from), y1 = level(way[way.length - 1].to), first = { x: -hx * 4, y: y0 }, last = { x: hx * 4, y: y1 };
    out.push([{ ...first, way: 0, r: 0 }, ...ropePegs([first, ...walk, last], R), { ...last, way: 0, r: 0 }]);
  });
  /* what the pegs really take up decides about the frame: doubled strokes stand out on one side */
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const l of out) for (const t of l) if (t.way) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
  for (const p of dots) y1 = Math.max(y1, p.y);
  if (x1 < x0) return { hx, hy, r, rp, lines: out, dots, letters };
  const edge = R + r, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, need = Math.max(1, (x1 - x0 + 2 * edge) / (2 * hx * 0.8), (y1 - y0 + 2 * edge) / (2 * hy * 0.76));
  for (const l of out) for (const t of l) { t.x -= cx; t.y -= cy; }
  for (const p of dots) { p.x -= cx; p.y -= cy; }
  return { hx: hx * need, hy: hy * need, r, rp, lines: out, dots, letters };
}
