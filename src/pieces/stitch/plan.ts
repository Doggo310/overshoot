import { clamp, distanceField, fontAt, graphemes, hash, layoutText, measurer, mix, rasterize, stream, trace, type TextBlock } from '../../core';
import { findStrokes, resamplePath, stitchMedian, type StitchStroke } from './strokes';

/**
 * The digitiser: decides where every stitch goes and in which order one thread can sew them all.
 * World units are CSS pixels, origin at the centre of the stage, y up.
 */
export interface StitchPlan {
  count: number;
  /** How many of them make the letters; the rest is the outline. */
  letters: number;
  /** Start and end of each stitch: ax, ay, bx, by. */
  ends: Float32Array;
  /** Bed height under start, middle, end (in threads), and thread width. */
  bed: Float32Array;
  /** Thread slot (0 main, 1.. accents), random, loft (0 flat … 1 domed), glyph index. */
  tag: Float32Array;
  /** Thread width. */
  thread: number;
  /** Everything sewn, in world units. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Slowly varying ground data: r how densely sewn, g when (0..1 of the order), b the same blurred wide,
   *  a the first stitch anywhere near (0..1 of the order; 2 = none ever). */
  field: { data: Float32Array; width: number; height: number };
}
export interface StitchBrief {
  text: string; font: string; width: number; height: number;
  /** Thread width in em. */
  thread: number;
  /** Longest stitch, in thread widths. */
  longest: number;
  /** Gap between letters and running-stitch outline in em; 0 for none. */
  outline: number;
  /** Unevenness of the hand, 0..1. */
  hand: number;
  accentOn: string; accents: number; seed: number;
}

const RASTER = 210; // em of the bitmap a glyph is analysed at
const MOST = 14000; // stitches; thicker thread is used beyond this

/** Stitches in bitmap pixels, five numbers each: ax, ay, bx, by, loft. */
interface Draft { runs: number[][]; w: number; h: number; ox: number; oy: number }

export function planStitches(b: StitchBrief): StitchPlan {
  const portrait = b.height > b.width * 1.15;
  const room = 1 - Math.min(0.12, b.outline) * 0.9;
  const wide = b.width * (portrait ? 0.8 : 0.84) * room, tall = b.height * (portrait ? 0.82 : 0.7) * room;
  const block = setLines(b, wide, tall);
  let pitch = Math.max(b.thread, 1.7 / block.size);
  let sewn = sew(block, b, pitch);
  if (sewn.list.length / 8 > MOST) { pitch *= (sewn.list.length / 8 / MOST) * 1.05; sewn = sew(block, b, pitch); }
  return pack(sewn.list, sewn.letters, b, block, pitch * block.size);
}

/**
 * Choose the line breaks. Every way of wrapping the text is set once at a fixed size and judged by how large it
 * could be sewn, less something for a stranded last line, for uneven lines and for words broken in two.
 */
function setLines(b: StitchBrief, wide: number, tall: number): TextBlock {
  const spec = { font: b.font, leading: 1.14, tracking: 0.02, align: 'center' as const };
  const S = 100;
  const one = layoutText(b.text, { ...spec, size: S });
  const words = wordStarts(b.text);
  let best = { block: one, width: Infinity, size: 1, good: -1 };
  const seen = new Set<string>();
  for (let width = one.width + 1, first = true; first || width > S * 0.9; width *= 0.94, first = false) {
    const block = layoutText(b.text, { ...spec, size: S, width });
    const form = block.lines.map((l) => l.to).join();
    if (seen.has(form)) continue;
    seen.add(form);
    const ink = inkBox(block, b.font);
    if (!ink) return layoutText(b.text, { ...spec, size: b.height * 0.5 });
    const size = Math.min(wide / (ink.x1 - ink.x0), tall / (ink.y1 - ink.y0), (b.height * 0.8) / S);
    const broken = block.lines.slice(0, -1).filter((l) => !words.has(l.to)).length;
    const widest = Math.max(...block.lines.map((l) => l.w));
    const paras = new Set(b.text.split('\n').map((_, i, all) => layoutText(all.slice(0, i + 1).join('\n'), { ...spec, size: S, width }).lines.length - 1));
    // Lines the writer ended on purpose may be as short as they like.
    const ragged = block.lines.reduce((sum, l, i) => sum + (paras.size > 1 && paras.has(i) && i < block.lines.length - 1 ? 0 : 1 - l.w / widest), 0) / block.lines.length;
    // A line that ends where the sentence pauses reads best.
    const pauses = block.lines.slice(0, -1).filter((l) => l.to && /[，。、；：！？,.;:!?]/.test(block.glyphs[l.to - 1].ch)).length;
    const good = size * (1 - Math.min(0.5, ragged * 0.6)) * 0.86 ** broken * (1 + (0.35 * pauses) / Math.max(1, block.lines.length - 1));
    if (good > best.good * 1.001) best = { block, width, size, good };
  }
  return layoutText(b.text, { ...spec, size: S * best.size, width: Number.isFinite(best.width) ? best.width * best.size : undefined });
}

