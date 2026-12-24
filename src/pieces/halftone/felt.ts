import { stream } from '../../core';

/** A sheet of paper from very close: a few thousand fibres pressed flat, drawn so that the tile repeats. */
export function halftoneFelt(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const next = stream(41);
  ctx.fillStyle = '#6c6c6c';
  ctx.fillRect(0, 0, size, size);
  const unit = size / 1024;
  // Where the pulp lies thicker.
  for (let i = 0; i < 90; i++) {
    const [x, y, r] = [next() * size, next() * size, (50 + next() * 150) * unit];
    const v = next() < 0.5 ? 0 : 255;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -r || y + oy < -r || x + ox > size + r || y + oy > size + r) continue;
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${v},${v},${v},0.13)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  // Broken bits of pulp between the fibres.
  for (let i = 0; i < 5200; i++) {
    const [x, y, r] = [next() * size, next() * size, (3 + next() * next() * 16) * unit];
    const v = next() < 0.5 ? 20 : 225;
    ctx.fillStyle = `rgba(${v},${v},${v},${(0.05 + next() * 0.13).toFixed(3)})`;
    const [flat, lie] = [0.35 + next() * 0.65, next() * 3.1416];
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -r || y + oy < -r || x + ox > size + r || y + oy > size + r) continue;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, r, r * flat, lie, 0, 6.2832);
      ctx.fill();
    }
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 1050; i++) {
    // Most fibres follow the paper machine.
    const lie = (next() + next() + next() - 1.5) * 1.9;
    const long = (60 + next() * next() * 330) * unit;
    const bend = (next() - 0.5) * long * 0.7;
    const [x, y] = [next() * size, next() * size];
    const [dx, dy] = [Math.cos(lie) * long, Math.sin(lie) * long];
    const wide = (2.5 + next() ** 3 * 26) * unit;
    const lift = 0.35 + next() * 0.65;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const [X, Y] = [x + ox, y + oy];
      if (Math.max(X, X + dx) + 90 < 0 || Math.max(Y, Y + dy) + 90 < 0 || Math.min(X, X + dx) - 90 > size || Math.min(Y, Y + dy) - 90 > size) continue;
      const path = new Path2D();
      path.moveTo(X, Y);
      path.quadraticCurveTo(X + dx / 2 - dy * (bend / long), Y + dy / 2 + dx * (bend / long), X + dx, Y + dy);
      // The gap beside it first, then the fibre, round on top.
      ctx.strokeStyle = 'rgba(40,40,40,0.10)';
      ctx.lineWidth = wide * 1.9;
      ctx.stroke(path);
      const v = Math.round(105 + 110 * lift);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.34)`;
      ctx.lineWidth = wide;
      ctx.stroke(path);
      ctx.strokeStyle = `rgba(${v + 35},${v + 35},${v + 35},0.42)`;
      ctx.lineWidth = wide * 0.5;
      ctx.stroke(path);
    }
  }
  return canvas;
}
