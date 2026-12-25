import { fitText, fontAt, trace } from '../../core';
import type { ConstructSeg, ConstructShape } from './path';

type ConstructSpot = [number, number];

/**
 * Letters as an outline. A browser will not hand out the curves of a font, so the word is drawn large,
 * its edge is followed at sub-pixel precision, and the edge is written down again as straights and curves.
 */
export function constructLetters(text: string, font: string, aspect: number): ConstructShape | null {
  if (!text.trim()) return null;
  const long = 1100, w = aspect >= 1 ? long : long * aspect, h = aspect >= 1 ? long / aspect : long;
  const block = fitText(text.trim(), { font, tracking: -0.025, leading: 0.9, align: 'center' }, { width: w, height: h, max: 900 });
  const pad = Math.ceil(block.size * 0.25);
  const c = document.createElement('canvas');
  c.width = Math.ceil(block.width) + pad * 2;
  c.height = Math.ceil(block.height) + pad * 2;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size);
  for (const g of block.glyphs) ctx.fillText(g.ch, pad + g.x, pad + g.y);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const data = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const loops = trace({ data, width: c.width, height: c.height }, 0).filter((l) => l.area > 14).map((l) => constructEdge(l.points)).filter((l) => l.length > 1);
  return loops.length ? { loops, rule: 'nonzero' } : null;
}

const constructAway = (p: ConstructSpot, o: ConstructSpot, d: ConstructSpot) => (p[0] - o[0]) * d[1] - (p[1] - o[1]) * d[0];

