import type { Ctx } from './set';

const shots = new Map<string, HTMLImageElement>();
/** Fetches one picture of the set. A picture that does not arrive leaves its ground; the page still stands. */
export function shot(name: string): Promise<void> {
  if (shots.has(name)) return Promise.resolve();
  const img = new Image();
  img.src = `./scenes/${name}.jpg`;
  return img.decode().then(() => { shots.set(name, img); }, () => console.warn(`scenes: ${name}.jpg did not arrive`));
}
export interface Crop { /** The point of the picture that must stay in view, 0..1. */ fx?: number; fy?: number; zoom?: number; /** Where in the box that point goes. */ x?: number; y?: number; ground?: string; /** Printed the other way round; points are those of the print. */ flip?: boolean }
/** Fills a box with a picture, keeping one point of it where the page wants it as far as the picture reaches. Tells where a point of the picture came to lie. */
export function photo(ctx: Ctx, name: string, bx: number, by: number, bw: number, bh: number, c: Crop = {}) {
  ctx.fillStyle = c.ground ?? '#777';
  ctx.fillRect(bx, by, bw, bh);
  const img = shots.get(name);
  if (!img) return (u: number, v: number): [number, number] => [bx + bw * u, by + bh * v];
  const k = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * (c.zoom ?? 1);
  const [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
  const at = (box: number, size: number, f: number, to: number) => Math.min(0, Math.max(box - size, box * to - size * f));
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  const [x, y] = [bx + at(bw, w, c.fx ?? 0.5, c.x ?? 0.5), by + at(bh, h, c.fy ?? 0.5, c.y ?? 0.5)];
  if (c.flip) { ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
  return (u: number, v: number): [number, number] => [x + w * u, y + h * v];
}