/** Glyph counts (spaces left out) at which a line may end without breaking a word. */
function wordStarts(text: string): Set<number> {
  const out = new Set<number>();
  const Seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
  let n = 0;
  for (const part of Seg ? Array.from(Seg.segment(text), (q) => q.segment) : [text]) { out.add(n); n += graphemes(part).filter((c) => !/^\s$/.test(c)).length; }
  return out;
}

function inkBox(block: TextBlock, font: string) {
  const pen = measurer(font, block.size);
  const o = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    o.x0 = Math.min(o.x0, g.x - m.actualBoundingBoxLeft); o.x1 = Math.max(o.x1, g.x + m.actualBoundingBoxRight);
    o.y0 = Math.min(o.y0, g.y - m.actualBoundingBoxAscent); o.y1 = Math.max(o.y1, g.y + m.actualBoundingBoxDescent);
  }
  return o.x1 - o.x0 > 1 && o.y1 - o.y0 > 1 ? o : null;
}

/** Every stitch of the text in sewing order: ax, ay, bx, by, loft, slot, glyph, column. */
function sew(block: TextBlock, b: StitchBrief, pitch: number): { list: number[]; letters: number } {
  const out: number[] = [];
  const cache = new Map<string, Draft>();
  const drafts = block.glyphs.map((g, i) => {
    if (i === 0) return digitise(g.ch, b, pitch * RASTER, true);
    if (!cache.has(g.ch)) cache.set(g.ch, digitise(g.ch, b, pitch * RASTER, false));
    return cache.get(g.ch)!;
  });
  const k = block.size / RASTER;
  // The ink, not the advance box, sits in the middle of the stage.
  const ink = inkBox(block, b.font);
  const cx = ink ? (ink.x0 + ink.x1) / 2 : 0, cy = ink ? (ink.y0 + ink.y1) / 2 : 0;
  // For dyeing by height: how far the ink of each line reaches above and below its baseline.
  const rise = block.lines.map(() => 0), sink = block.lines.map(() => 0);
  block.glyphs.forEach((g, i) => { rise[g.line] = Math.max(rise[g.line], drafts[i].oy * k); sink[g.line] = Math.max(sink[g.line], (drafts[i].h - drafts[i].oy) * k); });
  const dye = stream(b.seed * 17 + 3);
  let column = 0;
  block.glyphs.forEach((g, i) => {
    const d = drafts[i];
    let slot = b.accentOn === 'glyphs' && b.accents ? i % (b.accents + 1) : 0;
    for (const run of d.runs) {
      column++;
      for (let q = 0; q < run.length; q += 5) {
        if (b.accentOn === 'dip' && b.accents) slot = dipSlot(((run[q + 1] + run[q + 3]) / 2 - d.oy) * k, rise[g.line], sink[g.line], b.accents, dye());
        out.push(g.x + (run[q] - d.ox) * k - cx, cy - g.y - (run[q + 1] - d.oy) * k, g.x + (run[q + 2] - d.ox) * k - cx, cy - g.y - (run[q + 3] - d.oy) * k, run[q + 4], slot, i, column);
      }
    }
  });
  const letters = out.length / 8;
  if (b.outline > 0 && block.glyphs.length) outline(block, b, pitch, cx, cy, out);
  return { list: out, letters };
}

/**
 * One glyph, sewn the way it is written: part by part, each column started where the needle is, columns that
 * others tuck under last. Whatever no column covers is filled first, so no cloth shows at a joint.
 * The opening glyph starts with a long column of bare satin, because the film begins on it in close-up.
 */
