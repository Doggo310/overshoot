/**
 * SVG path data, read into the two things an outline is made of: straight pieces and cubic curves.
 * Every other command (H V S Q T A) is one of these in disguise.
 */
export type ConstructSeg = number[]; // [x0, y0, x1, y1] or [x0, y0, ax, ay, bx, by, x1, y1]
export type ConstructMatrix = readonly [number, number, number, number, number, number];
export interface ConstructShape {
  /** Closed contours. */
  loops: ConstructSeg[][];
  rule: CanvasFillRule;
}

const constructSame: ConstructMatrix = [1, 0, 0, 1, 0, 0];
const constructTimes = (a: ConstructMatrix, b: ConstructMatrix): ConstructMatrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** Path data to contours. Stops at the first thing it cannot read, like a browser does. */
export function constructPath(d: string): ConstructSeg[][] {
  const loops: ConstructSeg[][] = [];
  let loop: ConstructSeg[] = [];
  let i = 0;
  let x = 0, y = 0, sx = 0, sy = 0; // the pen, and where this contour began
  let hx = 0, hy = 0; // the last handle, for S and T
  let last = '';
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const num = (): number => {
    skip();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i, i + 40));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  /** The flags of an arc may be written without any space after them. */
  const bit = (): number => { skip(); const c = d[i]; if (c !== '0' && c !== '1') return NaN; i++; return Number(c); };
  const line = (x1: number, y1: number) => {
    if (Math.hypot(x1 - x, y1 - y) > 1e-9) loop.push([x, y, x1, y1]);
    x = x1; y = y1;
  };
  const cubic = (ax: number, ay: number, bx: number, by: number, x1: number, y1: number) => {
    loop.push([x, y, ax, ay, bx, by, x1, y1]);
    x = x1; y = y1;
  };
  const shut = () => { line(sx, sy); if (loop.length) loops.push(loop); loop = []; x = sx; y = sy; };

  for (;;) {
    skip();
    if (i >= d.length) break;
    let c = d[i];
    if (/[a-zA-Z]/.test(c)) i++;
    else if (last && !/[zZ]/.test(last)) c = last === 'M' ? 'L' : last === 'm' ? 'l' : last; // repeated without its letter
    else break;
    if (!last && !/[mM]/.test(c)) break;
    const C = c.toUpperCase(), rel = c !== C;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { shut(); last = c; continue; }
    const want = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C];
    if (!want) break;
    const v: number[] = [];
    for (let k = 0; k < want; k++) v.push(C === 'A' && (k === 3 || k === 4) ? bit() : num());
    if (v.some((n) => !Number.isFinite(n))) break;
    const smoothC = /[cCsS]/.test(last), smoothQ = /[qQtT]/.test(last);
    if (C === 'M') { shut(); x = sx = v[0] + ox; y = sy = v[1] + oy; }
    else if (C === 'L') line(v[0] + ox, v[1] + oy);
    else if (C === 'H') line(v[0] + ox, y);
    else if (C === 'V') line(x, v[0] + oy);
    else if (C === 'C' || C === 'S') {
      const [ax, ay] = C === 'C' ? [v[0] + ox, v[1] + oy] : smoothC ? [2 * x - hx, 2 * y - hy] : [x, y];
      const k = C === 'C' ? 2 : 0;
      hx = v[k] + ox; hy = v[k + 1] + oy;
      cubic(ax, ay, hx, hy, v[k + 2] + ox, v[k + 3] + oy);
    } else if (C === 'Q' || C === 'T') {
      const [qx, qy] = C === 'Q' ? [v[0] + ox, v[1] + oy] : smoothQ ? [2 * x - hx, 2 * y - hy] : [x, y];
      const k = C === 'Q' ? 2 : 0, x1 = v[k] + ox, y1 = v[k + 1] + oy;
      hx = qx; hy = qy;
      cubic(x + (qx - x) * 2 / 3, y + (qy - y) * 2 / 3, x1 + (qx - x1) * 2 / 3, y1 + (qy - y1) * 2 / 3, x1, y1);
    } else constructArc(x, y, v, v[5] + ox, v[6] + oy, cubic, line);
    last = c;
  }
  shut();
  return loops;
}

