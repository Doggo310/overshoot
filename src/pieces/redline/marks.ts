import { clamp, isCjk, type Glyph, type TextBlock } from '../../core';
import { redlineIsPunct, type RedlineDiff, type RedlineEdit } from './diff';
import { redlineGlyph } from './hand';
import { redlineJit, redlineStroke, type RedlineHand, type RedlineStroke } from './brush';

/** With only a thing or two to fix, an editor rings the word first and thinks about it. */
const redlineDoubts = (d: RedlineDiff, e: RedlineEdit) => e.kind === 'replace' && d.edits.length <= 2 && e.b1 - e.b0 <= (isCjk(d.before[e.b0]) ? 4 : 11) && !redlineIsPunct(d.before[e.b0]);

/** Seconds an editor needs for a correction: judged from the text alone, so the score can be written first. */
export function redlineEffort(d: RedlineDiff, e: RedlineEdit): number {
  let write = 0;
  for (const ch of d.after.slice(e.a0, e.a1)) write += redlineIsPunct(ch) ? 0.16 : isCjk(ch) ? 0.49 : 0.18;
  const cross = 0.24 + Math.min(0.95, (e.b1 - e.b0) * 0.05);
  if (e.kind === 'swap') return 0.52 + (e.c0 - e.b1 > 0 ? 0.35 : 0);
  if (e.kind === 'delete') return cross + 0.12;
  return (e.kind === 'replace' ? cross + 0.12 : 0.24) + (redlineDoubts(d, e) ? 0.75 : 0) + write;
}

/** A handwritten glyph on the proof, and the place in the corrected text it is meant for. */
export interface RedlineNoteGlyph { a: number; x: number; y: number; size: number; turn: number }
export interface RedlineMark { strokes: RedlineStroke[]; notes: RedlineNoteGlyph[] }

export interface RedlineSpace {
  /** Em of the headline and the block's place on the stage. */
  S: number;
  x: number;
  y: number;
  /** Notes may use this much width. */
  left: number;
  right: number;
  hand: RedlineHand;
  handFont: string;
}

/** Put a mark's strokes on one clock, 0..1. */
export function redlineSeal(strokes: RedlineStroke[]): RedlineStroke[] {
  let t = 0;
  strokes.forEach((s, i) => { if (i) t += s.gap; s.from = t; t += s.dur; s.to = t; });
  for (const s of strokes) { s.from /= t || 1; s.to /= t || 1; }
  return strokes;
}