function digitise(ch: string, b: StitchBrief, pitch: number, opening: boolean): Draft {
  const r = rasterize(ch, b.font, RASTER, 4);
  const W = r.width;
  const { strokes, sd } = findStrokes(r.data, W, r.height);
  const rand = stream(b.seed * 131 + ch.codePointAt(0)!);
  const order = writingOrder(strokes, sd, W, opening);
  const covered = new Uint8Array(W * r.height);
  const columns = order.map((i, k) => {
    let s = facing(strokes[i]);
    // A column that should have gone under one already sewn stops at its edge instead.
    for (const host of strokes[i].under) if (order.indexOf(host) < k) s = shorten(s, strokes[host], pitch);
    cover(s, covered, W, r.height, pitch * 0.1);
    return s;
  });
  // Slivers beside a column are taken in by its own stitches: longer ones look better than a patch.
  const slack = new Uint8Array(W * r.height);
  for (const patch of bare(covered, sd, W, r.height, pitch)) for (const i of patch) slack[i] = 1;
  for (const s of columns) {
    for (const [side, edge] of [[1, s.left], [-1, s.right]] as const) { const raw = edge.slice(); for (let i = 0; i < edge.length; i++) {
      const own = raw[i], nx = s.nor[i * 2] * side, ny = s.nor[i * 2 + 1] * side;
      let far = 0;
      for (let q = own; q < own * 2.6 + pitch * 4 && q < own + far + 4; q += 0.5) if (slack[Math.round(s.mid[i * 2 + 1] + ny * q) * W + Math.round(s.mid[i * 2] + nx * q)]) far = q - own + 0.5;
      if (far > 0.5) edge[i] = own + far;
    }
    // One stitch must not stay short between two long ones.
    const grown = edge.slice();
    for (let i = 2; i < edge.length - 2; i++) if (edge[i] === raw[i]) edge[i] = Math.max(raw[i], Math.min(Math.max(grown[i - 1], grown[i - 2]), Math.max(grown[i + 1], grown[i + 2])));
    }
    cover(s, covered, W, r.height, pitch * 0.1);
    for (let i = 0; i < slack.length; i++) if (covered[i]) slack[i] = 0;
  }
  // Each patch that is left is filled just before the first column that touches it, so the needle has no lonely errands.
  const patches = bare(covered, sd, W, r.height, pitch).map((patch) => {
    const seat = columns.findIndex((s) => { for (let i = 0; i < s.left.length; i += 3) { const q = Math.max(s.left[i], s.right[i]) + pitch * 2; for (let k = 0; k < patch.length; k += 7) if (Math.hypot(s.mid[i * 2] - (patch[k] % W), s.mid[i * 2 + 1] - ((patch[k] / W) | 0)) < q) return true; } return false; });
    return { seat: Math.max(0, seat), run: tatami(patch, W, pitch, b, rand) };
  });
  const runs: number[][] = [];
  const done = new Uint8Array(W * r.height);
  if (!columns.length) runs.push(...patches.map((q) => q.run));
  let x = 0, y = 0; // where the needle is
  columns.forEach((s, k) => {
    const bareSatin = opening && k === 0, m = s.mid.length;
    const under = patches.filter((q) => q.seat === k).map((q) => q.run);
    if (!bareSatin) runs.push(...under);
    // Running stitches lead to the far end and the satin follows in the direction of writing.
    const run = bareSatin ? [] : travel(x, y, s.mid[m - 2], s.mid[m - 1], (i) => sd[i] < -pitch && !done[i], W, pitch);
    run.push(...satin(s, pitch, b, rand, !bareSatin));
    cover(s, done, W, r.height, 0);
    runs.push(run);
    if (bareSatin) runs.push(...under);
    x = run[run.length - 3];
    y = run[run.length - 2];
  });
  return { runs: runs.filter((q) => q.length), w: W, h: r.height, ox: r.ox, oy: r.oy };
}

/** Written from the top or the left. */
function facing(s: StitchStroke): StitchStroke {
  const n = s.mid.length, late = (i: number) => s.mid[i] + s.mid[i + 1] * 1.3;
  return !s.closed && late(0) > late(n - 2) ? reverseStroke(s) : s;
}