/** An elliptical arc from its end points (SVG 1.1, F.6.5), in cubics of an eighth of a turn at most. */
function constructArc(
  x0: number, y0: number, v: number[], x1: number, y1: number,
  cubic: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => void, line: (x: number, y: number) => void,
) {
  let rx = Math.abs(v[0]), ry = Math.abs(v[1]);
  if (Math.hypot(x1 - x0, y1 - y0) < 1e-9) return;
  if (!rx || !ry) return line(x1, y1);
  const f = (v[2] * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f);
  const mx = (x0 - x1) / 2, my = (y0 - y1) / 2;
  const px = c * mx + s * my, py = -s * mx + c * my;
  const big = (px / rx) ** 2 + (py / ry) ** 2;
  if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
  const a = (rx * ry) ** 2, b = (rx * py) ** 2 + (ry * px) ** 2;
  const k = (v[3] === v[4] ? -1 : 1) * Math.sqrt(Math.max(0, (a - b) / b));
  const qx = (k * rx * py) / ry, qy = (-k * ry * px) / rx;
  const cx = c * qx - s * qy + (x0 + x1) / 2, cy = s * qx + c * qy + (y0 + y1) / 2;
  const from = Math.atan2((py - qy) / ry, (px - qx) / rx);
  let turn = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - from;
  if (v[4] && turn < 0) turn += Math.PI * 2;
  if (!v[4] && turn > 0) turn -= Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 4) - 1e-6)), h = (4 / 3) * Math.tan(turn / n / 4);
  const at = (ex: number, ey: number): [number, number] => [cx + c * rx * ex - s * ry * ey, cy + s * rx * ex + c * ry * ey];
  for (let i = 0; i < n; i++) {
    const p = from + (turn * i) / n, q = from + (turn * (i + 1)) / n;
    const end: [number, number] = i === n - 1 ? [x1, y1] : at(Math.cos(q), Math.sin(q));
    cubic(...at(Math.cos(p) - h * Math.sin(p), Math.sin(p) + h * Math.cos(p)), ...at(Math.cos(q) + h * Math.sin(q), Math.sin(q) - h * Math.cos(q)), ...end);
  }
}

