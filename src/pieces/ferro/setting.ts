import { clamp, distanceField, graphemes, hash, isCjk, measurer, rasterize, smooth } from '../../core';

/** Slope of a drop's side: height squared grows by this much per unit of width squared. */
const FERRO_ROUND = 1.7;
/** How far gravity lets a drop stand up before it flattens into a puddle, in stage units. */
const FERRO_PUDDLE = 0.092;

const ferroSpan = (x: number, y: number) => Math.sqrt(x * x + y * y);

export interface FerroSet { text: string; font: string; spacing: number; swell: number; seed: number; lift: number }

/** Everything that depends on the word and the stage: shapes, and the places where liquid and cones belong. */
export interface FerroPlate {
  /** Stage in units (its area is always 1.6), and the ground the maps cover. */
  wide: number;
  tall: number;
  sx: number;
  sy: number;
  /** Fine maps: height squared of the resting word and of the resting drop, each counted down from its own largest value, so that 16 bits are finest where the liquid is a level mirror. */
  fx: number;
  fy: number;
  shapes: Float32Array;
  /** Largest value in each, and in both. */
  crests: [number, number];
  peak: number;
  /** Grid the liquid is gathered on. */
  nx: number;
  ny: number;
  cell: number;
  /** Middle of the drop. */
  drop: [number, number];
  radius: number;
  /** Distance between two particles of liquid; where each belongs in the word, and when the magnet passes there. */
  grain: number;
  home: Float32Array;
  turn: Float32Array;
  /** The same for the cones, with the strength of the field at each place. */
  pitch: number;
  cone: Float32Array;
  coneTurn: Float32Array;
  coneField: Float32Array;
  /** The way the magnet takes while it writes. */
  path: [number, number][];
  glyphs: number;
}

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function ferroBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const dense = isCjk(given[0].replace(/\s/g, '')[0]) || !/\s/.test(given[0]);
  const free = dense && ([...given[0]].some(isCjk) || tall);
  const parts = free ? graphemes(given[0]).filter((c) => c.trim()) : given[0].split(/\s+/);
  const out: string[][] = [];
  const glue = free ? '' : ' ';
  for (let rows = 1; rows <= Math.min(8, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

/**
 * The shape liquid takes on a contour it may not leave: surface tension against gravity, solved on the grid.
 * The result is height squared, which crosses the contour as a straight line, so the wall of the drop can stand upright.
 */
function ferroSwell(sd: Float32Array, w: number, h: number, texel: number, load: number, puddle: number): Float32Array {
  const levels: { sd: Float32Array; w: number; h: number; e: number }[] = [{ sd, w, h, e: texel }];
  while (levels.length < 4) {
    const a = levels[levels.length - 1], W = a.w >> 1, H = a.h >> 1, d = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const n = j * 2 * a.w + i * 2; d[j * W + i] = (a.sd[n] + a.sd[n + 1] + a.sd[n + a.w] + a.sd[n + a.w + 1]) / 8; }
    levels.push({ sd: d, w: W, h: H, e: a.e * 2 });
  }
  let u = new Float32Array(0), pw = 0, ph = 0;
  for (let l = levels.length - 1; l >= 0; l--) {
    const { sd: d, w: W, h: H, e } = levels[l], next = new Float32Array(W * H);
    if (pw) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (d[j * W + i] >= 0) continue;
      const x = clamp(i / 2 - 0.25, 0, pw - 1.01), y = clamp(j / 2 - 0.25, 0, ph - 1.01), a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, n = b * pw + a;
      next[j * W + i] = (u[n] * (1 - s) + u[n + 1] * s) * (1 - t) + (u[n + pw] * (1 - s) + u[n + pw + 1] * s) * t;
    }
    const open: number[] = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) if (d[j * W + i] < 0) open.push(j * W + i);
    /* The contour runs between the nodes. Those just outside it hold what a straight slope through nought would give them. */
    const outside: number[] = [], inside: number[] = [];
    if (l < 2) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const n = j * W + i;
      if (d[n] < 0 || d[n] > 1.5) continue;
      let deep = n;
      for (const m of [n - 1, n + 1, n - W, n + W]) if (d[m] < d[deep]) deep = m;
      if (d[deep] < 0) { outside.push(n); inside.push(deep); }
    }
    const push = load * e * e, keep = 1 / (4 + (e * e) / (puddle * puddle));
    const rounds = l === 3 ? 90 : l === 2 ? 30 : l === 1 ? 16 : 9;
    for (let k = 0; k < rounds; k++) {
      const over = k < rounds - 2 ? 1.6 : 1;
      for (let m = 0; m < open.length; m++) { const n = open[m]; next[n] += over * ((next[n - 1] + next[n + 1] + next[n - W] + next[n + W] + push) * keep - next[n]); }
      for (let m = 0; m < outside.length; m++) next[outside[m]] = (-d[outside[m]] * next[inside[m]]) / Math.max(0.6, -d[inside[m]]);
    }
    u = next; pw = W; ph = H;
  }
  /* Near the contour the grid knows only steps; there the slope is carried out from a little further in. */
  const slope = new Float32Array(w * h).fill(-1), band = 3;
  let front: number[] = [];
  for (let n = 0; n < sd.length; n++) if (sd[n] < -band) slope[n] = u[n] / -sd[n];
  for (let n = w; n < sd.length - w; n++) if (slope[n] < 0 && (slope[n - 1] >= 0 || slope[n + 1] >= 0 || slope[n - w] >= 0 || slope[n + w] >= 0)) front.push(n);
  for (let k = 0; k < 16 && front.length; k++) {
    const next: number[] = [], got: number[] = [];
    for (const n of front) {
      let s = 0, c = 0;
      for (const m of [n - 1, n + 1, n - w, n + w, n - w - 1, n - w + 1, n + w - 1, n + w + 1]) if (slope[m] >= 0) { s += slope[m]; c++; }
      got.push(c ? s / c : 0);
    }
    front.forEach((n, i) => { slope[n] = got[i]; });
    for (const n of front) for (const m of [n - 1, n + 1, n - w, n + w]) if (m > w && m < sd.length - w && slope[m] < 0) { slope[m] = -2; next.push(m); }
    front = [...new Set(next)];
    for (const n of front) slope[n] = -1;
  }
  /* a slope read off a staircase has steps of its own: iron them out along the edge */
  const some = new Float32Array(w * h), sum = new Float32Array(w * h);
  for (let n = 0; n < sd.length; n++) if (slope[n] >= 0 && sd[n] > -9) { some[n] = 1; sum[n] = slope[n]; }
  blurFerro(some, w, h, 4);
  blurFerro(sum, w, h, 4);
  for (let n = 0; n < sd.length; n++) if (slope[n] >= 0 && sd[n] > -9 && some[n] > 0) slope[n] = sum[n] / some[n];
  let top = 0;
  for (let n = 0; n < sd.length; n++) if (u[n] > top) top = u[n];
  for (let n = 0; n < sd.length; n++) {
    const edge = slope[n] >= 0 ? -sd[n] * slope[n] : -top;
    const k = smooth(2, 8, -sd[n]);
    u[n] = Math.max(-top, edge * (1 - k) + u[n] * k);
  }
  /* strokes so thin that nothing lies further in */
  for (let n = 0; n < sd.length; n++) if (sd[n] < 0 && sd[n] >= -band && u[n] < 1e-7) u[n] = -sd[n] * texel * texel * load;
  return u;
}