function writingOrder(strokes: StitchStroke[], sd: Float32Array, w: number, opening: boolean): number[] {
  /* parts of the character: touching ink belongs together; clear gaps divide left from right, then top from bottom */
  const label = new Int16Array(sd.length).fill(-1);
  interface Part { x0: number; y0: number; x1: number; y1: number; list: number[] }
  const parts: Part[] = [];
  const faces = strokes.map(facing);
  faces.forEach((s, i) => {
    const m = (s.mid.length >> 2) * 2;
    let seat = Math.round(s.mid[m + 1]) * w + Math.round(s.mid[m]);
    if (!(sd[seat] < 0)) seat = -1;
    let id = seat < 0 ? -1 : label[seat];
    if (id < 0) {
      id = parts.length;
      parts.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, list: [] });
      const flood = seat < 0 ? [] : [seat];
      if (seat >= 0) label[seat] = id;
      for (let k = 0; k < flood.length; k++) for (const o of [1, -1, w, -w]) { const j = flood[k] + o; if (sd[j] < 0 && label[j] < 0) { label[j] = id; flood.push(j); } }
      for (const j of flood) { const x = j % w, y = (j / w) | 0, p = parts[id]; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); }
    }
    parts[id].list.push(i);
  });
  const divide = (list: Part[], dir: 0 | 1, stuck = false): Part[][] => {
    if (list.length < 2) return [list];
    const [a, z] = dir ? (['y0', 'y1'] as const) : (['x0', 'x1'] as const);
    const sorted = list.slice().sort((p, q) => p[a] - q[a]);
    const groups: Part[][] = [[sorted[0]]];
    let end = sorted[0][z];
    for (const p of sorted.slice(1)) {
      if (p[a] > end - RASTER * 0.015) groups.push([p]); else groups[groups.length - 1].push(p);
      end = Math.max(end, p[z]);
    }
    if (groups.length < 2) return stuck ? [sorted.sort((p, q) => p.y0 + p.x0 * 0.6 - q.y0 - q.x0 * 0.6)] : divide(list, dir ? 0 : 1, true);
    return groups.flatMap((g) => divide(g, dir ? 0 : 1));
  };
  const key = faces.map((s) => {
    const n = s.mid.length, dx = Math.abs(s.mid[n - 2] - s.mid[0]), dy = Math.abs(s.mid[n - 1] - s.mid[1]);
    return (s.mid[1] + s.mid[0] * 0.6) / RASTER + (dy > dx * 2 ? 0.2 : 0); // 先橫後豎
  });
  const order: number[] = [];
  const at = { x: 0, y: 0 };
  const left = new Set(strokes.keys());
  const sew = (i: number) => { order.push(i); left.delete(i); const s = faces[i].mid; at.x = s[s.length - 2]; at.y = s[s.length - 1]; };
  if (opening && strokes.length > 1) {
    const size = faces.map((s) => s.left.length * Math.sqrt(stitchMedian(s.left) + stitchMedian(s.right)));
    const top = Math.max(...size);
    sew([...left].filter((i) => size[i] > top * 0.6).reduce((p, q) => (key[q] < key[p] ? q : p)));
  }
  for (const group of divide(parts, 0)) for (const part of group) {
    const mine = new Set(part.list.filter((i) => left.has(i)));
    while (mine.size) {
      const free = [...mine].filter((i) => ![...mine].some((j) => j !== i && (strokes[j].under.includes(i) || strokes[j].beneath.includes(i))));
      const cost = (i: number) => { const s = faces[i].mid; return key[i] + (0.22 * Math.hypot(s[s.length - 2] - at.x, s[s.length - 1] - at.y)) / RASTER; };
      const next = (free.length ? free : [...mine]).reduce((p, q) => (cost(q) < cost(p) ? q : p));
      sew(next);
      mine.delete(next);
    }
  }
  return order;
}

/** Take back the ends of a column that lie on another one, up to a sliver that closes the joint. */
function shorten(s: StitchStroke, host: StitchStroke, pitch: number): StitchStroke {
  const n = s.left.length;
  const on = (i: number) => {
    let d = Infinity, k = 0;
    for (let q = 0; q < host.left.length; q++) { const e = Math.hypot(host.mid[q * 2] - s.mid[i * 2], host.mid[q * 2 + 1] - s.mid[i * 2 + 1]); if (e < d) { d = e; k = q; } }
    return d < Math.min(host.left[k], host.right[k]) - pitch * 0.6;
  };
  let a = 0, b = n;
  while (a < n * 0.45 && on(a)) a++;
  while (b > n * 0.55 && on(b - 1)) b--;
  return { ...s, mid: s.mid.slice(a * 2, b * 2), nor: s.nor.slice(a * 2, b * 2), left: s.left.slice(a, b), right: s.right.slice(a, b) };
}