function constructTransform(s: string | null): ConstructMatrix {
  let m: ConstructMatrix = constructSame;
  for (const [, name, inner] of (s ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = (inner.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    const a = ((v[0] ?? 0) * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a);
    if (name === 'matrix' && v.length === 6) m = constructTimes(m, v as unknown as ConstructMatrix);
    else if (name === 'translate') m = constructTimes(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    else if (name === 'scale') m = constructTimes(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    else if (name === 'rotate') { const x = v[1] ?? 0, y = v[2] ?? 0; m = constructTimes(m, [c, t, -t, c, x - c * x + t * y, y - t * x - c * y]); }
    else if (name === 'skewX') m = constructTimes(m, [1, 0, Math.tan(a), 1, 0, 0]);
    else if (name === 'skewY') m = constructTimes(m, [1, Math.tan(a), 0, 1, 0, 0]);
  }
  return m;
}

/** Path data, or a small SVG file with its shapes and transforms. Null when there is nothing to fill. */
export function constructRead(source: string): ConstructShape | null {
  const s = source.trim();
  if (!s.startsWith('<')) {
    const loops = constructPath(s);
    return loops.length ? { loops, rule: 'nonzero' } : null;
  }
  const root = new DOMParser().parseFromString(s, 'image/svg+xml').documentElement;
  if (root.querySelector('parsererror') || root.nodeName === 'parsererror') return null;
  const loops: ConstructSeg[][] = [];
  let rule: CanvasFillRule = 'nonzero';
  const own = (e: Element, name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(e.getAttribute('style') ?? '')?.[1].trim() ?? e.getAttribute(name);
  const walk = (e: Element, up: ConstructMatrix, upFill: string | null, upRule: string | null) => {
    if (/^(defs|clipPath|mask|symbol|pattern|title|desc|style|metadata)$/.test(e.localName)) return;
    const m = constructTimes(up, constructTransform(e.getAttribute('transform')));
    const fill = own(e, 'fill') ?? upFill, how = own(e, 'fill-rule') ?? upRule;
    const n = (k: string) => parseFloat(e.getAttribute(k) ?? '0') || 0;
    const oval = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`;
    let d = '';
    if (e.localName === 'path') d = e.getAttribute('d') ?? '';
    else if (e.localName === 'circle') d = oval(n('cx'), n('cy'), n('r'), n('r'));
    else if (e.localName === 'ellipse') d = oval(n('cx'), n('cy'), n('rx'), n('ry'));
    else if (e.localName === 'polygon' || e.localName === 'polyline') d = `M${e.getAttribute('points') ?? ''}Z`;
    else if (e.localName === 'rect') {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height');
      const rx = Math.min(w / 2, n('rx') || n('ry')), ry = Math.min(h / 2, n('ry') || n('rx'));
      d = rx ? `M${x + rx} ${y}H${x + w - rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}V${y + h - ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}H${x + rx}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}V${y + ry}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`;
    }
    if (d && fill !== 'none') {
      if (how === 'evenodd') rule = 'evenodd';
      for (const l of constructPath(d)) loops.push(l.map((g) => g.map((_, k) => (k & 1 ? m[1] * g[k - 1] + m[3] * g[k] + m[5] : m[0] * g[k] + m[2] * g[k + 1] + m[4]))));
    }
    for (const c of Array.from(e.children)) walk(c, m, fill, how);
  };
  walk(root, constructSame, null, null);
  return loops.length ? { loops, rule } : null;
}

/** Move and scale the ink so that its longer side is 1 and its middle lies at 0, 0. */
export function constructFit({ loops, rule }: ConstructShape): { shape: ConstructShape; width: number; height: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const loop of loops) for (const g of loop) {
    see(g[0], g[1]);
    if (g.length === 4) continue;
    for (const k of [0, 1]) {
      // Where the curve turns round in x, and in y.
      const a = g[k + 6] - 3 * g[k + 4] + 3 * g[k + 2] - g[k], b = 2 * (g[k + 4] - 2 * g[k + 2] + g[k]), c = g[k + 2] - g[k];
      const q = Math.sqrt(Math.max(0, b * b - 4 * a * c));
      for (const u of Math.abs(a) < 1e-12 ? [-c / b] : [(-b + q) / (2 * a), (-b - q) / (2 * a)]) {
        if (!(u > 0 && u < 1)) continue;
        const v = 1 - u, at = (j: number) => v * v * v * g[j] + 3 * v * v * u * g[j + 2] + 3 * v * u * u * g[j + 4] + u * u * u * g[j + 6];
        see(at(0), at(1));
      }
    }
  }
  const long = Math.max(x1 - x0, y1 - y0);
  if (!(long > 1e-9) || !(Math.min(x1 - x0, y1 - y0) > 1e-9)) return null;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return {
    shape: { rule, loops: loops.map((l) => l.map((g) => g.map((v, k) => (v - (k & 1 ? my : mx)) / long))) },
    width: (x1 - x0) / long, height: (y1 - y0) / long,
  };
}

/** Points along one piece, both ends included. */
export function constructSample(g: ConstructSeg, n: number): [number, number][] {
  if (g.length === 4) return Array.from({ length: n + 1 }, (_, i) => [g[0] + ((g[2] - g[0]) * i) / n, g[1] + ((g[3] - g[1]) * i) / n]);
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n, v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, e = u * u * u;
    return [a * g[0] + b * g[2] + c * g[4] + e * g[6], a * g[1] + b * g[3] + c * g[5] + e * g[7]];
  });
}

export function constructTrace(ctx: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(...v: [number, number, number, number, number, number]): void; closePath(): void }, { loops }: ConstructShape) {
  for (const l of loops) {
    ctx.moveTo(l[0][0], l[0][1]);
    for (const g of l) g.length === 4 ? ctx.lineTo(g[2], g[3]) : ctx.bezierCurveTo(g[2], g[3], g[4], g[5], g[6], g[7]);
    ctx.closePath();
  }
}
