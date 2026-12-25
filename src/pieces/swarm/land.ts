import { noise1 } from '../../core';

/** The land as a mask the size of the stage: red = near and dark, green = far and pale. A little wider than the picture, for the camera to move. */
export function swarmLand(kind: string, W: number, H: number): HTMLCanvasElement {
  const k = Math.min(2, 1800 / Math.max(W, H)), c = document.createElement('canvas'), w = (c.width = Math.round(W * k)), h = (c.height = Math.round(H * k));
  const pen = c.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, w, h);
  // Canvas rows run downwards and textures upwards: draw it upside down.
  pen.translate(0, h);
  pen.scale(1, -1);
  if (kind === 'none') return c;
  pen.globalCompositeOperation = 'lighter';
  const u = h / 2, foot = h * (kind === 'trees' ? 0.905 : 0.918);
  /* far hills */
  pen.fillStyle = '#0f0';
  pen.beginPath(); pen.moveTo(0, h);
  for (let x = 0; x <= w; x += 3) { const q = x / u; pen.lineTo(x, foot - u * (0.035 + 0.03 * noise1(q * 1.3, 3) + 0.006 * noise1(q * 6, 4))); }
  pen.lineTo(w, h); pen.fill();
  /* near land: hedges and low trees */
  pen.fillStyle = '#f00';
  pen.beginPath(); pen.moveTo(0, h);
  const tall = kind === 'trees' ? 1 : 0.22;
  for (let x = 0; x <= w; x += 0.7) {
    const q = x / u, wood = Math.max(0, noise1(q * 1.1, 21) + (kind === 'trees' ? 0.45 : 0.0));
    const crowns = Math.abs(noise1(q * 26, 22)) * 0.030 + Math.abs(noise1(q * 70, 23)) * 0.014 + Math.abs(noise1(q * 190, 24)) * 0.007;
    pen.lineTo(x, foot - u * (0.003 * noise1(q * 2, 25) + tall * (wood * 0.075 + crowns * (0.35 + wood))));
  }
  pen.lineTo(w, h); pen.fill();
  if (kind !== 'pylon') return c;
  /* a line of pylons across the fields, and the wires between them */
  pen.strokeStyle = '#f00';
  pen.lineCap = 'butt';
  const line = (x0: number, y0: number, x1: number, y1: number, b: number) => { pen.lineWidth = Math.max(b, 0.7); pen.beginPath(); pen.moveTo(x0, y0); pen.lineTo(x1, y1); pen.stroke(); };
  const pylon = (x: number, s: number) => {
    const y = (v: number) => foot + 0.004 * u - v * s, half = (v: number) => s * (v < 0.62 ? 0.105 - 0.125 * v : 0.0275 - 0.02 * (v - 0.62)), b = s * 0.011;
    const steps = [0, 0.17, 0.32, 0.44, 0.54, 0.62, 0.7, 0.78, 0.86, 0.94];
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], d = steps[i];
      line(x - half(a), y(a), x - half(d), y(d), b * 1.5); line(x + half(a), y(a), x + half(d), y(d), b * 1.5);
      line(x - half(a), y(a), x + half(d), y(d), b * 0.8); line(x + half(a), y(a), x - half(d), y(d), b * 0.8);
      line(x - half(d), y(d), x + half(d), y(d), b * 0.8);
    }
    line(x - half(0.94), y(0.94), x, y(1), b * 1.4); line(x + half(0.94), y(0.94), x, y(1), b * 1.4);
    const ends: [number, number][] = [[x, y(1)]];
    for (const [v, arm] of [[0.66, 0.17], [0.76, 0.215], [0.87, 0.15]]) for (const e of [-1, 1]) {
      line(x + e * half(v), y(v + 0.035), x + e * arm * s, y(v), b * 1.1); line(x + e * half(v), y(v), x + e * arm * s, y(v), b * 1.1);
      line(x + e * arm * s, y(v), x + e * arm * s, y(v - 0.035), b * 1.3);
      ends.push([x + e * arm * s, y(v - 0.035)]);
    }
    return ends;
  };
  const slim = W < H, at = [slim ? 0.8 : 0.86, slim ? 0.42 : 0.6, slim ? 0.2 : 0.445, slim ? 0.07 : 0.352], tallest = u * (slim ? 0.2 : 0.33);
  const ends = at.map((x, i) => pylon(w * x, tallest / (1 + i * 0.95)));
  ends.unshift(ends[0].map(([x, y]) => [x + w * 0.5, y - tallest * 0.55] as [number, number]));
  for (let i = 1; i < ends.length; i++) for (let j = 0; j < ends[i].length; j++) {
    const [x0, y0] = ends[i - 1][j], [x1, y1] = ends[i][j], sag = Math.abs(x1 - x0) * 0.05;
    pen.lineWidth = Math.max(0.55, tallest * 0.0045 / i);
    pen.beginPath(); pen.moveTo(x0, y0); pen.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1); pen.stroke();
  }
  return c;
}