const reverseStroke = (s: StitchStroke): StitchStroke => {
  const pairs = (p: number[], sign: number) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i] * sign, p[i + 1] * sign); return o; };
  return { ...s, mid: pairs(s.mid, 1), nor: pairs(s.nor, -1), left: s.right.slice().reverse(), right: s.left.slice().reverse() };
};

/** A satin column: running stitches out along the spine, then satin back over them. */
function satin(s: StitchStroke, pitch: number, b: StitchBrief, rand: () => number, underlay: boolean): number[] {
  const n = s.left.length;
  const out: number[] = [];
  const at = (a: number[], i: number, size = 1, c = 0) => {
    const j = Math.min(n - 2, Math.floor(i)), u = i - j;
    return a[j * size + c] * (1 - u) + a[(j + 1) * size + c] * u;
  };
  const last = n - 1.001;
  if (underlay && !s.closed) {
    const leg = Math.max(pitch * 3.6, 4);
    const legs = Math.max(1, Math.round((n - 1) / leg));
    for (let i = legs; i > 0; i--) {
      const p = (last * i) / legs, q = (last * (i - 1)) / legs;
      out.push(at(s.mid, p, 2), at(s.mid, p, 2, 1), at(s.mid, q, 2), at(s.mid, q, 2, 1), 0);
    }
  }
  const comp = pitch * 0.12; // thread pulls the cloth in; sew a touch wide
  const thinnest = pitch * 1.15;
  let row = 0;
  const wild = b.hand * pitch;
  // Broken or whole is decided for the column, or a stroke near the limit would change its surface halfway.
  const longest = b.longest * pitch * (stitchMedian(s.left) + stitchMedian(s.right) > b.longest * pitch ? 1 : 1.6);
  for (let i = 0; i <= last;) {
    let l = at(s.left, i) + comp, r = at(s.right, i) + comp;
    const lack = Math.max(0, thinnest - (l + r) / 2);
    l += lack;
    r += lack;
    const cx = at(s.mid, i, 2), cy = at(s.mid, i, 2, 1), nx = at(s.nor, i, 2), ny = at(s.nor, i, 2, 1);
    // Positive when the stitches crowd together on the left, i.e. round a bend.
    const j = clamp(Math.floor(i), 1, n - 3);
    const turn = (s.nor[(j - 1) * 2] * s.nor[(j + 2) * 2 + 1] - s.nor[(j - 1) * 2 + 1] * s.nor[(j + 2) * 2]) / 3 || 0;
    // On the inside of a bend every other stitch stops short, or the thread would heap up there.
    if (row & 1) { if (turn * l > 0.35) l *= 0.62; else if (-turn * r > 0.35) r *= 0.62; }
    // Hand satin: every stitch crosses the same way and the thread returns behind the cloth, so the edges close.
    const [r1, r2, r3, r4] = [rand(), rand(), rand(), rand()];
    const from = -r - (r1 - 0.35) * wild * 0.7, to = l + (r2 - 0.35) * wild * 0.7;
    const s1 = (r3 - 0.5) * wild * 0.42, s2 = (r4 - 0.5) * wild * 0.42;
    split(cx + nx * from - ny * s1, cy + ny * from + nx * s1, cx + nx * to - ny * s2, cy + ny * to + nx * s2, row++, pitch, longest, 1, out);
    // Bends need closer stitches at the spine so the outer edge still closes.
    i += Math.max(pitch * 0.4, (pitch * (1 + (rand() - 0.5) * 0.22 * b.hand)) / (1 + Math.max(-turn * l, turn * r, 0) * 0.85));
  }
  return out;
}

/** Long stitches snag, so they are broken into a brick pattern. */
function split(ax: number, ay: number, bx: number, by: number, row: number, pitch: number, longest: number, loft: number, out: number[]) {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 0.4) return;
  const k = Math.ceil(len / longest);
  if (k === 1) { out.push(ax, ay, bx, by, loft); return; }
  let from = 0;
  const shift = ((row % 4) / 4 - 0.375) / k;
  for (let i = 1; i <= k; i++) {
    const to = i === k ? 1 : i / k + shift * 0.8;
    out.push(mix(ax, bx, from), mix(ay, by, from), mix(ax, bx, to), mix(ay, by, to), loft * 0.45);
    from = to;
  }
}

function cover(s: StitchStroke, m: Uint8Array, w: number, h: number, pitch: number) {
  for (let i = 0; i < s.left.length; i++) for (let q = -s.right[i] - pitch * 0.5; q <= s.left[i] + pitch * 0.5; q += 0.5) {
    const x = Math.round(s.mid[i * 2] + s.nor[i * 2] * q), y = Math.round(s.mid[i * 2 + 1] + s.nor[i * 2 + 1] * q);
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) if (x + u < w && y + v < h && x >= 0 && y >= 0) m[(y + v) * w + x + u] = 1;
  }
}

