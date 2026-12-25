import { clamp, fontAt, graphemes, layoutText, measurer, mix } from '../../core';

/*
 * The building, in metres. x runs along the wall, y up, z away from the wall into the room. The wall is hung for the
 * stage: at every stop the camera stands square to it, and what it sees there is a page laid out in pixels.
 */
export const WALK_EYE = 1.5;
export const WALK_ROOF = 4.2;
export const WALK_FRAME = 0.018;
export const WALK_DEEP = 0.03;
export const WALK_SKY = [1.3, 3.1] as const;
/** Height of the horizon on the page. */
const HORIZON = 0.42;

export interface WalkItem { title: string; fact: string; text: string }
export const walkItems = (s: string): WalkItem[] => s.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).map((l) => {
  const [title = '', fact = '', ...rest] = l.split('|').map((p) => p.trim());
  return { title, fact, text: rest.join(' | ') };
});
/** Where one stops: at every work that has something to read, or at all of them when none has. */
export const walkStops = (items: WalkItem[]) => {
  const said = items.flatMap((it, i) => (it.text ? [i] : []));
  return said.length ? said : items.map((_, i) => i);
};

export interface WalkPose { x: number; y: number; z: number; yaw: number }
export interface WalkBox { x: number; y: number; w: number; h: number }
export interface WalkWork {
  /** The print and its label, in pixels of the page one sees at the stop. */
  print: WalkBox; note: WalkBox;
  /** Left edge of that page on the wall, metres. */
  left: number;
}
/** `pad` is the empty border around the ink, as a share of it: what is seen in the floor blurs outwards. */
export interface WalkInk { canvas: HTMLCanvasElement; width: number; height: number; padX: number; padY: number }
export interface WalkPlan {
  lens: { cx: number; hor: number; f: number };
  /** Metres per pixel at a stop. */
  scale: number;
  stations: WalkPose[];
  works: WalkWork[];
  cuts: number[];
  left: number; corner: number; depth: number;
  door: [number, number, number, number];
  next: [number, number, number];
  /** x from, to; z from, to, for each of the two. */
  pier: number[];
  title: WalkBox;
  word: WalkBox;
  stacked: boolean;
}

/** Lines of the title: as few as fit the length of wall it may take. */
export function walkLines(source: string, font: string, height: number, widest: number, most: number) {
  const make = (lines: string[]) => {
    const ctx = measurer(font, 100);
    const m = lines.map((l) => ctx.measureText(l || ' '));
    const up = Math.max(...m.map((q) => q.actualBoundingBoxAscent), 1), down = Math.max(...m.map((q) => q.actualBoundingBoxDescent), 0);
    const width = Math.max(1, ...m.map((q) => q.actualBoundingBoxRight + q.actualBoundingBoxLeft));
    // Capitals are set tight; a line that hangs below its baseline needs its room.
    const lead = up + down + 13;
    return { lines, width: width / 100, height: (up + down + lead * (lines.length - 1)) / 100, up: up / 100, lead: lead / 100 };
  };
  const said = source.trim();
  if (!said) return null;
  let best = make(said.split('\n')), k = 0;
  const size = (b: ReturnType<typeof make>) => Math.min(height / b.height, widest / b.width);
  k = size(best);
  if (!said.includes('\n')) for (let n = 2; n <= most; n++) {
    // The narrowest measure that still gives n lines.
    let lo = 10, hi = layoutText(said, { font, size: 100 }).width + 1;
    const cut = (w: number) => layoutText(said, { font, size: 100, width: w });
    if (graphemes(said).length < n) break;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (cut(mid).lines.length <= n) hi = mid; else lo = mid; }
    const b = cut(hi);
    if (b.lines.length !== n) continue;
    const parts = walkRows(said, b.glyphs.map((g) => g.line), b.glyphs.map((g) => g.ch));
    const tried = make(parts);
    if (size(tried) * Math.sqrt(tried.width * tried.height) > k * Math.sqrt(best.width * best.height) * 1.02) { best = tried; k = size(tried); }
  }
  return { ...best, em: k };
}
/** The text of every line, with its spaces. */
export function walkRows(source: string, line: number[], ch: string[]): string[] {
  const rows: string[] = [];
  let k = 0;
  for (const g of graphemes(source.replace(/\n/g, ' '))) {
    if (g === ch[k]) { rows[line[k]] = (rows[line[k]] ?? '') + g; k++; }
    else if (k && rows[line[k - 1]] !== undefined && line[k] === line[k - 1]) rows[line[k - 1]] += ' ';
  }
  return rows.map((r) => r ?? '');
}

