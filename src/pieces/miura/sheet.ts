/**
 * The geometry of a Miura-ori sheet. One angle folds the whole pattern: with every panel a rigid parallelogram,
 * each vertex follows from that angle in closed form. Let the angle differ a little from place to place, as it
 * does when two corners are pulled, and a few rounds of length constraints make the panels rigid again.
 *
 * p runs along the long side of the stage and folds almost to nothing; q along the short one; z towards the camera.
 */
export interface MiuraGrid {
  cols: number;
  rows: number;
  /** Size of the flat sheet. */
  P: number;
  Q: number;
  /** Size of one cell, and how far every other column of creases is pushed along q. */
  p: number;
  q: number;
  slip: number;
  /** Angle between the two kinds of crease. */
  gamma: number;
  /** Flat q of every vertex, column by column; the outer rows are cut straight. */
  flatQ: Float64Array;
  /** Pairs of vertices with a fixed distance: four sides and two diagonals of every panel. */
  pairs: Uint16Array;
  lengths: Float64Array;
}

export const MIURA_FULL = (86.6 * Math.PI) / 180;

export function miuraGrid(P: number, Q: number, cols: number, rows: number, slant: number): MiuraGrid {
  const p = P / cols, q = Q / rows;
  // Creases of neighbouring rows must not touch where the sheet is cut straight.
  const slip = Math.min(p * Math.tan((slant * Math.PI) / 180), q * 0.8);
  const stride = rows + 1;
  const flatQ = new Float64Array((cols + 1) * stride);
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) flatQ[i * stride + j] = j === 0 ? 0 : j === rows ? Q : j * q + (i & 1 ? slip / 2 : -slip / 2);
  const pairs: number[] = [];
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const a = i * stride + j;
    if (j < rows) pairs.push(a, a + 1);
    if (i < cols) pairs.push(a, a + stride);
    if (i < cols && j < rows) pairs.push(a, a + stride + 1, a + 1, a + stride);
  }
  const lengths = new Float64Array(pairs.length / 2);
  const col = (v: number) => Math.floor(v / stride);
  for (let k = 0; k < lengths.length; k++) {
    const a = pairs[k * 2], b = pairs[k * 2 + 1];
    lengths[k] = Math.hypot((col(a) - col(b)) * p, flatQ[a] - flatQ[b]);
  }
  return { cols, rows, P, Q, p, q, slip, gamma: Math.atan2(p, slip), flatQ, pairs: Uint16Array.from(pairs), lengths };
}

/**
 * Where every vertex is when the creases are folded by `angle` (one value per vertex, radians, 0 = flat).
 * Writes p, q, z triples, centred in p and q, with the lowest point at z = 0.
 */
export function miuraPose(g: MiuraGrid, angle: Float64Array, out: Float64Array, rounds = 28) {
  const { cols, rows, p, q, gamma } = g;
  const stride = rows + 1;
  const tan = Math.tan(gamma), sin = Math.sin(gamma);
  const b = p / sin; // length of a zigzag crease across one column
  // Closed form for one cell: width, slip, depth and height of the folded parallelogram.
  const wide = (t: number) => { const c = Math.cos(t) * tan; return (b * c) / Math.sqrt(1 + c * c); };
  const slip = (t: number) => { const c = Math.cos(t) * tan; return b / Math.sqrt(1 + c * c); };
  const deep = (t: number) => { const s = Math.sin(t) * sin; return q * Math.sqrt(1 - s * s); };
  let same = true;
  for (let n = 1; n < angle.length && same; n++) same = Math.abs(angle[n] - angle[0]) < 1e-7;
  const mi = cols >> 1, mj = rows >> 1;
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const v = i * stride + j;
    let x = 0, y = 0;
    for (let k = Math.min(i, mi); k < Math.max(i, mi); k++) x += wide((angle[k * stride + j] + angle[(k + 1) * stride + j]) / 2);
    for (let k = Math.min(j, mj); k < Math.max(j, mj); k++) y += deep((angle[i * stride + k] + angle[i * stride + k + 1]) / 2);
    const s = (slip(angle[v]) / 2) * (i & 1 ? 1 : -1);
    out[v * 3] = i < mi ? -x : x;
    out[v * 3 + 1] = (j < mj ? -y : y) + s;
    out[v * 3 + 2] = j & 1 ? q * Math.sin(angle[v]) * sin : 0;
  }
  // The outer rows are longer or shorter than a cell: go that far along the same straight crease.
  for (let i = 0; i <= cols; i++) for (const [edge, next] of [[0, 1], [rows, rows - 1]]) {
    const a = (i * stride + edge) * 3, c = (i * stride + next) * 3;
    const k = Math.abs(g.flatQ[a / 3] - g.flatQ[c / 3]) / q;
    if (rows > 1) for (let e = 0; e < 3; e++) out[a + e] = out[c + e] + (out[a + e] - out[c + e]) * k;
  }
  if (!same) {
    const { pairs, lengths } = g;
    for (let r = 0; r < rounds; r++) for (let m = 0; m < lengths.length; m++) {
      const k = r & 1 ? lengths.length - 1 - m : m; // back and forth, so no corner is favoured
      const a = pairs[k * 2] * 3, c = pairs[k * 2 + 1] * 3;
      const x = out[c] - out[a], y = out[c + 1] - out[a + 1], z = out[c + 2] - out[a + 2];
      const len = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const f = ((len - lengths[k]) / len) * 0.5;
      out[a] += x * f; out[a + 1] += y * f; out[a + 2] += z * f;
      out[c] -= x * f; out[c + 1] -= y * f; out[c + 2] -= z * f;
    }
  }
  // Centre on the outline, stand on the lowest point.
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, low = 1e9;
  for (let v = 0; v < out.length; v += 3) {
    x0 = Math.min(x0, out[v]); x1 = Math.max(x1, out[v]);
    y0 = Math.min(y0, out[v + 1]); y1 = Math.max(y1, out[v + 1]);
    low = Math.min(low, out[v + 2]);
  }
  for (let v = 0; v < out.length; v += 3) { out[v] -= (x0 + x1) / 2; out[v + 1] -= (y0 + y1) / 2; out[v + 2] -= low; }
}

/** Half the outline of the evenly folded sheet along p and q: what a hand on a corner has to follow. */
export function miuraReach(g: MiuraGrid, t: number): [number, number] {
  const c = Math.cos(t) * Math.tan(g.gamma), s = Math.sin(t) * Math.sin(g.gamma);
  return [(g.cols * (g.p / Math.sin(g.gamma)) * c) / Math.sqrt(1 + c * c) / 2, (g.Q * Math.sqrt(1 - s * s)) / 2];
}
