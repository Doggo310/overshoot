import { clamp, distanceField, fontAt, graphemes, hash, isCjk, layoutText, measurer, mix, smooth, stream } from '../../core';

/** A field over the plate: how far each point swings, signed, on a grid that covers the whole plate. */
export interface HumField {
  w: Float32Array;
  /** Half waves per unit: high notes throw short and often, low notes far. */
  k: number;
}

export interface HumPlate {
  /** Half the size of the plate; the half height is always 1. */
  hx: number;
  hy: number;
  round: boolean;
  /** Radius of the corners. */
  corner: number;
  /** Nodes of the field grids. */
  nx: number;
  ny: number;
  /** The figures in the order they are played, each as the two halves of its pair, and the word at the end. */
  modes: { a: HumField; b: HumField; turn: number }[];
  word: HumField;
  /** How high the sand is meant to stand in every cell of the word: a ridge along each stroke. */
  heap: Uint8Array;
  /** Diameter of a grain, and the cells it may occupy: one grain each on every layer. */
  grain: number;
  cx: number;
  cy: number;
  /** Where the sand lies at the start: x, y, layer for every grain. */
  strewn: Float32Array;
  count: number;
  /** How many layers deep the word is when all the sand lies in it. */
  layers: number;
}

export interface HumSet { text: string; font: string; shape: 'square' | 'round'; grains: number; coarse: number; high: number; seed: number }

/** Ways of breaking a text into lines. A word that is much too long for the plate is not broken, only set smaller. */
function humBreaks(said: string, tall: boolean): string[] {
  const t = said.trim();
  if (!t || /\n/.test(t)) return [t];
  const out = [t], parts = /\s/.test(t) ? t.split(/\s+/) : [...t].some(isCjk) || (tall && t.length > 9) ? graphemes(t) : [t];
  const glue = /\s/.test(t) ? ' ' : '';
  for (let rows = 2; rows <= Math.min(6, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines.join('\n'));
  }
  return out;
}

interface HumSetting { block: ReturnType<typeof layoutText>; lines: { k: number; x: number; y: number; w: number; h: number; dx: number; dy: number }[]; w: number; h: number }
/** Lines of nearly the same length are set to the same measure, as on a poster; others are centred. */
function humSetLines(said: string, font: string): HumSetting | null {
  const block = layoutText(said, { font, size: 100, tracking: 0.012, align: 'left' }), pen = measurer(font, 100);
  const lines = block.lines.map((_, n) => {
    let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
    for (const g of block.glyphs) if (g.line === n) {
      const m = pen.measureText(g.ch);
      l = Math.min(l, g.x - m.actualBoundingBoxLeft); r = Math.max(r, g.x + m.actualBoundingBoxRight);
      t = Math.min(t, g.y - m.actualBoundingBoxAscent); b = Math.max(b, g.y + m.actualBoundingBoxDescent);
    }
    return { k: 1, x: l, y: t, w: r - l, h: b - t, dx: 0, dy: 0 };
  });
  const real = lines.filter((q) => q.w > 0 && q.h > 0);
  if (!real.length) return null;
  const w = Math.max(...real.map((q) => q.w)), even = real.length > 1 && Math.min(...real.map((q) => q.w)) > w * 0.6;
  let y = 0, h = 0;
  for (const q of lines) {
    if (!(q.w > 0 && q.h > 0)) { y += 40; continue; }
    q.k = even ? w / q.w : 1; q.dx = (w - q.w * q.k) / 2; q.dy = y;
    h = y + q.h * q.k; y = h + 13;
  }
  return { block, lines, w, h };
}