/** Get to the next stroke in running stitches, if the way there will be sewn over later. Otherwise the thread crosses behind the cloth. */
function travel(ax: number, ay: number, bx: number, by: number, hidden: (i: number) => boolean, w: number, pitch: number): number[] {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 4) return [];
  for (let s = pitch * 2; s < len; s += 1) if (!hidden(Math.round(mix(ay, by, s / len)) * w + Math.round(mix(ax, bx, s / len)))) return [];
  const legs = Math.max(1, Math.round(len / (pitch * 3.6)));
  const out: number[] = [];
  for (let i = 0; i < legs; i++) out.push(mix(ax, bx, i / legs), mix(ay, by, i / legs), mix(ax, bx, (i + 1) / legs), mix(ay, by, (i + 1) / legs), 0);
  return out;
}

/** Connected patches of ink that no stroke covers, big enough to notice. */
function bare(covered: Uint8Array, sd: Float32Array, w: number, h: number, pitch: number): number[][] {
  const open = (i: number) => !covered[i] && sd[i] < -0.5;
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (seen[i] || !open(i)) continue;
    const patch = [i];
    seen[i] = 1;
    for (let k = 0; k < patch.length; k++) for (const o of [1, -1, w, -w]) { const j = patch[k] + o; if (!seen[j] && open(j)) { seen[j] = 1; patch.push(j); } }
    if (patch.length > pitch * pitch * 2.5) out.push(patch);
  }
  return out;
}

/** Fill a patch with rows of brick-laid stitches, along its own long side. */
function tatami(patch: number[], w: number, pitch: number, b: StitchBrief, rand: () => number): number[] {
  let mx = 0, my = 0;
  for (const i of patch) { mx += i % w; my += (i / w) | 0; }
  mx /= patch.length; my /= patch.length;
  let xx = 0, xy = 0, yy = 0;
  for (const i of patch) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; xy += x * y; yy += y * y; }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; // stitches run across
  const ux = Math.cos(a), uy = Math.sin(a);
  const rows = new Map<number, [number, number]>();
  for (const i of patch) {
    const x = (i % w) - mx, y = ((i / w) | 0) - my;
    const k = Math.round((y * ux - x * uy) / pitch), s = x * ux + y * uy;
    const row = rows.get(k);
    if (!row) rows.set(k, [s, s]);
    else { row[0] = Math.min(row[0], s); row[1] = Math.max(row[1], s); }
  }
  const out: number[] = [];
  let turn = 0;
  for (const k of [...rows.keys()].sort((p, q) => p - q)) {
    let [s0, s1] = rows.get(k)!;
    s0 -= pitch * (0.2 + rand() * 0.3 * b.hand); s1 += pitch * (0.2 + rand() * 0.3 * b.hand);
    if (turn++ & 1) [s0, s1] = [s1, s0];
    const ox = mx - uy * k * pitch, oy = my + ux * k * pitch;
    split(ox + ux * s0, oy + uy * s0, ox + ux * s1, oy + uy * s1, turn, pitch, b.longest * pitch, 0.4, out);
  }
  return out;
}

