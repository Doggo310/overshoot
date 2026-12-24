import { stream } from '../../core';

type LithoPoint = [number, number];
export interface LithoShards {
  /** Two triangles around every bit of crack, for the distance pass. */
  at: Float32Array;
  ends: Float32Array;
  /** One colour per piece: which way it leans in red and green, blue = it is gone. */
  map: HTMLCanvasElement;
}

/** Half the width of the band around a crack in which its distance is known. */
const BAND = 1 / 16;

/**
 * Breaks a plate of half size w x h. Three cracks run from the blow to the rim, every later one runs across the
 * largest piece and stops at the cracks that were there before it, which is how one reads the order of a break.
 */
export function lithoShards(w: number, h: number, pieces: number, seed: number, round: boolean): LithoShards {
  const next = stream(seed * 13 + 5);
  const lines: LithoPoint[][] = [];
  const area = (p: LithoPoint[]) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0) / 2);
  /** A crack from a to b that wanders, and straightens out where it arrives. */
  const wander = (a: LithoPoint, b: LithoPoint): LithoPoint[] => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), n = Math.max(3, Math.round(len / 0.06));
    const bow = (next() - 0.5) * 0.16, f1 = next() * 6.3, f2 = next() * 6.3, k = 0.018;
    return Array.from({ length: n + 1 }, (_, i): LithoPoint => {
      const u = i / n, calm = Math.sin(Math.PI * u);
      const off = len * (bow * calm + calm * k * (Math.sin(u * 7 + f1) + 0.6 * Math.sin(u * 17 + f2))) + (i && i < n ? (next() - 0.5) * 0.012 : 0);
      return [a[0] + dx * u - (dy / len) * off, a[1] + dy * u + (dx / len) * off];
    });
  };
  const rim: LithoPoint[] = round
    ? Array.from({ length: 48 }, (_, i): LithoPoint => [w * 1.01 * Math.cos((i / 48) * 2 * Math.PI), h * 1.01 * Math.sin((i / 48) * 2 * Math.PI)])
    : [[-w, -h], [0, -h], [w, -h], [w, 0], [w, h], [0, h], [-w, h], [-w, 0]];
  /** Where a ray first leaves a polygon: which side, and the point. */
  const leave = (poly: LithoPoint[], o: LithoPoint, dx: number, dy: number): { side: number; p: LithoPoint } | null => {
    let best = Infinity, side = -1;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax, ey = by - ay, det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) continue;
      const s = ((ax - o[0]) * ey - (ay - o[1]) * ex) / det, u = ((ax - o[0]) * dy - (ay - o[1]) * dx) / det;
      if (s > 1e-5 && u >= 0 && u <= 1 && s < best) { best = s; side = i; }
    }
    return side < 0 ? null : { side, p: [o[0] + dx * best, o[1] + dy * best] };
  };
  /** The corners passed on the way round from one side to another. */
  const walk = (poly: LithoPoint[], from: number, to: number) => {
    const out: LithoPoint[] = [];
    for (let i = from; i !== to; i = (i + 1) % poly.length) out.push(poly[(i + 1) % poly.length]);
    return out;
  };

  let parts: LithoPoint[][] = [rim];
  if (pieces >= 2) {
    const blow: LithoPoint = [w * (0.12 + 0.3 * next()) * (next() < 0.5 ? -1 : 1), h * (0.1 + 0.25 * next())];
    const rays = pieces === 2 ? 2 : 3, turn = next() * 6.3;
    const hits = Array.from({ length: rays }, (_, i) => {
      const a = turn + ((i + (next() - 0.5) * 0.4) / rays) * 2 * Math.PI;
      return leave(rim, blow, Math.cos(a), Math.sin(a))!;
    });
    const arms = hits.map((q) => wander(blow, q.p));
    lines.push(...arms);
    parts = hits.map((q, i) => {
      const j = (i + 1) % rays, r = hits[j];
      // From the blow along one arm, round the rim, back along the next one.
      const wrap = q.side === r.side && Math.hypot(q.p[0] - r.p[0], q.p[1] - r.p[1]) > w ? walk(rim, q.side, (r.side + rim.length - 1) % rim.length).concat([rim[r.side]]) : walk(rim, q.side, r.side);
      return [...arms[i], ...wrap, ...arms[j].slice(1).reverse()];
    });
  }
  for (let guard = 0; parts.length < pieces && guard < 60; guard++) {
    parts.sort((a, b) => area(b) - area(a));
    const poly = parts[0];
    const c: LithoPoint = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length] as LithoPoint, [0, 0] as LithoPoint);
    // Across the narrow way, more or less.
    let long = 0;
    for (const p of poly) if (Math.hypot(p[0] - c[0], p[1] - c[1]) > Math.hypot(poly[long][0] - c[0], poly[long][1] - c[1])) long = poly.indexOf(p);
    const f = Math.atan2(poly[long][1] - c[1], poly[long][0] - c[0]) + Math.PI / 2 + (next() - 0.5) * 0.9;
    const a = leave(poly, c, Math.cos(f), Math.sin(f)), b = leave(poly, c, -Math.cos(f), -Math.sin(f));
    if (!a || !b || a.side === b.side) continue;
    const cut = wander(a.p, b.p);
    const one = [...cut, ...walk(poly, b.side, a.side)], two = [...cut.slice().reverse(), ...walk(poly, a.side, b.side)];
    if (Math.min(area(one), area(two)) < area(poly) * 0.12) continue;
    lines.push(cut);
    parts.splice(0, 1, one, two);
  }

  const map = document.createElement('canvas');
  const px = 700 / Math.max(w, h) / 2;
  map.width = Math.round(w * 2 * px);
  map.height = Math.round(h * 2 * px);
  const ctx = map.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,0)';
  ctx.fillRect(0, 0, map.width, map.height);
  parts.sort((a, b) => area(a) - area(b));
  // One piece never turned up. Not the smallest: that would look like a mistake.
  const lost = pieces >= 5 ? 1 : -1;
  parts.forEach((poly, i) => {
    ctx.fillStyle = ctx.strokeStyle = `rgb(${Math.round(255 * next())},${Math.round(255 * next())},${i === lost ? 255 : 0})`;
    ctx.beginPath();
    poly.forEach(([x, y]) => ctx.lineTo((x + w) * px, (h - y) * px));
    ctx.closePath();
    ctx.fill();
  });

  const at: number[] = [], ends: number[] = [];
  for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = ((b[0] - a[0]) / l) * BAND, uy = ((b[1] - a[1]) / l) * BAND;
    const q: LithoPoint[] = [[a[0] - ux - uy, a[1] - uy + ux], [a[0] - ux + uy, a[1] - uy - ux], [b[0] + ux - uy, b[1] + uy + ux], [b[0] + ux + uy, b[1] + uy - ux]];
    for (const k of [0, 1, 2, 2, 1, 3]) { at.push(...q[k]); ends.push(...a, ...b); }
  }
  return { at: new Float32Array(at), ends: new Float32Array(ends), map };
}