/** Write a run of text by hand, starting at x on baseline y. */
export function redlineWrite(chars: string[], spaced: boolean[], x: number, y: number, size: number, hand: RedlineHand, font: string, first = 0) {
  const strokes: RedlineStroke[] = [];
  const notes: RedlineNoteGlyph[] = [];
  const loose = 1 - hand.neat;
  let pen = x;
  chars.forEach((ch, k) => {
    if (k && spaced[k]) pen += size * 0.3;
    const g = redlineGlyph(ch, font);
    const seed = hand.seed * 13 + (first + k) * 5.3;
    const J = (n: number) => redlineJit(seed, n);
    const wide = isCjk(ch);
    // No two glyphs sit, lean or measure quite the same.
    const s = size * (1 + J(1) * (0.03 + 0.09 * loose));
    const lean = -0.06 + J(2) * (0.03 + 0.09 * loose);
    const turn = -0.035 + J(3) * (0.02 + 0.07 * loose);
    const by = y + J(4) * size * (0.02 + 0.07 * loose);
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const mid = wide ? 0.38 : 0.25;
    let last: number[] | null = null;
    g.strokes.forEach((q, n) => {
      const pts: number[] = [];
      const count = q.length / 3;
      const bow = redlineJit(seed + n, 5) * (0.008 + 0.024 * loose);
      const ox = redlineJit(seed + n, 6) * (0.006 + 0.02 * loose), oy = redlineJit(seed + n, 7) * (0.006 + 0.02 * loose);
      const grow = 1.02 + redlineJit(seed + n, 8) * (0.02 + 0.06 * loose);
      const ax = q[0], ay = q[1], bx = q[q.length - 3], bnd = q[q.length - 2];
      const l = Math.hypot(bx - ax, bnd - ay) || 1;
      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        // Straight strokes bow a little, and run slightly past where the font would stop.
        const arc = Math.sin(Math.PI * u) * bow;
        const gx = ax + (q[i * 3] - ax) * grow + ox - ((bnd - ay) / l) * arc;
        const gy = ay + (q[i * 3 + 1] - ay) * grow + oy + ((bx - ax) / l) * arc;
        const lx = (gx - g.w / 2 - (gy + mid) * lean) * s, ly = (gy + mid) * s;
        pts.push(pen + (g.w * s) / 2 + lx * cos - ly * sin, by - mid * s + lx * sin + ly * cos, 0.72 + 0.28 * q[i * 3 + 2]);
      }
      const down = pts[pts.length - 2] - pts[1] > Math.abs(pts[pts.length - 3] - pts[0]) * 0.4;
      const end = Math.hypot(pts[pts.length - 3] - pts[0], pts[pts.length - 2] - pts[1]) / s;
      if (last && loose > 0.25) {
        // A quick hand does not always lift the pencil: a faint hairline joins two strokes.
        const dx = pts[0] - last[0], dy = pts[1] - last[1];
        const far = Math.hypot(dx, dy) / s;
        if (far > 0.04 && far < 0.42 && redlineJit(seed + n, 9) < loose * 1.7 - 1) {
          strokes.push(redlineStroke([last[0], last[1], (last[0] + pts[0]) / 2 + dy * 0.12, (last[1] + pts[1]) / 2 - dx * 0.12, pts[0], pts[1]], { ...hand, width: hand.width * 0.5, seed: seed + n }, { gap: 0, flick: 0.1, weight: 0.36, haste: 2, scale: s, glyph: notes.length }));
        }
      }
      strokes.push(redlineStroke(pts, { ...hand, seed: seed + n }, { stride: 3, gap: n ? 0.035 : 0.07, flick: down && end > 0.3 ? 0.75 : 0.25, scale: s, glyph: notes.length }));
      last = pts.slice(-3);
    });
    notes.push({ a: first + k, x: pen, y: by, size: s, turn });
    pen += g.w * s * (wide ? 0.94 : 0.97);
  });
  return { strokes, notes, width: pen - x };
}

const redlineWidth = (chars: string[], spaced: boolean[], size: number, font: string) =>
  chars.reduce((w, ch, k) => w + redlineGlyph(ch, font).w * size * (isCjk(ch) ? 0.94 : 0.97) + (k && spaced[k] ? size * 0.3 : 0), 0);

interface RedlineSpan { line: number; x0: number; x1: number; y: number; wide: boolean }

function redlineSpans(block: TextBlock, from: number, to: number, sp: RedlineSpace): RedlineSpan[] {
  const out: RedlineSpan[] = [];
  for (const g of block.glyphs.slice(from, to)) {
    const last = out[out.length - 1];
    if (last && last.line === g.line) { last.x1 = sp.x + g.x + g.w; last.wide ||= g.cjk; }
    else out.push({ line: g.line, x0: sp.x + g.x, x1: sp.x + g.x + g.w, y: sp.y + g.y, wide: g.cjk });
  }
  return out;
}

