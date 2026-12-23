import { rgba } from '../../core';

/**
 * The editor's pencil, seen from above: red one end, blue the other, sharpened by hand.
 * Painted once along the x axis with its tip at (pad, height / 2), then turned and moved as a picture.
 */
export interface RedlinePencil { body: HTMLCanvasElement; shade: HTMLCanvasElement; scale: number; pad: number; long: number; wide: number }

const redlineTone = (css: string, k: number) => {
  const [r, g, b] = rgba(css);
  const f = (v: number) => Math.round(255 * (k < 0 ? v * (1 + k) : v + (1 - v) * k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};

export function redlinePencil(red: string, blue: string, thick: number, dpr: number): RedlinePencil {
  const wide = thick;
  const long = thick * 21;
  const pad = thick * 0.5;
  const make = (h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil((long + pad * 2) * dpr);
    c.height = Math.ceil(h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.translate(pad, h / 2);
    return { c, ctx };
  };
  const r = wide / 2;
  const cone = wide * 2.7; // sharpened length
  const lead = wide * 0.95;
  const { c: body, ctx } = make(wide * 2);
  const across = (stops: [number, string][]) => { const g = ctx.createLinearGradient(0, -r, 0, r); for (const [o, k] of stops) g.addColorStop(o, k); return g; };
  const at = (x: number) => (x / cone) * r;

  // wood
  ctx.beginPath();
  ctx.moveTo(lead * 0.7, -at(lead * 0.7));
  ctx.lineTo(cone * 1.12, -r);
  ctx.lineTo(cone * 1.12, r);
  ctx.lineTo(lead * 0.7, at(lead * 0.7));
  ctx.closePath();
  ctx.fillStyle = across([[0, '#e9cfa6'], [0.3, '#f0dab6'], [0.62, '#d3ae7d'], [1, '#93693f']]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.lineWidth = Math.max(0.4, wide * 0.012);
  for (let i = 0; i < 9; i++) {
    const v = (i / 8) * 2 - 1;
    ctx.strokeStyle = i % 3 ? 'rgba(120,78,40,.13)' : 'rgba(120,78,40,.24)';
    ctx.beginPath();
    ctx.moveTo(0, v * r * 0.1);
    ctx.quadraticCurveTo(cone * 0.6, v * r * 0.55, cone * 1.15, v * r * 1.02 + Math.sin(i * 5) * r * 0.05);
    ctx.stroke();
  }
  ctx.restore();

  // lacquered barrel: three visible faces of a hexagon, with the scallops the sharpener leaves
  const edge = [-r, -r * 0.5, r * 0.5, r];
  const barrel = (from: number, to: number, paint: string, scallop: boolean) => {
    const tones = [0.2, -0.04, -0.42];
    for (let f = 0; f < 3; f++) {
      const [y0, y1] = [edge[f], edge[f + 1]];
      const dip = f === 1 ? wide * 0.34 : wide * 0.2;
      ctx.beginPath();
      ctx.moveTo(from, y0);
      if (scallop) ctx.quadraticCurveTo(from + dip * 1.7, (y0 + y1) / 2, from, y1);
      else ctx.lineTo(from, y1);
      ctx.lineTo(to, y1 + 0.2);
      ctx.lineTo(to, y0);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, redlineTone(paint, tones[f] + 0.05));
      g.addColorStop(1, redlineTone(paint, tones[f] - 0.08));
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(from + wide * 0.15, -r * 0.8, to - from - wide * 0.15, r * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ctx.fillRect(from + wide * 0.1, -r * 0.5, to - from - wide * 0.1, r * 0.05);
  };
  const joint = long * 0.56;
  barrel(cone * 0.94, joint, redlineTone(red, -0.12), true);
  barrel(joint, long, redlineTone(blue, -0.18), false);
  ctx.fillStyle = '#d9b667';
  ctx.fillRect(joint - wide * 0.09, -r, wide * 0.06, wide);
  ctx.fillRect(joint + wide * 0.04, -r, wide * 0.06, wide);
  ctx.font = `600 ${wide * 0.34}px Georgia, "Times New Roman", serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(236,205,132,.95)';
  let x = cone * 1.75;
  for (const ch of 'REDLINE  No.7') { ctx.fillText(ch, x, wide * 0.02); x += ctx.measureText(ch).width + wide * 0.07; }

  // the lead itself, worn to a slant
  ctx.beginPath();
  ctx.moveTo(lead * 1.02, -at(lead));
  ctx.quadraticCurveTo(lead * 0.9, 0, lead * 1.02, at(lead));
  ctx.lineTo(wide * 0.1, r * 0.13);
  ctx.quadraticCurveTo(-wide * 0.02, r * 0.02, wide * 0.05, -r * 0.13);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -r * 0.36, 0, r * 0.36);
  g.addColorStop(0, redlineTone(red, 0.28));
  g.addColorStop(0.45, red);
  g.addColorStop(1, redlineTone(red, -0.42));
  ctx.fillStyle = g;
  ctx.fill();

  // Shadow: sharp where the tip touches, softer and fainter as the barrel rises from the paper.
  const { c: shade, ctx: s } = make(wide * 5);
  const layers = 14;
  for (let k = 0; k < layers; k++) {
    const v = (k + 0.5) / layers; // from the core outwards
    s.beginPath();
    const half = (q: number) => Math.max(0, Math.min(r, at(q)) + (v * 2 - 1) * (wide * 0.03 + q * 0.085));
    const stops = 24;
    for (let i = 0; i <= stops; i++) { const q = (i / stops) ** 1.6 * long; s.lineTo(q, -half(q)); }
    for (let i = stops; i >= 0; i--) { const q = (i / stops) ** 1.6 * long; s.lineTo(q, half(q)); }
    s.closePath();
    s.fillStyle = `rgba(18,24,38,${1 / layers})`;
    s.fill();
  }
  s.globalCompositeOperation = 'destination-in';
  const f = s.createLinearGradient(0, 0, long, 0);
  f.addColorStop(0, 'rgba(0,0,0,.62)');
  f.addColorStop(0.12, 'rgba(0,0,0,.42)');
  f.addColorStop(0.5, 'rgba(0,0,0,.2)');
  f.addColorStop(1, 'rgba(0,0,0,.04)');
  s.fillStyle = f;
  s.fillRect(-pad, -wide * 2.5, long + pad * 2, wide * 5);
  return { body, shade, scale: dpr, pad, long, wide };
}