/** A line of running stitches around the whole word, at a constant distance from the ink. */
function outline(block: TextBlock, b: StitchBrief, pitch: number, cx: number, cy: number, out: number[]) {
  const q = Math.min(1, 520 / Math.max(block.width, block.height)); // bitmap pixels per world pixel
  const away = b.outline * block.size * q;
  const { sd, w, h, ox, oy } = blockField(block, b.font, q, away * 2.1 + block.size * q * 0.06 + 4);
  // Grow further than needed and shrink back: inner corners come out round, as a hand would sew them.
  const extra = away * 1.1;
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (away + extra - sd[i]) * 255;
  const back = distanceField({ data, width: w, height: h });
  const em = block.size * q;
  // Two rows: long running stitches close to the word, short seed stitches further out.
  const rows = [{ out: 0, leg: 11, fill: 0.68, loft: 0.3 }];
  if (b.accents > 1 && pitch < 0.0145) rows.push({ out: 0.052 * em, leg: 6.2, fill: 0.4, loft: 0.31 });
  const lowest = (p: number[]) => { let v = -Infinity; for (let j = 0; j < p.length; j += 2) v = Math.max(v, p[j + 1] + p[j] * 0.3); return v; };
  rows.forEach((row, k) => {
    for (let i = 0; i < data.length; i++) data[i] = 127.5 - (back[i] + extra - row.out) * 64;
    const rings = trace({ data, width: w, height: h }, 0).filter((o) => !o.hole && o.area > away * away * 4).sort((p, r) => lowest(p.points) - lowest(r.points));
    const slot = b.accents ? 1 + k : 0;
    rings.forEach((ring, i) => {
      let p = ring.points;
      // Start and finish below the last letters: there is room there for the thread end to lie.
      let from = 0, low = -Infinity;
      for (let j = 0; j < p.length; j += 2) { const v = p[j + 1] - Math.abs(p[j] - w * 0.72) * 0.8; if (v > low) { low = v; from = j; } }
      p = resamplePath([...p.slice(from), ...p.slice(0, from), p[from], p[from + 1]], 1);
      const n = p.length / 2 - 1;
      const soft = (j: number, c: number) => { let s = 0, m = 0; for (let d = -5; d <= 5; d++) { const g = 6 - Math.abs(d); s += p[((((Math.round(j) + d) % n) + n) % n) * 2 + c] * g; m += g; } return s / m; };
      const legs = Math.max(4, Math.round(n / (pitch * em * row.leg)));
      for (let j = 0; j < legs; j++) {
        const a = (n * j) / legs, z = a + (n / legs) * (row.fill + (hash(j, i, b.seed) - 0.5) * 0.16 * b.hand);
        const jig = (hash(j, i, b.seed + 7) - 0.5) * pitch * block.size * 0.5 * b.hand;
        out.push((soft(a, 0) - ox) / q - cx, cy - (soft(a, 1) - oy) / q + jig, (soft(z, 0) - ox) / q - cx, cy - (soft(z, 1) - oy) / q - jig, row.loft, slot, -1, -1 - i - k * 100);
      }
    });
  });
}

function blockField(block: TextBlock, font: string, q: number, pad: number) {
  const c = document.createElement('canvas');
  const p = Math.ceil(pad + block.size * q * 0.12);
  const w = (c.width = Math.ceil(block.width * q) + p * 2);
  const h = (c.height = Math.ceil(block.height * q) + p * 2);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size * q);
  for (const g of block.glyphs) ctx.fillText(g.ch, p + g.x * q, p + g.y * q);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  return { sd: distanceField({ data, width: w, height: h }), w, h, ox: p, oy: p };
}

