import { distanceField, rasterize } from '../../core';

export interface TallyWord { x: Float32Array; y: Float32Array; pitch: number; width: number; height: number }

/**
 * Spread exactly n points over some pixels, evenly: every point sits in the middle of the pixels that are nearest to it
 * (Lloyd's relaxation). The outer rows follow the outline and the inner ones keep their distance.
 */
function tallyRelax(cells: readonly number[], W: number, H: number, n: number, depth: Float32Array): { x: Float64Array; y: Float64Array; pitch: number } {
  const area = cells.length / 2, pitch = Math.sqrt((area * 1.1547) / n);
  const px = new Float64Array(n), py = new Float64Array(n);
  /* Start from a lattice: as many of its points as are wanted, the rest dealt out along the pixels. */
  const solid = new Uint8Array(W * H);
  for (let k = 0; k < cells.length; k += 2) solid[cells[k + 1] * W + cells[k]] = 1;
  const seeds: number[] = [];
  for (let row = 0, y = pitch * 0.4; y < H - 1; y += pitch * 0.866, row++) {
    for (let x = pitch * (row & 1 ? 0.95 : 0.45); x < W - 1; x += pitch) if (solid[Math.round(y) * W + Math.round(x)]) seeds.push(x, y);
  }
  const have = seeds.length / 2;
  for (let i = 0; i < n; i++) {
    if (have >= n) { const k = Math.floor((i * have) / n) * 2; px[i] = seeds[k]; py[i] = seeds[k + 1]; }
    else if (i < have) { px[i] = seeds[i * 2]; py[i] = seeds[i * 2 + 1]; }
    else { const k = Math.floor(((i - have + 0.5) / (n - have)) * area) * 2; px[i] = cells[k] + 0.31; py[i] = cells[k + 1] + 0.17; }
  }
  const sx = new Float64Array(n), sy = new Float64Array(n), sn = new Float64Array(n);
  const near = new Float32Array(W * H), owner = new Int32Array(W * H), reach = pitch * 1.2, passes = 34;
  for (let pass = 0; pass < passes; pass++) {
    near.fill(reach * reach); owner.fill(-1); sx.fill(0); sy.fill(0); sn.fill(0);
    for (let i = 0; i < n; i++) {
      const x = px[i], y = py[i], x0 = Math.max(0, Math.ceil(x - reach)), x1 = Math.min(W - 1, Math.floor(x + reach)), y1 = Math.min(H - 1, Math.floor(y + reach));
      for (let v = Math.max(0, Math.ceil(y - reach)); v <= y1; v++) for (let u = x0, k = v * W + x0, dy = (v - y) * (v - y); u <= x1; u++, k++) {
        const d = (u - x) * (u - x) + dy;
        if (d < near[k]) { near[k] = d; owner[k] = i; }
      }
    }
    for (let k = 0; k < cells.length; k += 2) {
      const i = owner[cells[k + 1] * W + cells[k]];
      if (i >= 0) { sx[i] += cells[k]; sy[i] += cells[k + 1]; sn[i]++; }
    }
    // A little further than the middle: the same rest, sooner.
    const push = pass < passes - 8 ? 1.6 : 1;
    for (let i = 0; i < n; i++) if (sn[i]) {
      const x = px[i] + (sx[i] / sn[i] - px[i]) * push, y = py[i] + (sy[i] / sn[i] - py[i]) * push;
      px[i] = Math.min(W - 1, Math.max(0, x));
      py[i] = Math.min(H - 1, Math.max(0, y));
    }
  }
  /* Then they shoulder one another apart, and against the outline: the front row closes up into a clean edge. */
  const cell = pitch * 1.1, gw = Math.ceil(W / cell) + 1, gh = Math.ceil(H / cell) + 1, head = new Int32Array(gw * gh), next = new Int32Array(n);
  const deep = (x: number, y: number) => {
    const u = Math.min(W - 1.001, Math.max(0, x)), v = Math.min(H - 1.001, Math.max(0, y)), i = Math.floor(u), j = Math.floor(v), k = j * W + i, a = u - i, b = v - j;
    return (depth[k] * (1 - a) + depth[k + 1] * a) * (1 - b) + (depth[k + W] * (1 - a) + depth[k + W + 1] * a) * b;
  };
  const rounds = 64;
  let tight = pitch;
  for (let round = 0; round < rounds; round++) {
    head.fill(-1);
    for (let i = 0; i < n; i++) { const c = Math.floor(py[i] / cell) * gw + Math.floor(px[i] / cell); next[i] = head[c]; head[c] = i; }
    sx.fill(0); sy.fill(0);
    const gaps: number[] = [];
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(px[i] / cell), cy = Math.floor(py[i] / cell);
      let least = cell;
      for (let v = Math.max(0, cy - 1); v <= Math.min(gh - 1, cy + 1); v++) for (let u = Math.max(0, cx - 1); u <= Math.min(gw - 1, cx + 1); u++) {
        for (let j = head[v * gw + u]; j >= 0; j = next[j]) {
          if (j === i) continue;
          const dx = px[i] - px[j], dy = py[i] - py[j], d = Math.hypot(dx, dy) || 1e-3;
          if (d < least) least = d;
          if (d < cell) { const k = ((cell - d) / d) * 0.22; sx[i] += dx * k; sy[i] += dy * k; }
        }
      }
      gaps.push(least);
    }
    if (round === rounds - 1) { tight = gaps.sort((a, b) => a - b)[Math.floor(n * 0.1)]; break; }
    const calm = 1 - (round / rounds) * 0.6;
    for (let i = 0; i < n; i++) {
      let x = px[i] + sx[i] * calm, y = py[i] + sy[i] * calm;
      for (let again = 0; again < 2; again++) {
        const over = deep(x, y) + pitch * 0.43;
        if (over <= 0) break;
        const gx = deep(x + 1, y) - deep(x - 1, y), gy = deep(x, y + 1) - deep(x, y - 1), g = Math.hypot(gx, gy);
        // In a stroke too thin for two rows there is no slope in the middle, and nowhere to go.
        if (g < 0.5) break;
        x -= (gx / g) * over * 0.9; y -= (gy / g) * over * 0.9;
      }
      px[i] = Math.min(W - 1, Math.max(0, x)); py[i] = Math.min(H - 1, Math.max(0, y));
    }
  }
  return { x: px, y: py, pitch: Math.min(pitch, tight * 1.04) };
}

