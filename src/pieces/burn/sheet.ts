import { clamp, fontAt } from '../../core';

/** What is on the strip beside and between the pictures, as light that gets through. One frame high, repeating. */
export interface BurnSheet {
  canvas: HTMLCanvasElement;
  /** Width of one edge of the strip, in stage widths. */
  edge: number;
}
/** Height of one frame with its frame line, in stage heights. */
export const BURN_PITCH = 1.055;
const SIDE = 160; // px of the sheet for one edge

/** Both edges side by side: perforations, edge print, and the sound track of a married print. */
export function burnSheet(width: number, height: number): BurnSheet {
  const edge = clamp((0.15 * Math.min(width, height)) / width, 0.08, 0.17);
  const canvas = document.createElement('canvas');
  const scale = SIDE / (edge * width);
  const h = Math.round(BURN_PITCH * height * scale);
  canvas.width = SIDE * 2;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, h);
  // Four holes to a frame is 35 mm; a tall frame simply has more of them.
  const n = Math.max(4, Math.round(h / (SIDE * 1.36)));
  const pitch = h / n, w = SIDE * 0.56, tall = Math.min(pitch * 0.46, w * 0.72);
  ctx.fillStyle = '#fff';
  for (const x of [SIDE * 0.3, SIDE * 1.14]) {
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.roundRect(x, (i + 0.5) * pitch - tall / 2, w, tall, tall * 0.24);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#c9c9c9';
  ctx.font = `600 ${SIDE * 0.15}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textBaseline = 'middle';
  const print = (x: number, y: number, s: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  print(SIDE * 0.14, h * 0.94, 'SAFETY FILM');
  print(SIDE * 0.14, h * 0.4, '24  ▸ 24A');
  print(SIDE * 1.86, h * 0.72, 'OS 5 0 2 4');
  return { canvas, edge };
}

/** The word on the leader, as tall and as wide as the frame allows. White where the ink is. */
export function burnWord(canvas: HTMLCanvasElement, width: number, height: number, said: string, font: string) {
  const k = 720 / Math.max(width, height);
  const w = (canvas.width = Math.round(width * k)), h = (canvas.height = Math.round(height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const line = said.trim();
  if (!line) return;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.font = fontAt(font, 200);
  ctx.letterSpacing = '-3px';
  const m = ctx.measureText(line);
  const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(wide > 0 && tall > 0)) return;
  // A word on an upright frame is turned, as on the can it came in.
  const turn = h > w * 1.1 && wide > tall * 1.2;
  const [W, H] = turn ? [h, w] : [w, h];
  const size = Math.min((W * 0.94) / wide, (H * 0.9) / tall);
  ctx.translate(w / 2, h / 2);
  if (turn) ctx.rotate(-Math.PI / 2);
  ctx.scale(size, size);
  ctx.fillText(line, m.actualBoundingBoxLeft - wide / 2, m.actualBoundingBoxAscent - tall / 2);
}