/** One traced contour, about one point per pixel, to straights and curves. */
function constructEdge(raw: number[]): ConstructSeg[] {
  // Even steps first: marching squares leaves points anywhere from 0 to 1.4 px apart.
  const pts: ConstructSpot[] = [];
  let way = 0;
  const n0 = raw.length / 2;
  for (let i = 0; i < n0; i++) {
    const j = (i + 1) % n0, dx = raw[j * 2] - raw[i * 2], dy = raw[j * 2 + 1] - raw[i * 2 + 1], l = Math.hypot(dx, dy);
    for (; way < l; way += 1) pts.push([raw[i * 2] + (dx * way) / l, raw[i * 2 + 1] + (dy * way) / l]);
    way -= l;
  }
  const n = pts.length;
  if (n < 12) return [];
  const P = (i: number) => pts[((i % n) + n) % n];
  const lean = (a: ConstructSpot, b: ConstructSpot) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  /** How much the edge turns at i, looking `far` pixels both ways. */
  const bend = (i: number, far: number) => Math.abs(wrap(lean(P(i + 1), P(i + far)) - lean(P(i - far), P(i - 1))));
  const sharp = pts.map((_, i) => { const b = bend(i, 6); return b > 0.42 && b > bend(i, 14) * 0.72 ? b : 0; });
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sharp[i]) continue;
    let top = true;
    for (let k = -5; k <= 5 && top; k++) { const s = sharp[(i + k + n) % n]; if (s > sharp[i] || (s === sharp[i] && k < 0)) top = false; }
    if (top) corners.push(i);
  }
  const line = (a: number, b: number): [ConstructSpot, ConstructSpot] => {
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    const c = b - a + 1;
    for (let k = a; k <= b; k++) { mx += P(k)[0] / c; my += P(k)[1] / c; }
    for (let k = a; k <= b; k++) { const x = P(k)[0] - mx, y = P(k)[1] - my; xx += x * x; xy += x * y; yy += y * y; }
    let t = Math.atan2(2 * xy, xx - yy) / 2;
    const q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(t - q) < 0.6 / c) t = q; // level and upright are meant
    return [[mx, my], [Math.cos(t), Math.sin(t)]];
  };
  const straight = (a: number, b: number, slack: number) => {
    const [o, d] = line(a, b);
    for (let k = a; k <= b; k++) if (Math.abs(constructAway(P(k), o, d)) > slack) return false;
    return true;
  };

  /* Runs from corner to corner, each split into its straight stretches and what lies between them. */
  type Run = { a: number; b: number; line?: [ConstructSpot, ConstructSpot] };
  const runs: Run[] = [];
  const smooth = !corners.length;
  const stops = smooth ? [0] : corners;
  const split = (a: number, b: number, whole: boolean) => {
    const trim = whole ? 2 : 0;
    if (whole && b - a > 5 && straight(a + trim, b - trim, 0.3)) { runs.push({ a, b, line: line(a + trim, b - trim) }); return; }
    // The longest straight stretch in here.
    let best: Run | null = null, len = 26;
    for (let i = a + trim; i + len < b - trim; i += 5) {
      if (!straight(i, i + len, 0.16)) continue;
      let j = i + len;
      while (j + 6 <= b - trim && straight(i, j + 6, 0.16)) j += 6;
      if (j - i > len) { len = j - i; best = { a: i, b: j, line: line(i, j) }; }
    }
    if (!best) { if (b > a) runs.push({ a, b }); return; }
    const hit: Run = best;
    if (hit.a - a < 6 && whole) hit.a = a;
    if (b - hit.b < 6 && whole) hit.b = b;
    if (hit.a > a) split(a, hit.a, false);
    runs.push(hit);
    if (hit.b < b) split(hit.b, b, false);
  };
  stops.forEach((s, k) => split(s, k + 1 < stops.length ? stops[k + 1] : stops[0] + n, !smooth));

  /* Where two runs meet: on the crossing of two straights, otherwise on the straight that is there. */
  const foot = (p: ConstructSpot, [o, d]: [ConstructSpot, ConstructSpot]): ConstructSpot => { const s = (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1]; return [o[0] + d[0] * s, o[1] + d[1] * s]; };
  const joint = runs.map((r, i): ConstructSpot => {
    const before = runs[(i + runs.length - 1) % runs.length], at = P(r.a);
    if (r.line && before.line && before !== r) {
      const [o, d] = before.line, [q, e] = r.line, x = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(x) > 0.05) {
        const s = ((q[0] - o[0]) * e[1] - (q[1] - o[1]) * e[0]) / x;
        const m: ConstructSpot = [o[0] + d[0] * s, o[1] + d[1] * s];
        if (Math.hypot(m[0] - at[0], m[1] - at[1]) < 9) return m;
      }
    }
    return r.line ? foot(at, r.line) : before.line ? foot(at, before.line) : at;
  });

  const out: ConstructSeg[] = [];
  runs.forEach((r, i) => {
    const a = joint[i], b = joint[(i + 1) % runs.length];
    if (r.line) { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.01) out.push([...a, ...b]); return; }
    // A curve through a few averaged points: the grain of the tracing goes, the shape stays.
    const m = Math.max(2, Math.round((r.b - r.a) / 11)), knots: ConstructSpot[] = [a];
    for (let k = 1; k < m; k++) {
      const c = r.a + ((r.b - r.a) * k) / m, i0 = Math.round(c), reach = Math.min(3, i0 - r.a - 1, r.b - i0 - 1);
      let x = 0, y = 0;
      const w = Math.max(0, reach) * 2 + 1;
      for (let q = -Math.max(0, reach); q <= Math.max(0, reach); q++) { x += P(i0 + q)[0] / w; y += P(i0 + q)[1] / w; }
      knots.push([x, y]);
    }
    knots.push(b);
    const before = runs[(i + runs.length - 1) % runs.length], after = runs[(i + 1) % runs.length];
    /** Leaving or arriving along the straight next to it, when there is one. */
    const ends = (d: ConstructSpot | undefined, from: ConstructSpot, to: ConstructSpot): ConstructSpot => {
      const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (!d) return [to[0] - from[0], to[1] - from[1]];
      const s = d[0] * (to[0] - from[0]) + d[1] * (to[1] - from[1]) < 0 ? -l : l;
      return [d[0] * s, d[1] * s];
    };
    const cornerA = !smooth && corners.includes(((r.a % n) + n) % n), cornerB = !smooth && corners.includes(((r.b % n) + n) % n);
    const loop = smooth && runs.length === 1, last = knots.length - 1;
    const slope = (k: number): ConstructSpot => {
      if (k > 0 && k < last) return [(knots[k + 1][0] - knots[k - 1][0]) / 2, (knots[k + 1][1] - knots[k - 1][1]) / 2];
      if (loop) return [(knots[1][0] - knots[last - 1][0]) / 2, (knots[1][1] - knots[last - 1][1]) / 2];
      if (k === 0) {
        if (!cornerA) return ends(before.line?.[1], knots[0], knots[1]);
        return [2 * (knots[1][0] - a[0]) - (knots[2][0] - a[0]) / 2, 2 * (knots[1][1] - a[1]) - (knots[2][1] - a[1]) / 2];
      }
      if (!cornerB) return ends(after.line?.[1], knots[last - 1], knots[last]);
      return [2 * (b[0] - knots[last - 1][0]) - (b[0] - knots[last - 2][0]) / 2, 2 * (b[1] - knots[last - 1][1]) - (b[1] - knots[last - 2][1]) / 2];
    };
    for (let k = 0; k < last; k++) {
      const p = knots[k], q = knots[k + 1], s = slope(k), e = slope(k + 1);
      out.push([...p, p[0] + s[0] / 3, p[1] + s[1] / 3, q[0] - e[0] / 3, q[1] - e[1] / 3, ...q]);
    }
  });
  return out;
}