/** The most a gap between two letters may grow, in hundredths of the type size. */
const HUM_OPEN = 9;
/** Distance to the word in plate units, negative inside; null when there is nothing to write. */
function humWord(p: { hx: number; hy: number; nx: number; ny: number; round: boolean }, text: string, font: string): { sd: Float32Array; ink: number } | null {
  const px = (p.nx - 1) / (2 * p.hx);
  let best: { s: number; set: HumSetting } | null = null;
  for (const said of humBreaks(text, p.hy > p.hx * 1.1)) {
    const set = said ? humSetLines(said, font) : null;
    if (!set) continue;
    // Inside a circle the corners of the block have to fit; on a square only its sides.
    const s = p.round ? 1.84 / Math.hypot(set.w, set.h) : Math.min((2 * p.hx * 0.88) / set.w, (2 * p.hy * 0.88) / set.h);
    if (!best || s > best.s * 1.04) best = { s, set };
  }
  if (!best) return null;
  const c = document.createElement('canvas');
  c.width = p.nx; c.height = p.ny;
  const ctx = c.getContext('2d', { willReadFrequently: true })!, { set } = best, k = best.s * px;
  /* where the height is what limits the size, the letters open up to take the width */
  const many = set.lines.map((_, n) => set.block.glyphs.reduce((a, g) => a + Number(g.line === n), 0)), gaps = Math.min(...many.map((n, i) => (set.lines[i].w > 0 ? (n - 1) * set.lines[i].k : 1e9)));
  const wider = p.round || gaps < 1 || gaps > 1e8 ? 0 : clamp((2 * p.hx * 0.88) / best.s - set.w, 0, gaps * HUM_OPEN), seen = set.lines.map(() => 0);
  for (const g of set.block.glyphs) {
    const q = set.lines[g.line], n = many[g.line], out = (q.k * q.w > set.w * 0.98 ? wider / Math.max(1, n - 1) : (wider * q.k * q.w) / set.w / Math.max(1, n - 1)) * (seen[g.line]++ - (n - 1) / 2);
    ctx.font = fontAt(font, 100 * k * q.k);
    ctx.fillText(g.ch, p.nx / 2 + (q.dx + (g.x - q.x) * q.k - set.w / 2 + out) * k, p.ny / 2 + (q.dy + (g.y - q.y) * q.k - set.h / 2) * k);
  }
  const rgba = ctx.getImageData(0, 0, p.nx, p.ny).data, data = new Uint8ClampedArray(p.nx * p.ny);
  let ink = 0;
  // Rows run upwards on the plate and downwards on a canvas.
  for (let y = 0; y < p.ny; y++) for (let x = 0; x < p.nx; x++) { const a = rgba[((p.ny - 1 - y) * p.nx + x) * 4 + 3]; data[y * p.nx + x] = a; ink += a / 255; }
  if (!ink) return null;
  const sd = distanceField({ data, width: p.nx, height: p.ny });
  for (let i = 0; i < sd.length; i++) sd[i] /= px;
  return { sd, ink: ink / (px * px) };
}

/**
 * How loud the last figure is away from the word, 0..1: such that sand running down its slope, from an even spread,
 * fills every letter to the same depth. That is a Poisson equation: sand to spare outside, sand wanted inside.
 */
function humShare(p: { nx: number; ny: number; round: boolean }, sd: Float32Array): Float32Array {
  const q = 5, w = Math.floor((p.nx - 1) / q) + 1, h = Math.floor((p.ny - 1) / q) + 1, need = new Float32Array(w * h), on = new Uint8Array(w * h), u = new Float32Array(w * h);
  let all = 0, ink = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    on[i] = p.round && Math.hypot((x / (w - 1)) * 2 - 1, (y / (h - 1)) * 2 - 1) > 1 ? 0 : 1;
    if (!on[i]) continue;
    const n = Math.min(p.ny - 1, y * q) * p.nx + Math.min(p.nx - 1, x * q);
    all++;
    need[i] = smooth(0.012, -0.012, sd[n]);
    ink += need[i];
  }
  for (let i = 0; i < need.length; i++) need[i] = 1 - (need[i] * all) / Math.max(1e-3, ink);
  for (let k = 0; k < 260; k++) for (let y = 0; y < h; y++) for (let x = (y + k) & 1, i = y * w + x; x < w; x += 2, i += 2) {
    if (!on[i]) continue;
    let s = 0, c = 0;
    if (x > 0 && on[i - 1]) { s += u[i - 1]; c++; }
    if (x < w - 1 && on[i + 1]) { s += u[i + 1]; c++; }
    if (y > 0 && on[i - w]) { s += u[i - w]; c++; }
    if (y < h - 1 && on[i + w]) { s += u[i + w]; c++; }
    if (c) u[i] += 1.88 * ((s + need[i]) / c - u[i]);
  }
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < u.length; i++) if (on[i]) { lo = Math.min(lo, u[i]); hi = Math.max(hi, u[i]); }
  const out = new Float32Array(p.nx * p.ny);
  for (let y = 0, i = 0; y < p.ny; y++) for (let x = 0; x < p.nx; x++, i++) {
    const a = Math.min(w - 2, Math.floor(x / q)), b = Math.min(h - 2, Math.floor(y / q)), s = Math.min(1, x / q - a), t = Math.min(1, y / q - b), n = b * w + a;
    out[i] = clamp(((u[n] * (1 - s) + u[n + 1] * s) * (1 - t) + (u[n + w] * (1 - s) + u[n + w + 1] * s) * t - lo) / (hi - lo || 1));
  }
  return out;
}