/** Turn the sewing list into GPU buffers, stacking stitches on whatever is already there. */
function pack(s: number[], letters: number, b: StitchBrief, block: TextBlock, pitch: number): StitchPlan {
  const n = s.length / 8;
  const ends = new Float32Array(Math.max(1, n) * 4), bed = new Float32Array(Math.max(1, n) * 4), tag = new Float32Array(Math.max(1, n) * 4);
  const thread = pitch * 1.22;
  const box = { x0: -10, y0: -10, x1: 10, y1: 10 };
  // How many layers lie at each spot, on a grid as fine as the thread. A column only sees earlier columns.
  const cell = Math.max(1, thread * 0.7);
  const gw = Math.ceil(b.width / cell) + 2, gh = Math.ceil(b.height / cell) + 2;
  const pile = new Float32Array(gw * gh);
  const cellOf = (x: number, y: number) => {
    const i = Math.min(gw - 1, Math.max(0, Math.round((x + b.width / 2) / cell))), j = Math.min(gh - 1, Math.max(0, Math.round((y + b.height / 2) / cell)));
    return j * gw + i;
  };
  // A stitch settles into the pile when its column is done, or when the column has moved on far enough to come back over it.
  const wait = 40, touched = new Int32Array(gw * gh).fill(-1e6);
  let open: [number, number][] = [], settled = 0;
  const shut = (upTo: number) => {
    while (settled < open.length && open[settled][1] <= upTo) pile[open[settled++][0]]++;
    if (settled === open.length) { open = []; settled = 0; }
  };
  const fw = 160, fh = Math.max(8, Math.round((fw * b.height) / b.width));
  const mass = new Float32Array(fw * fh), when = new Float32Array(fw * fh), soon = new Float32Array(fw * fh).fill(2);
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by, loft, slot, glyph, column] = s.slice(i * 8, i * 8 + 8);
    if (i && column !== s[i * 8 - 1]) { shut(i); touched.fill(-1e6); } else shut(i - wait);
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(len / cell));
    const probe = (u: number) => pile[cellOf(mix(ax, bx, u), mix(ay, by, u))];
    const h0 = Math.max(probe(0.05), probe(0.2)), h1 = Math.max(probe(0.35), probe(0.5), probe(0.65)), h2 = Math.max(probe(0.8), probe(0.95));
    for (let k = 0; k <= steps; k++) {
      const c = cellOf(mix(ax, bx, k / steps), mix(ay, by, k / steps));
      if (loft > 0 && i - touched[c] > wait) open.push([c, i]);
      if (loft > 0) touched[c] = i;
    }
    ends.set([ax, ay, bx, by], i * 4);
    const rnd = hash(i, b.seed, 3);
    bed.set([h0, h1, h2, thread * (1 + (rnd - 0.5) * 0.2 * b.hand) * (loft === 0 ? 0.8 : loft === 0.3 || loft === 0.31 ? 1.7 : 1)], i * 4);
    tag.set([slot, rnd, loft, glyph], i * 4);
    box.x0 = Math.min(box.x0, ax, bx); box.x1 = Math.max(box.x1, ax, bx); box.y0 = Math.min(box.y0, ay, by); box.y1 = Math.max(box.y1, ay, by);
    for (const [x, y] of [[ax, ay], [(ax + bx) / 2, (ay + by) / 2], [bx, by]]) {
      const fx = Math.round((x / b.width + 0.5) * fw - 0.5), fy = Math.round((y / b.height + 0.5) * fh - 0.5);
      if (fx < 0 || fy < 0 || fx >= fw || fy >= fh) continue;
      soon[fy * fw + fx] = Math.min(soon[fy * fw + fx], i / n);
      const g = (len + pitch) * (glyph < 0 ? 0.35 : 1);
      mass[fy * fw + fx] += g;
      when[fy * fw + fx] += (g * i) / n;
    }
  }
  const data = new Float32Array(fw * fh * 4);
  const px = b.width / fw;
  const near = Math.max(1, (thread * 2.5) / px), far = Math.max(2, (block.size * 0.05) / px);
  const [m1, w1] = [blurField(mass, fw, fh, near), blurField(when, fw, fh, near)];
  const [m2, w2] = [blurField(mass, fw, fh, far), blurField(when, fw, fh, far)];
  // Shadows and dents reach no further than this: the light pass can skip what lies beyond.
  const first = new Float32Array(fw * fh).fill(2);
  const reach = Math.ceil((thread * 9) / px) + 1;
  for (let i = 0; i < fw * fh; i++) if (soon[i] < 2) {
    const x = i % fw, y = (i / fw) | 0;
    for (let v = Math.max(0, y - reach); v <= Math.min(fh - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(fw - 1, x + reach); u++) if (first[v * fw + u] > soon[i]) first[v * fw + u] = soon[i];
  }
  const full = (px * px) / pitch / 3; // what one cell of closed satin adds up to
  for (let i = 0; i < fw * fh; i++) {
    data[i * 4] = Math.min(1, m1[i] / full);
    data[i * 4 + 1] = m1[i] > full * 0.02 ? w1[i] / m1[i] : m2[i] > 1e-6 ? w2[i] / m2[i] : 0;
    data[i * 4 + 2] = Math.min(1, m2[i] / full);
    data[i * 4 + 3] = first[i];
  }
  return { count: n, letters: Math.min(n, letters), ends, bed, tag, thread, box, field: { data, width: fw, height: fh } };
}

/** Every line changes colour at the same heights. Where two colours meet, stitches of both are mixed: needle painting. */
function dipSlot(y: number, rise: number, sink: number, accents: number, chance: number): number {
  const u = clamp((y + rise) / (rise + sink), 0, 0.999);
  return clamp(Math.floor(u * (accents + 1) + (chance - 0.5) * 0.62), 0, accents);
}

function blurField(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const R = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, q) => a + q, 0);
  const pass = (a: Float32Array, step: number, len: number, lines: number, jump: number) => {
    const o = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) {
      let v = 0;
      for (let q = -R; q <= R; q++) { const j = i + q; if (j >= 0 && j < len) v += a[l * jump + j * step] * k[q + R]; }
      o[l * jump + i * step] = v / sum;
    }
    return o;
  };
  return pass(pass(src, 1, w, h, w), w, h, w, 1);
}