/** Smallest rings: so many points, at this radius, are exactly one step apart. */
const TALLY_HEARTS = [[1, 0], [2, 0.5], [3, 0.577], [4, 0.707], [5, 0.851]] as const;

/**
 * Exactly n points in a circle of radius 1, on rings one step apart. Which small ring sits in the middle, and how many go
 * round it, is chosen so that the points on every ring come out one step apart as well.
 */
export function tallyDisc(n: number): { x: Float32Array; y: Float32Array; pitch: number } {
  let count: number[] = [1], inner = 0, miss = Infinity;
  for (const [heart, radius] of TALLY_HEARTS) for (let rings = 1; rings < 40; rings++) {
    const wish = Array.from({ length: rings - 1 }, (_, k) => Math.PI / Math.asin(0.5 / (radius + k + 1)));
    const sum = wish.reduce((a, b) => a + b, 0), rest = n - heart;
    if (rest < 0 || (rings === 1) !== (rest === 0)) continue;
    const tight = rings === 1 ? 1 : rest / sum, off = tight > 1 ? (tight - 1) * 2.5 : 1 - tight;
    if (off >= miss) continue;
    miss = off; inner = radius;
    // Whole points, the remainder handed out from the outside in.
    count = [heart, ...wish.map((v) => Math.floor(v * tight))];
    for (let k = rings - 1, left = n - count.reduce((a, b) => a + b, 0); left > 0; left--, k = k > 1 ? k - 1 : rings - 1) count[k]++;
  }
  const step = 1 / (inner + count.length - 0.5), x = new Float32Array(n), y = new Float32Array(n);
  let i = 0, pitch = n === 1 ? 1.4 : step;
  count.forEach((c, k) => {
    const r = (inner + k) * step;
    if (c > 1) pitch = Math.min(pitch, 2 * r * Math.sin(Math.PI / c));
    for (let q = 0; q < c; q++, i++) { const a = (q / c) * Math.PI * 2 + k * 2.4; x[i] = Math.cos(a) * r; y[i] = Math.sin(a) * r; }
  });
  return { x, y, pitch };
}

/** A word filled once stays filled: only its scale depends on the stage. */
const tallyWords = new Map<string, TallyWord>();
/** Its font has arrived: what was measured with a stand-in is worth nothing. */
export const tallyForget = () => tallyWords.clear();

/** Fill a word with exactly n points. Coordinates run from the top left of the ink; the word is fitted into width × height. */
export function tallyWord(said: string, font: string, n: number, width: number, height: number): TallyWord | null {
  if (!said.trim() || !n) return null;
  const key = `${said}|${font}|${n}`;
  let word = tallyWords.get(key);
  if (!word) {
    const made = tallyFill(said, font, n);
    if (!made) return null;
    if (tallyWords.size > 30) tallyWords.clear();
    tallyWords.set(key, (word = made));
  }
  const s = Math.min(width / word.width, height / word.height);
  return { x: word.x.map((v) => v * s), y: word.y.map((v) => v * s), pitch: word.pitch * s, width: word.width * s, height: word.height * s };
}

function tallyFill(said: string, font: string, n: number): TallyWord | null {
  const probe = rasterize(said, font, 100, 1);
  // About forty bitmap pixels for each dot: enough to weigh, quick to count.
  let ink = 0;
  for (let i = 0; i < probe.data.length; i++) ink += probe.data[i] > 127 ? 1 : 0;
  if (!ink) return null;
  const px = Math.min(100 * Math.sqrt((n * 40) / ink), 160000 / probe.width);
  const r = rasterize(said, font, px, 1);
  const W = r.width, H = r.height, cells: number[] = [];
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (r.data[y * W + x] > 127) {
    cells.push(x, y);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const spread = tallyRelax(cells, W, H, n, distanceField(r));
  return {
    x: Float32Array.from(spread.x, (v) => v + 0.5 - x0), y: Float32Array.from(spread.y, (v) => v + 0.5 - y0),
    pitch: spread.pitch, width: x1 - x0 + 1, height: y1 - y0 + 1,
  };
}