/** Turn every correction into pencil strokes on the first text. */
export function redlineMarks(d: RedlineDiff, block: TextBlock, sp: RedlineSpace): RedlineMark[] {
  const { S, hand } = sp;
  const loose = 1 - hand.neat;
  const angry = hand.neat < 0.35;
  const marks: RedlineMark[] = d.edits.map(() => ({ strokes: [], notes: [] }));

  /* 1. Where the written words go: above their place, pushed apart when they would touch. */
  interface Slip { edit: number; line: number; chars: string[]; spaced: boolean[]; first: number; at: number; y: number; w: number; x: number; size: number; ring: boolean }
  const slips: Slip[] = [];
  const anchors = new Map<number, { x: number; y: number; wide: boolean; line: number }>();
  d.edits.forEach((e, k) => {
    if (e.kind === 'swap' || e.kind === 'delete') return;
    const chars = d.after.slice(e.a0, e.a1);
    const spaced = d.spaced.slice(e.a0, e.a1);
    const ring = chars.length === 1 && redlineIsPunct(chars[0]);
    const size = S * (isCjk(chars[0]) ? 0.66 : 0.64) * (ring ? 1.15 : 1) * (d.before.length ? 1 : 1.3);
    let spans: RedlineSpan[];
    if (e.kind === 'insert') {
      const prev: Glyph | undefined = block.glyphs[e.b0 - 1];
      const next: Glyph | undefined = block.glyphs[e.b0];
      const near = next && (!prev || prev.line !== next.line || d.edits.some((q) => q.b1 === e.b0)) ? next : (prev ?? next);
      const x = !near ? (block.lines[0]?.x ?? 0) : near === next ? next.x - S * 0.02 : next && next.line === prev!.line ? (prev!.x + prev!.w + next.x) / 2 : prev!.x + prev!.w + S * 0.04;
      const y = near ? near.y : S * 0.9;
      const at = { x: sp.x + x, y: sp.y + y, wide: near ? near.cjk : isCjk(chars[0]), line: near ? near.line : 0 };
      anchors.set(k, at);
      spans = [{ line: at.line, x0: at.x, x1: at.x, y: at.y, wide: at.wide }];
    } else spans = redlineSpans(block, e.b0, e.b1, sp);
    // A rewrite of several lines is written above each of them, in proportion.
    const total = spans.reduce((s, q) => s + q.x1 - q.x0, 0);
    const whole = redlineWidth(chars, spaced, size, sp.handFont);
    const widest = spans.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
    const use = spans.length > 1 && whole > (sp.right - sp.left) * 0.6 ? spans : [widest];
    let from = 0;
    use.forEach((q, n) => {
      let to = n === use.length - 1 ? chars.length : Math.round(((from / chars.length) + (q.x1 - q.x0) / total) * chars.length);
      while (to < chars.length && to > from && !isCjk(chars[to]) && !spaced[to]) to++;
      if (to <= from) return;
      const part = chars.slice(from, to), gaps = spaced.slice(from, to);
      slips.push({ edit: k, line: q.line, chars: part, spaced: gaps, first: e.a0 + from, at: (q.x0 + q.x1) / 2, y: d.before.length ? q.y - S * (q.wide ? 1.0 : 0.86) : q.y, w: redlineWidth(part, gaps, size, sp.handFont), x: 0, size, ring });
      from = to;
    });
  });
  for (const line of new Set(slips.map((s) => s.line))) {
    const row = slips.filter((s) => s.line === line).sort((a, b) => a.at - b.at);
    const gap = S * 0.22;
    const room = sp.right - sp.left;
    const need = row.reduce((w, s) => w + s.w, 0) + gap * (row.length - 1);
    const squeeze = Math.min(1, room / Math.max(1, need));
    for (const s of row) { s.size *= squeeze; s.w *= squeeze; s.x = s.at - s.w / 2; }
    for (let i = 0; i < row.length; i++) row[i].x = Math.max(row[i].x, i ? row[i - 1].x + row[i - 1].w + gap * squeeze : sp.left);
    for (let i = row.length - 1; i >= 0; i--) row[i].x = Math.min(row[i].x, (i < row.length - 1 ? row[i + 1].x - gap * squeeze : sp.right) - row[i].w);
  }

  /* 2. The marks themselves. */
  d.edits.forEach((e, k) => {
    const out = marks[k].strokes;
    const J = (n: number, by = 1) => redlineJit(hand.seed * 3.1 + k * 17, n) * by * (0.35 + loose);
    const tool = { ...hand, seed: hand.seed + k * 2.7 };
    const pull = (pts: number[], o: { gap?: number; flick?: number; weight?: number; haste?: number } = {}, thin = 1) =>
      out.push(redlineStroke(pts, { ...tool, width: tool.width * thin, seed: tool.seed + out.length * 1.3 }, { scale: S, ...o }));

    if (e.kind === 'delete' || e.kind === 'replace') {
      const spans = redlineSpans(block, e.b0, e.b1, sp);
      const doubt = spans.length === 1 && redlineDoubts(d, e);
      if (doubt) { const q = spans[0]; pull(redlineRing((q.x0 + q.x1) / 2, q.y - S * (q.wide ? 0.37 : 0.27), (q.x1 - q.x0) / 2 + S * 0.12, S * (q.wide ? 0.6 : 0.52), loose, tool.seed), { flick: 0.8, weight: 0.62, haste: 1.1 }); }
      spans.forEach((q, n) => {
        const y = q.y - S * (q.wide ? 0.37 : 0.25);
        const l = q.x0 - S * 0.07 + J(1 + n, S * 0.05), r = q.x1 + S * 0.05 + J(5 + n, S * 0.05);
        const tilt = -S * 0.035 + J(9 + n, S * 0.05);
        const m = (l + r) / 2;
        const w = r - l;
        if (angry) {
          // Back and forth without lifting.
          const turns = w > S * 2.6 ? 2 : 3;
          const tall = S * (q.wide ? 0.2 : 0.14);
          const pts = [l, y + tall * 0.9];
          for (let i = 0; i < turns; i++) {
            const v = (i / turns) * 1.5 - 0.75;
            pts.push(m + J(20 + i, w * 0.1), y + tall * (0.2 - v) * 0.6 + J(24 + i, S * 0.05), r + J(28 + i, S * 0.1), y - tall * (0.9 - i * 0.5) + J(30 + i, S * 0.05), m + J(34 + i, w * 0.12), y + tall * v * 0.5 + J(38 + i, S * 0.05), l + J(40 + i, S * 0.1), y + tall * (0.1 + i * 0.55) + J(44 + i, S * 0.05));
          }
          pts.push(r + S * 0.16, y + tilt * 2);
          pull(pts, { flick: 0.9, haste: 1.7, gap: doubt ? 0.3 : 0.08 }, 0.8);
          return;
        }
        const pts = [l, y + J(12, S * 0.03) - tilt, l + w * 0.3, y + S * 0.018 + J(13, S * 0.02), m + w * 0.12, y - S * 0.012 + tilt * 0.4, r, y + tilt];
        if (e.kind === 'delete' && n === spans.length - 1) {
          // The dele: the line runs on into a loop, "take this out".
          pts.push(r + S * 0.13, y + tilt - S * 0.09, r + S * 0.17, y + tilt - S * 0.26, r + S * 0.07, y + tilt - S * 0.33, r + S * 0.0, y + tilt - S * 0.22, r + S * 0.06, y + tilt - S * 0.06, r + S * 0.24, y + tilt + S * 0.07);
        }
        pull(pts, { flick: 0.85, gap: doubt ? 0.34 : 0.1, haste: 1.15 });
      });
    }

    if (e.kind === 'swap') {
      const A = redlineSpans(block, e.b0, e.b1, sp), B = redlineSpans(block, e.c0, e.c1, sp);
      const a = A[0], b = B[0];
      const top = a.y - S * (a.wide ? 0.93 : 0.72), foot = a.y + S * (a.wide ? 0.13 : 0.14), mid = (top + foot) / 2;
      const letters = !a.wide && a.x1 - a.x0 < S * 0.8 && b.x1 - b.x0 < S * 0.8;
      if (A.length === 1 && B.length === 1 && a.line === b.line && e.c0 === e.b1) {
        // Neighbours: over the first, down between them, under the second.
        const g = (a.x1 + b.x0) / 2, aw = a.x1 - a.x0, bw = b.x1 - b.x0;
        const up = letters ? S * 0.08 : 0;
        const pts = [a.x0 - S * 0.04 + J(1, S * 0.03), mid + S * 0.12, a.x0 + aw * 0.1, top + S * 0.06 - up, a.x0 + aw * 0.5, top - S * 0.05 - up + J(2, S * 0.03), g - S * 0.06, top + S * 0.14, g, mid, g + S * 0.06, foot - S * 0.14, b.x0 + bw * 0.5, foot + S * 0.05 + up + J(3, S * 0.03), b.x1 - bw * 0.08, foot - S * 0.06 + up, b.x1 + S * 0.08, mid + S * 0.06 + J(4, S * 0.04)];
        pull(pts, { flick: 0.7, haste: 0.8 });
        if (angry) pull(pts.map((v, i) => v + redlineJit(tool.seed, i) * S * 0.035), { flick: 0.9, haste: 1.4, gap: 0.05 });
      } else {
        // Apart: ring both and join them with a two-way arrow.
        const ring = (q: RedlineSpan, n: number) => pull(redlineRing((q.x0 + q.x1) / 2, q.y - S * (q.wide ? 0.37 : 0.27), (q.x1 - q.x0) / 2 + S * 0.09, S * (q.wide ? 0.58 : 0.46), loose, tool.seed + n), { flick: 0.7, gap: 0.09, haste: 1.1 });
        ring(a, 1);
        ring(b, 2);
        const ax = (a.x0 + a.x1) / 2, bx = (b.x0 + b.x1) / 2;
        const barb = (x: number, y: number, dx: number, dy: number) => {
          // An arrowhead at x, y whose shaft comes from the direction dx, dy.
          const l = Math.hypot(dx, dy) || 1;
          const c = (dx / l) * S * 0.2, q = (dy / l) * S * 0.2;
          pull([x + c * 0.85 - q * 0.6, y + q * 0.85 + c * 0.6, x, y, x + c * 0.85 + q * 0.6, y + q * 0.85 - c * 0.6], { gap: 0.06, haste: 1.4, flick: 0.5 }, 0.9);
        };
        if (a.line === b.line) {
          const y = a.y - S * (a.wide ? 0.97 : 0.76), high = y - S * 0.36;
          pull([ax + S * 0.05, y, ax + (bx - ax) * 0.25, high + S * 0.04, ax + (bx - ax) * 0.72, high, bx - S * 0.03, y], { flick: 0.2, gap: 0.1 });
          barb(ax + S * 0.05, y, S * 0.12, -S * 0.2);
          barb(bx - S * 0.03, y, -S * 0.12, -S * 0.2);
        } else {
          // On different lines: straight across the white between them.
          const y0 = a.y + S * 0.24, y1 = b.y - S * (b.wide ? 0.98 : 0.78);
          pull([ax, y0, (ax + bx) / 2 + S * 0.09, (y0 + y1) / 2, bx, y1], { flick: 0.2, gap: 0.1 });
          barb(ax, y0, bx - ax + S * 0.1, y1 - y0);
          barb(bx, y1, ax - bx + S * 0.1, y0 - y1);
        }
      }
    }

    if (e.kind === 'insert') {
      const q = anchors.get(k)!;
      const s = slips.find((v) => v.edit === k)!;
      if (d.before.length) {
        // A wedge driven between two letters, holding the new words up.
        const tip = q.y - S * (q.wide ? 0.6 : 0.42), top = s.y + S * 0.07;
        const reach = Math.min(S * 0.3, s.w * 0.5 + S * 0.06);
        pull([q.x - reach * 0.8 + J(1, S * 0.03), top - S * 0.02, q.x - reach * 0.3, (top + tip) / 2, q.x + J(2, S * 0.015), tip, q.x + reach * 0.35, (top + tip) / 2 - S * 0.03, q.x + reach + J(3, S * 0.05), top - S * 0.09], { flick: 0.8, haste: 0.9 });
      }
    }

    for (const s of slips) {
      if (s.edit !== k) continue;
      const r = redlineWrite(s.chars, s.spaced, s.x, s.y, s.size, { ...tool, width: hand.width * 0.62 * clamp(s.size / (S * 0.66), 0.45, 1) }, sp.handFont, s.first);
      if (r.strokes.length && out.length) r.strokes[0].gap = 0.16; // the pencil comes up, the hand moves over
      const base = marks[k].notes.length;
      for (const q of r.strokes) q.glyph += base;
      out.push(...r.strokes);
      marks[k].notes.push(...r.notes);
      if (s.ring) pull(redlineRing(s.x + s.w / 2, s.y - s.size * 0.3, s.w * 0.5, s.size * 0.42, loose, tool.seed), { flick: 0.6, gap: 0.07, haste: 1.3 });
    }
    redlineSeal(out);
  });
  return marks;
}

/** A little more than once round, never quite meeting itself. */
export function redlineRing(cx: number, cy: number, rx: number, ry: number, loose: number, seed: number): number[] {
  const pts: number[] = [];
  const start = -1.9 + redlineJit(seed, 1) * 0.3;
  const turns = 1.12 + 0.1 * loose;
  const steps = 13;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = start - u * turns * Math.PI * 2;
    const r = 1.05 - 0.1 * u + redlineJit(seed, 10 + i) * 0.03 * (0.4 + loose) + (u > 0.85 ? (u - 0.85) * 1.1 : 0);
    pts.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r - Math.cos(a) * ry * 0.06);
  }
  return pts;
}

/** Done: a tick with a long tail. */
export function redlineTick(x: number, y: number, size: number, hand: RedlineHand): RedlineStroke[] {
  return redlineSeal([redlineStroke([x, y - size * 0.3, x + size * 0.1, y - size * 0.16, x + size * 0.2, y, x + size * 0.4, y - size * 0.42, x + size * 0.68, y - size * 0.8, x + size * 1.02, y - size * 1.08], hand, { flick: 1, weight: 1.12, haste: 0.8, scale: size })]);
}