/** The ridge a letter is heaped to, in whole grains: one or two at the foot, the rest towards the middle of the stroke. */
function humHeap(p: { hx: number; hy: number; nx: number; ny: number }, sd: Float32Array, grain: number, cx: number, cy: number, layers: number): Uint8Array {
  const out = new Uint8Array(cx * cy), up = new Float32Array(cx * cy), foot = Math.max(1, layers * 0.62);
  let sum = 0, n = 0;
  for (let y = 0, i = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) {
    const d = -sd[Math.min(p.ny - 1, Math.round((((y + 0.5) * grain) / (2 * p.hy)) * (p.ny - 1))) * p.nx + Math.min(p.nx - 1, Math.round((((x + 0.5) * grain) / (2 * p.hx)) * (p.nx - 1)))];
    if (d <= 0) continue;
    up[i] = 0.02 + 0.13 * (1 - Math.exp(-d / 0.09)); sum += up[i]; n++;
  }
  const k = Math.max(0, layers - foot) * (n / Math.max(1e-3, sum));
  for (let y = 0, i = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) if (up[i]) out[i] = Math.min(200, Math.floor(foot + up[i] * k + ((52.9829189 * ((x * 0.06711056 + y * 0.00583715) % 1)) % 1)));
  return out;
}

const humBessel = (n: number, x: number) => {
  let s = 0;
  for (let i = 0; i < 48; i++) { const q = ((i + 0.5) / 48) * Math.PI; s += Math.cos(n * q - x * Math.sin(q)); }
  return s / 48;
};
/** Wave number of the figure with n diameters and s circles whose rim swings freely. */
function humRim(n: number, s: number) {
  let seen = -1, was = humBessel(n, 0.35);
  let up = true;
  for (let x = 0.4; x < 40; x += 0.05) {
    const v = humBessel(n, x);
    if ((v < was) === up) { up = !up; if (++seen === s) return x - 0.05; }
    was = v;
  }
  return 20;
}