/** Paint lines as coverage, white on black, cropped to the ink. */
export function walkPaint(lines: string[], font: string, wide: number, height: number): WalkInk {
  const ctx = measurer(font, 100);
  const m = lines.map((l) => ctx.measureText(l));
  const left = Math.max(...m.map((q) => q.actualBoundingBoxLeft)), right = Math.max(...m.map((q) => q.actualBoundingBoxRight));
  const up = Math.max(...m.map((q) => q.actualBoundingBoxAscent)), down = Math.max(0, ...m.map((q) => q.actualBoundingBoxDescent));
  const lead = up + down + 13, w = Math.max(1, left + right), h = Math.max(1, up + down + lead * (lines.length - 1));
  const k = Math.min(wide / w, height / h), pad = 48;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k) + pad * 2;
  canvas.height = Math.round(h * k) + pad * 2;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#fff';
  c.font = fontAt(font, 100 * k);
  lines.forEach((l, i) => c.fillText(l, pad + left * k, pad + (up + lead * i) * k));
  return { canvas, width: w / 100, height: h / 100, padX: pad / (w * k), padY: pad / (h * k) };
}

const RATIOS: Record<string, number[]> = { mixed: [1.5, 0.8, 1.5, 1, 1.5, 0.8], wide: [1.5], tall: [0.8], square: [1] };