function blurFerro(a: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return;
  const line = new Float32Array(Math.max(w, h));
  for (let pass = 0; pass < 2; pass++) for (const [step, across, along] of [[1, w, h], [w, h, w]]) for (let j = 0; j < along; j++) {
    const from = j * (step === 1 ? w : 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += a[from + clamp(i, 0, across - 1) * step];
    for (let i = 0; i < across; i++) {
      line[i] = sum / (2 * r + 1);
      sum += a[from + Math.min(across - 1, i + r + 1) * step] - a[from + Math.max(0, i - r) * step];
    }
    for (let i = 0; i < across; i++) a[from + i * step] = line[i];
  }
}

/** `see` says how a place on the ground (or above it) lands on the stage, -1..1 both ways, once everything rests. */
export function ferroPlate(width: number, height: number, o: FerroSet, see: (x: number, y: number, z: number, wide: number, tall: number) => [number, number]): FerroPlate {
  const unit = Math.sqrt((width * height) / 1.6), wide = width / unit, tall = height / unit;
  const sx = wide * 1.2, sy = (tall / o.lift) * 1.16;
  const texels = clamp((width * height) * 0.65, 130000, 300000), step = Math.sqrt((sx * sy) / texels);
  const fx = Math.round(sx / step / 8) * 8, fy = Math.round(sy / step / 8) * 8, px = fx / sx;

  /* ---- lines, as large as the stage allows, seen from where the camera ends ---- */
  const ref = 100, gap = 0.02, tallen = 1.14;
  const pen = measurer(o.font, ref);
  interface Item { ch: string; x: number; y: number; row: number }
  let best = 0, items: Item[] = [], midY = 0, rows: { y: number; a: number; b: number }[] = [];
  for (const lines of ferroBreaks(o.text, height > width * 1.02)) {
    const set: Item[] = [], lie: typeof rows = [];
    let half = 0, y0 = 1e9, y1 = -1e9, below = 0;
    lines.forEach((line, row) => {
      const chars = graphemes(line);
      let x = 0, up = 0, down = 0, a = 1e9, b = -1e9;
      const at = chars.map((c, i) => {
        const m = pen.measureText(c), here = x;
        if (c.trim()) {
          up = Math.max(up, m.actualBoundingBoxAscent);
          down = Math.max(down, m.actualBoundingBoxDescent);
          a = Math.min(a, x - m.actualBoundingBoxLeft);
          b = Math.max(b, x + m.actualBoundingBoxRight);
        }
        x += (i + 1 < chars.length ? pen.measureText(c + chars[i + 1]).width - pen.measureText(chars[i + 1]).width : m.width) + gap * ref;
        return here;
      });
      const base = row ? below + 0.2 * ref + up : up;
      chars.forEach((ch, i) => { if (ch.trim()) set.push({ ch, x: at[i] - (a + b) / 2, y: base, row }); });
      below = base + down;
      lie.push({ y: base - up / 2, a: (a - b) / 2, b: (b - a) / 2 });
      half = Math.max(half, (b - a) / 2); y0 = Math.min(y0, base - up); y1 = Math.max(y1, below);
    });
    if (!set.length) continue;
    const mid = (y0 + y1) / 2, fits = (s: number) => {
      const X = half * s, Y = ((y1 - y0) / 2) * s * tallen;
      return [[-X, -Y], [X, -Y], [-X, Y], [X, Y]].every(([x, y]) => [0, 0.06].every((z) => { const [a, b] = see(x, y, z, wide, tall); return Math.abs(a) < 0.875 && Math.abs(b) < 0.8; }));
    };
    let lo = 0, hi = 0.0085;
    for (let k = 0; k < 14; k++) { const s = (lo + hi) / 2; if (fits(s)) lo = s; else hi = s; }
    if (lo > best * 1.1) { best = lo; items = set; midY = mid; rows = lie; }
  }

  /* ---- their outline, as soft as the skin of a liquid makes it ---- */
  const cover = new Float32Array(fx * fy);
  if (items.length) {
    const em = best * ref * px, cuts = new Map<string, ReturnType<typeof rasterize>>();
    for (const it of items) {
      const r = cuts.get(it.ch) ?? rasterize(it.ch, o.font, em, 2);
      cuts.set(it.ch, r);
      const X = fx / 2 + it.x * best * px - r.ox, Y = fy / 2 - (it.y - midY) * best * tallen * px;
      const from = Math.floor(Y - (r.height - r.oy) * tallen), to = Math.ceil(Y + r.oy * tallen);
      for (let j = Math.max(0, from); j < Math.min(fy, to); j++) {
        const v = r.oy - (j + 0.5 - Y) / tallen - 0.5, v0 = Math.floor(v), t = v - v0;
        if (v0 < 0 || v0 + 1 >= r.height) continue;
        for (let i = Math.max(0, Math.ceil(X)); i < Math.min(fx, X + r.width - 1); i++) {
          const u = i - X, u0 = Math.floor(u), s = u - u0, n = v0 * r.width + u0, d = r.data;
          const c = (d[n] * (1 - s) + d[n + 1] * s) * (1 - t) + (d[n + r.width] * (1 - s) + d[n + r.width + 1] * s) * t;
          const at = j * fx + i;
          if (c > cover[at]) cover[at] = c;
        }
      }
    }
  } else {
    /* nothing to say: a ring */
    const R = Math.min(wide, tall / o.lift) * 0.27, half = R * 0.27;
    for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
      const d = Math.abs(ferroSpan((i + 0.5 - fx / 2) / px, (j + 0.5 - fy / 2) / px) - R) - half;
      cover[j * fx + i] = 255 * clamp(0.5 - d * px);
    }
    rows = [];
  }
  let ink = 0;
  for (const c of cover) ink += c;
  const area = ink / 255 / (px * px);
  blurFerro(cover, fx, fy, Math.round(Math.min(0.0042, 0.02 * Math.sqrt(area)) * px));
  const bytes = new Uint8ClampedArray(fx * fy);   // the blurred edge, one texel wide again
  for (let n = fx; n < cover.length - fx; n++) {
    const slope = ferroSpan(cover[n + 1] - cover[n - 1], cover[n + fx] - cover[n - fx]) / 2;
    bytes[n] = 255 * clamp(0.5 + (cover[n] - 127.5) / Math.max(slope, 0.5));
  }
  const sd = distanceField({ data: bytes, width: fx, height: fy });
  blurFerro(sd, fx, fy, 2);                         // straight edges stay where they are, their steps go

  /* ---- places for the liquid ---- */
  const grain = Math.sqrt(Math.max(area, 0.004) / 720 / 0.866);
  const at = (x: number, y: number) => { const i = Math.round((x + sx / 2) * px - 0.5), j = Math.round((y + sy / 2) * px - 0.5); return i < 1 || j < 1 || i > fx - 2 || j > fy - 2 ? 99 : sd[j * fx + i] / px; };
  const spread = (gap_: number, inset: number, reach: number) => {
    const out: [number, number][] = [], bins = new Map<number, [number, number][]>();
    const key = (x: number, y: number) => Math.floor((y + 9) / gap_) * 4096 + Math.floor((x + 9) / gap_);
    const add = (x: number, y: number) => { const p: [number, number] = [x, y], k = key(x, y); out.push(p); const b = bins.get(k); if (b) b.push(p); else bins.set(k, [p]); };
    const free = (x: number, y: number, r: number) => {
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const p of bins.get(key(x + a * gap_, y + b * gap_)) ?? []) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r) return false;
      return true;
    };
    for (let j = 0, y = -sy / 2; y < sy / 2; y += gap_ * 0.866, j++) for (let x = -sx / 2 + (j & 1) * gap_ * 0.5; x < sx / 2; x += gap_) if (at(x, y) < -inset) add(x, y);
    /* whatever the lattice missed, the middle of the strokes first */
    const left: [number, number, number][] = [], every = Math.max(1, Math.floor(gap_ * px * 0.2));
    for (let j = 1; j < fy - 1; j += every) for (let i = 1; i < fx - 1; i += every) if (sd[j * fx + i] < 0) left.push([sd[j * fx + i], (i + 0.5) / px - sx / 2, (j + 0.5) / px - sy / 2]);
    left.sort((a, b) => a[0] - b[0]);
    for (const [, x, y] of left) if (free(x, y, reach)) add(x, y);
    return out;
  };
  const homes = spread(grain, grain * 0.35, grain * 0.86).slice(0, 1500);

  /* ---- places for the cones: they keep their distance from each other and from the edge ---- */
  let deep = 0;
  for (const v of sd) deep = Math.min(deep, v);
  const pitch = Math.max(0.064 * o.spacing, Math.sqrt(area / 230)), cones = spread(pitch, pitch * 0.24, pitch * 0.8).slice(0, 300);
  const e = 1.5 / px;
  for (let k = 0; k < 40; k++) for (let a = 0; a < cones.length; a++) {
    const p = cones[a];
    let mx = 0, my = 0;
    for (let b = 0; b < cones.length; b++) if (b !== a) {
      const dx = p[0] - cones[b][0], dy = p[1] - cones[b][1], d = ferroSpan(dx, dy);
      if (d < pitch * 1.12 && d > 1e-6) { const f = ((pitch * 1.12 - d) / d) * 0.22; mx += dx * f; my += dy * f; }
    }
    const x = p[0] + mx, y = p[1] + my, d = at(x, y), want = -pitch * 0.3;
    p[0] = x; p[1] = y;
    if (d > want && d < 90) { const gx = at(x + e, y) - at(x - e, y), gy = at(x, y + e) - at(x, y - e), l = ferroSpan(gx, gy); if (l > e * 0.4) { const f = Math.min(d - want, pitch * 0.25) / l; p[0] -= gx * f; p[1] -= gy * f; } }
  }

  /* ---- the way of the magnet: along the lines, turning back at the end of each; round and round for a ring ---- */
  const path: [number, number][] = [], over = 0.05;
  if (rows.length) rows.forEach((r, k) => {
    const y = -(r.y - midY) * best * tallen, a = r.a * best - over, b = r.b * best + over;
    path.push(k & 1 ? [b, y] : [a, y], k & 1 ? [a, y] : [b, y]);
  });
  else { const R = Math.min(wide, tall / o.lift) * 0.27; for (let k = 0; k <= 24; k++) { const a = Math.PI * 1.1 - (k / 24) * Math.PI * 2.05; path.push([Math.cos(a) * R, Math.sin(a) * R]); } }
  const run = [0];
  for (let k = 1; k < path.length; k++) run.push(run[k - 1] + ferroSpan(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  const total = run[run.length - 1] || 1;
  const when = (x: number, y: number) => {
    let near = 1e9, turn = 0;
    for (let k = 1; k < path.length; k++) {
      const [ax, ay] = path[k - 1], [bx, by] = path[k], l = run[k] - run[k - 1] || 1e-6;
      const s = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l)), d = ferroSpan(ax + (bx - ax) * s - x, ay + (by - ay) * s - y);
      if (d < near && (rows.length ? k & 1 : true)) { near = d; turn = (run[k - 1] + l * s) / total; }
    }
    return turn;
  };
  const sorted = <T extends [number, number]>(list: T[]) => list.map((p) => ({ p, t: when(p[0], p[1]) })).sort((a, b) => a.t - b.t);
  const h = sorted(homes), c = sorted(cones);

  /* ---- the drop everything comes from: as much liquid as the word holds ---- */
  const radius = Math.sqrt((Math.max(1, homes.length) * 0.866 * grain * grain) / Math.PI) + grain * 0.2;
  const spare = Math.max(0, wide / 2 - radius);
  const drop: [number, number] = [-spare * 0.5, height > width ? tall * 0.1 : tall * 0.05];
  const load = FERRO_ROUND * o.swell * o.swell;
  const word = ferroSwell(sd, fx, fy, 1 / px, load, FERRO_PUDDLE);
  /* for a round drop the same equation has an answer on paper: a Bessel function of the distance */
  const bessel = (x: number) => { const y = (x * x) / 4; let t = 1, u = 1; for (let k = 1; k < 15; k++) { t *= y / (k * k); u += t; } return u; };
  const full = load * FERRO_PUDDLE * FERRO_PUDDLE, rim = bessel(radius / FERRO_PUDDLE);
  const wall = (full * (1 - bessel((radius * 0.998) / FERRO_PUDDLE) / rim)) / 0.002;      // slope at the rim, carried on outside
  const ball = (x: number, y: number) => {
    const r = ferroSpan(x - drop[0], y - drop[1]);
    return r < radius ? full * (1 - bessel(r / FERRO_PUDDLE) / rim) : Math.max(-full, (1 - r / radius) * wall);
  };
  const shapes = new Float32Array(fx * fy * 2);
  let high = 1e-6;
  for (let n = 0; n < word.length; n++) if (word[n] > high) high = word[n];
  const crown = ball(drop[0], drop[1]), peak = Math.max(high, crown);
  for (let j = 0, n = 0; j < fy; j++) for (let i = 0; i < fx; i++, n++) {
    shapes[n * 2] = word[n] - high;
    shapes[n * 2 + 1] = ball((i + 0.5) / px - sx / 2, (j + 0.5) / px - sy / 2) - crown;
  }

  const cell = Math.sqrt((sx * sy) / 12500);
  return {
    wide, tall, sx, sy, fx, fy, shapes, crests: [high, crown], peak, cell, nx: Math.round(sx / cell), ny: Math.round(sy / cell),
    drop, radius, grain, path, pitch, glyphs: items.length,
    home: new Float32Array(h.flatMap(({ p }) => p)), turn: new Float32Array(h.map(({ t }) => t)),
    cone: new Float32Array(c.flatMap(({ p }) => p)), coneTurn: new Float32Array(c.map(({ t }) => t)),
    // A pole is strongest along its edges, and no two places are quite alike.
    coneField: new Float32Array(c.map(({ p }, k) => (1 + 0.16 * clamp(1 + at(p[0], p[1]) / (pitch * 0.9))) * (0.9 + 0.22 * hash(k, 5, o.seed)))),
  };
}