export function humPlate(width: number, height: number, o: HumSet): HumPlate {
  const round = o.shape === 'round', aspect = round ? 1 : clamp(width / height, 0.72, 1.6) ** 0.92;
  const hx = Math.max(1, aspect), hy = Math.max(1, 1 / aspect);
  const res = 150, nx = Math.round(2 * hx * res) + 1, ny = Math.round(2 * hy * res) + 1;
  const base = { hx, hy, nx, ny, round };
  const X = Float32Array.from({ length: nx }, (_, i) => (i / (nx - 1)) * 2 - 1), Y = Float32Array.from({ length: ny }, (_, i) => (i / (ny - 1)) * 2 - 1);

  const level = (w: Float32Array) => { let m = 0; for (const v of w) m = Math.max(m, Math.abs(v)); for (let i = 0; i < w.length; i++) w[i] /= m; return w; };
  /** A free square plate: the same pair of waves along either side; the corners swing. */
  const square = (m: number, n: number, turn: number) => {
    const wave = (k: number, at: Float32Array) => at.map((v) => Math.cos((k * Math.PI * (v + 1)) / 2));
    const mx = wave(m, X), n_x = wave(n, X), my = wave(m, Y), n_y = wave(n, Y), a = new Float32Array(nx * ny), b = new Float32Array(nx * ny);
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { a[i] = mx[x] * n_y[y]; b[i] = n_x[x] * my[y]; }
    const k = (Math.hypot(m, n) * Math.PI) / 2;
    return { a: { w: a, k }, b: { w: b, k }, turn };
  };
  /** A free disc: n diameters and s circles; the pair is the same figure turned by a quarter of its period. */
  const disc = (n: number, s: number, turn: number) => {
    const k = humRim(n, s), radial = Float32Array.from({ length: 402 }, (_, i) => humBessel(n, (k * i) / 280)), a = new Float32Array(nx * ny), b = new Float32Array(nx * ny);
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      const r = Math.hypot(X[x], Y[y]) * 280, j = Math.min(400, Math.floor(r)), v = radial[j] + (radial[j + 1] - radial[j]) * (r - j), q = Math.atan2(Y[y], X[x]) * n;
      a[i] = v * Math.cos(q); b[i] = v * Math.sin(q);
    }
    level(a); level(b);
    return { a: { w: a, k }, b: { w: b, k }, turn };
  };
  const up = Math.round(o.high), D = Math.PI / 4;
  const modes = round
    ? [disc(2 + (up >> 1), 1, 0.4), disc(4 + (up >> 1), 1 + (up >> 1), 0), disc(6 + up, 2 + (up >> 1), 0.2), disc(5 + up, 4, 0)]
    : [square(1 + (up >> 1), 3 + up, -D), square(3 + up, 5 + up, D), square(4 + up, 7 + up, -D), square(5 + up, 9 + up, D)];

  /* The last figure is one no plate has: still inside the letters, and louder the further from them. */
  const letters = humWord(base, o.text, o.font);
  const word = new Float32Array(nx * ny);
  if (letters) {
    const way = humShare(base, letters.sd);
    /* quietest along the middle of a stroke, so that sand creeps there; and no hard border at its foot */
    for (let i = 0; i < word.length; i++) { const d = letters.sd[i]; word[i] = d < 0 ? 0.045 + 0.028 * Math.max(-1, d / 0.06) : mix(0.045, 0.2 + 0.7 * way[i] + 0.1 * Math.min(1, d / 0.04), smooth(-0.004, 0.02, d)); }
  }

  const count = Math.round(o.grains), area = round ? Math.PI : 4 * hx * hy;
  const cover = letters ? clamp((letters.ink / area) * 1.9, 0.2, 0.6) : 0.3;
  const grain = Math.sqrt((area * cover) / count) * o.coarse;
  const cx = Math.ceil((2 * hx) / grain), cy = Math.ceil((2 * hy) / grain), corner = 0.05;

  const layers = letters ? Math.max(1, (count * grain * grain) / letters.ink) : 1e9;
  const heap = letters ? humHeap(base, letters.sd, grain, cx, cy, layers) : new Uint8Array(0);

  /* Strewn by hand from the left: thick where it was poured, thin where it was flung, one grain to a place. */
  const strewn = new Float32Array(count * 3), next = stream(o.seed * 131 + 7), taken = new Uint8Array(cx * cy);
  const lump = (x: number, y: number, s: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), h = (a: number, b: number) => hash(a + 40, b + 40, s + o.seed);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  const gw = 96, gh = 96, poured = new Float32Array(gw * gh);
  for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
    const X0 = ((x / (gw - 1)) * 2 - 1) * hx, Y0 = ((y / (gh - 1)) * 2 - 1) * hy, c = X0 * 0.8 + Y0 * 0.6, s = Y0 * 0.8 - X0 * 0.6;
    poured[i] = 0.02 + 1.3 * lump(c * 1.3 + 9, s * 3.4 + 3, 1) ** 3 + 0.5 * lump(c * 4, s * 11, 2) ** 4;
  }
  for (let i = 0; i < count; i++) {
    for (let tries = 0; ; tries++) {
      const x = (next() * 2 - 1) * (hx - 0.03), y = (next() * 2 - 1) * (hy - 0.03), roll = next();
      if (round && Math.hypot(x, y) > 0.97) continue;
      const thick = poured[Math.floor((y / hy * 0.5 + 0.5) * gh) * gw + Math.floor((x / hx * 0.5 + 0.5) * gw)];
      if (roll > thick && tries < 60) continue;
      const cell = Math.floor((y + hy) / grain) * cx + Math.floor((x + hx) / grain);
      if (taken[cell] > (tries > 40 ? 2 : 0)) continue;
      strewn[i * 3] = x; strewn[i * 3 + 1] = y; strewn[i * 3 + 2] = taken[cell]++;
      break;
    }
  }
  return { ...base, corner, modes, word: letters ? { w: word, k: 7 } : { w: new Float32Array(0), k: 0 }, heap, grain, cx, cy, strewn, count, layers };
}
