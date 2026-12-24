/** The survey of the dunes in the photograph: contour lines of the same ridges, drawn as a map sheet. */
import type { Ctx } from './set';

const fract = (v: number) => v - Math.floor(v);
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x: number, y: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [f, g] = [x - i, y - j].map((t) => t * t * t * (t * (t * 6 - 15) + 10));
  const top = hash(i, j) * (1 - f) + hash(i + 1, j) * f;
  return top * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
}
const ridge = (u: number, c: number) => { u = fract(u); return u < c ? (1 - Math.cos(Math.PI * (u / c) ** 1.15)) / 2 : 0.5 + Math.cos((Math.PI * (u - c)) / (1 - c)) / 2; };
export function land(x: number, y: number) {
  const w = noise(x * 0.018, y * 0.018) * 26 + noise(x * 0.05 + 4, y * 0.05 + 4) * 6;
  const a = ridge((x + y * 0.35 + w) / 52, 0.68);
  const b = ridge((x * 0.9 - y * 0.3 + w * 0.7 + 11) / 23, 0.66);
  const s = 0.55 + 0.75 * noise(x * 0.012 + 2, y * 0.012 + 2);
  return a * 10.5 * s + b * 2 * (1 - a) * s + noise(x * 0.03, y * 0.03) * 6;
}
/** Adds the contour lines of a w x h sheet, `span` metres along its long side, every `every` metres of height. */
export function contours(ctx: Ctx, w: number, h: number, span: number, every: number, thin: number, thick: number) {
  const step = Math.max(2.5, Math.max(w, h) / 260), k = span / Math.max(w, h);
  const [nx, ny] = [Math.ceil(w / step) + 1, Math.ceil(h / step) + 1];
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = land(i * step * k + 40, j * step * k + 15) / every;
  const lines = [new Path2D(), new Path2D()];
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [v[j * nx + i], v[j * nx + i + 1], v[(j + 1) * nx + i + 1], v[(j + 1) * nx + i]];
    const lo = Math.ceil(Math.min(...c)), hi = Math.floor(Math.max(...c));
    for (let level = lo; level <= hi; level++) {
      const cut: [number, number][] = [];
      for (let e = 0; e < 4; e++) {
        const [p, q] = [c[e], c[(e + 1) % 4]];
        if (p < level === q < level) continue;
        const t = (level - p) / (q - p);
        cut.push(e === 0 ? [i + t, j] : e === 1 ? [i + 1, j + t] : e === 2 ? [i + 1 - t, j + 1] : [i, j + 1 - t]);
      }
      const path = lines[level % 5 ? 0 : 1];
      for (let n = 0; n + 1 < cut.length; n += 2) { path.moveTo(cut[n][0] * step, cut[n][1] * step); path.lineTo(cut[n + 1][0] * step, cut[n + 1][1] * step); }
    }
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = thin;
  ctx.stroke(lines[0]);
  ctx.lineWidth = thick;
  ctx.stroke(lines[1]);
}