export function walkPlan(W: number, H: number, o: { fov: number; hang: string; items: WalkItem[]; stops: number[]; title: { width: number; height: number } | null; word: { width: number; height: number } | null }): WalkPlan {
  const aspect = W / H, stacked = aspect < 1.3;
  const tall = Math.min(clamp(1.75 / aspect, 3.1, 3.8), 6.6 / aspect), wide = tall * aspect;
  const half = Math.tan((o.fov * Math.PI) / 360), dist = Math.max(wide, tall) / 2 / half;
  const scale = tall / H, f = dist / scale, cx = W / 2, hor = HORIZON * H;
  const at = (px: number) => Math.atan((px - cx) / f); // angle away from the middle of the page

  /* The title: seen along the wall, its first letter filling the height of the page, the coloured wall in the last strip. */
  const m = Math.round(Math.min(W, H) * 0.06);
  const low = Math.min(H * 0.92, hor + (hor - m) * 1.45), dip = 1.36;
  const top = WALK_EYE + (dip * (hor - m)) / (low - hor), near = (f * dip) / (low - hor);
  const yaw0 = Math.PI / 2 - Math.atan((0.9 * cx) / f), first = yaw0 + at(m);
  const z0 = (near * Math.cos(first)) / Math.cos(at(m)), x0 = -z0 * Math.tan(first);
  const box = o.title ?? { width: 0, height: 0 };
  const title = { x: 0, y: top, w: box.width, h: box.height };

  /* The works, page by page. */
  const ratios = RATIOS[o.hang] ?? RATIOS.mixed;
  const works: WalkWork[] = [];
  const side = Math.max(m, W * 0.05), sill = hor + WALK_EYE / scale; // where the wall meets the floor
  let from = title.w + 0.5; // where the next page may begin
  o.items.forEach((it, i) => {
    const r = ratios[i % ratios.length], reads = o.stops.includes(i);
    let print: WalkBox, note: WalkBox;
    if (stacked) {
      const foot = sill - H * 0.03, room = W > 460 ? Math.max(118, H * 0.235) : Math.max(150, H * 0.22);
      const h = Math.min((W - 2 * side) / r, foot - room - m * 1.1 - H * 0.02), w = h * r;
      print = { x: side, y: m * 1.1, w, h };
      note = { x: side, y: print.y + h + H * 0.03, w: W - 2 * side, h: foot - (print.y + h + H * 0.03) };
    } else {
      let h = H * 0.64, w = h * r;
      if (w > W * 0.56) { w = W * 0.56; h = w / r; }
      const gap = Math.max(16, W * 0.026), text = W * 0.235, all = w + gap + text;
      print = { x: Math.max(side, (W - all) / 2), y: hor - h * 0.5, w, h };
      note = { x: print.x + w + gap, y: print.y, w: text, h };
    }
    for (const b of [print, note]) { b.x = Math.round(b.x); b.y = Math.round(b.y); b.w = Math.round(b.w); b.h = Math.round(b.h); }
    let left: number;
    if (reads) {
      const before = works[i - 1];
      // The next print looks in at the edge of the page, but no label is ever cut.
      const peek = before && o.stops.includes(i - 1) ? before.left + (W * 0.965 - print.x) * scale : from;
      left = Math.max(from, peek);
      from = left + Math.max(note.x + note.w, print.x + print.w) * scale + 0.12;
    } else {
      // Passed without a stop: it only needs its own width.
      left = from - print.x * scale + 0.55;
      from = left + (Math.max(note.x + note.w, print.x + print.w) + side) * scale + 0.1;
    }
    works.push({ print, note, left });
  });
  const cuts = works.map((w, i) => (works[i + 1] ? works[i + 1].left + works[i + 1].print.x * scale - 0.3 : from + 0.3));

  /* The corner, and the one place to stand. */
  const yaw = (50 * Math.PI) / 180, reach = 4.75;
  const edge = yaw + at(0); // the leftmost thing seen from there
  const standZ = reach * Math.cos(yaw), clearX = standZ * Math.tan(edge);
  const last = works[works.length - 1], end = last ? last.left + wide : from;
  const standX = Math.max(from - clearX, end - clearX) + 0.05, corner = standX + reach * Math.sin(yaw);
  const foot = hor + (f * WALK_EYE) / reach;
  let word: WalkBox = { x: 0, y: 0, w: 0, h: 0 };
  if (o.word) {
    const roomW = W * 0.81, y0 = H * 0.055, y1 = foot - H * 0.035;
    const k = Math.min(roomW / o.word.width, (y1 - y0) / o.word.height), w = o.word.width * k, h = o.word.height * k;
    const y = y0 + (y1 - y0 - h) * 0.6;
    word = { x: -w / 2 / f, y: (hor - y) / f, w: w / f, h: h / f };
  }
  // Two piers stand in the way of the word, one close to the long wall, one in front of the coloured one.
  const pier: number[] = [];
  for (const [side_, far, wide_] of [[-0.42, 2.35, 0.15], [0.44, 2.9, 0.2]]) {
    const lean = yaw + Math.atan((side_ * cx) / f), girth = clamp((wide_ * W * far) / f, 0.26, 0.6);
    const px = standX + Math.sin(lean) * far, pz = standZ - Math.cos(lean) * far;
    pier.push(px - girth / 2, px + girth / 2, pz - girth / 2, pz + girth / 2);
  }

  /* Out through the doorway, which is the way in. */
  const thick = 0.24, left = x0 - 1.15, outZ = standZ + 2.3, outX = corner + thick + 1.15;
  const across = mix(standZ, outZ, (corner + thick / 2 - standX) / (outX - standX));
  const next: WalkPlan['next'] = [corner + thick - left, 0, outZ - z0];
  const stations: WalkPose[] = [
    { x: x0, y: WALK_EYE, z: z0, yaw: yaw0 },
    ...o.stops.map((i) => ({ x: works[i].left + cx * scale, y: WALK_EYE, z: dist, yaw: 0 })),
    { x: standX, y: WALK_EYE, z: standZ, yaw },
    { x: x0 + next[0], y: WALK_EYE, z: outZ, yaw: yaw0 },
  ];
  return {
    lens: { cx, hor, f }, scale, stations, works, cuts, left, corner, depth: Math.max(dist, standZ, z0) + 4.6,
    door: [across - 0.85, across + 0.85, 2.75, thick], next, pier, title, word, stacked,
  };
}
