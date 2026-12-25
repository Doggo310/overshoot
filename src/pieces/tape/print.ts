import { GL, fontAt, type Tex } from '../../core';
import type { TapeScale } from './scale';

export const TAPE_SLOTS = 32;

/** Even widths for figures, so that a running number does not jump about. */
function tapeSet(ctx: CanvasRenderingContext2D, words: string, size: number) {
  let digit = 0;
  for (const d of '0123456789') digit = Math.max(digit, ctx.measureText(d).width);
  const list = [...words].map((c) => { const own = ctx.measureText(c).width; return { c, w: /\d/.test(c) ? digit : own, own }; });
  // Large figures want to stand closer than the font has them.
  const tight = size * -0.03;
  return { list, tight, width: list.reduce((a, g) => a + g.w + tight, -tight) };
}
function tapeWrite(ctx: CanvasRenderingContext2D, set: ReturnType<typeof tapeSet>, x: number, y: number) {
  for (const g of set.list) { ctx.fillText(g.c, x + (g.w - g.own) / 2, y); x += g.w + set.tight; }
}
const tapeCanvas = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d', { willReadFrequently: true })! }; };

/**
 * The figures on the blade. Thirty-two places that are printed again whenever another figure comes by; next to
 * each its copies squeezed to a half, a quarter … of the length: what an open shutter sees while the blade runs.
 */
export class TapeFigures {
  tex: Tex | null = null;
  long = 0;
  high = 0;
  private slots: string[] = [];
  private pad = tapeCanvas();
  private g: GL;
  constructor(g: GL) { this.g = g; }

  /** `long` texels for the length of one figure's stretch, `high` across the blade. */
  size(long: number, high: number) {
    this.slots = [];
    if (this.tex && long === this.long && high === this.high) return;
    if (this.tex) this.g.gl.deleteTexture(this.tex.tex);
    this.long = long;
    this.high = high;
    this.tex = this.g.texture({ data: null, width: long * 4, height: high * (TAPE_SLOTS / 2), channels: 4 });
    this.pad.c.width = long * 2;
    this.pad.c.height = high;
  }

  /** `texels` per blade width, `stretch` times as many along it; `room` in texels for the word; `line`: how far from the middle of its place, in texels, its line is drawn; it stands just before that; `tall` in blade widths; `upright`: the blade runs down the picture. */
  print(cell: number, k: TapeScale, face: string, texels: number, stretch: number, room: number, tall: number, upright: boolean, line: number) {
    const at = ((cell % TAPE_SLOTS) + TAPE_SLOTS) % TAPE_SLOTS, step = cell * k.major + k.origin;
    const words = step < 0 || step > k.total ? '' : k.figure(step), red = (((step - k.origin) % k.red) + k.red) % k.red === 0, key = `${words}/${red}`;
    if (this.slots[at] === key) return;
    this.slots[at] = key;
    const { c, x } = this.pad, { long: L, high: H } = this;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, H);
    if (words) {
      // Red ink in one channel, black in another.
      x.fillStyle = red ? '#0f0' : '#f00';
      // One size for all of them, or the scale would not read as one.
      let px = tall * texels / 0.72;
      x.font = fontAt(face, px);
      const longest = Math.max(...[k.figure(k.origin + k.major * (k.origin < 0 ? 1 : 0)), k.figure(k.total)].map((w) => tapeSet(x, w, px).width));
      px *= Math.min(1, (upright ? H * 0.98 : room) / longest);
      x.font = fontAt(face, px);
      const set = tapeSet(x, words, px);
      const m = x.measureText('0'), up = m.actualBoundingBoxAscent;
      x.save();
      x.beginPath(); x.rect(0, 0, L, H); x.clip();
      const thick = upright ? up : set.width;
      x.translate(L / 2 + line - (thick / 2 + texels * 0.075) * stretch, H / 2);
      x.scale(stretch, 1);
      if (upright) x.rotate(-Math.PI / 2);
      tapeWrite(x, set, -set.width / 2, up / 2);
      x.restore();
      x.imageSmoothingEnabled = true;
      for (let w = L, a = 0; w > 1; w /= 2) { x.drawImage(c, a, 0, w, H, a + w, 0, w / 2, H); a += w; }
    }
    const { gl } = this.g;
    gl.bindTexture(gl.TEXTURE_2D, this.tex!.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (at % 2) * L * 2, (at >> 1) * H, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }
}

/** The number on the case. While it runs, every figure the open shutter saw is there with its share of the light. */
export class TapeReading {
  tex: Tex | null = null;
  private pad = tapeCanvas();
  private key = '';
  private g: GL;
  constructor(g: GL) { this.g = g; }
  forget() { this.key = ''; }

  draw(w: number, h: number, values: string[], widest: string[], unit: string, face: string, stack: boolean) {
    const key = JSON.stringify([w, h, values, widest, unit, face, stack]);
    if (key === this.key) return;
    this.key = key;
    const { c, x } = this.pad;
    if (c.width !== w || c.height !== h || !this.tex) {
      c.width = w; c.height = h;
      if (this.tex) this.g.gl.deleteTexture(this.tex.tex);
      this.tex = this.g.texture({ data: null, width: w, height: h, channels: 4 });
    }
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, h);
    const small = 0.34, gap = 0.075;
    x.font = fontAt(face, 100);
    const figure = Math.max(...widest.map((s) => tapeSet(x, s, 100).width)), tail = unit ? x.measureText(unit).width * small : 0;
    const cap = x.measureText('0').actualBoundingBoxAscent || 72;
    // A short unit stands behind the number, a long one below it.
    const below = stack || tail > figure * 0.6, across = below ? Math.max(figure, tail) : figure + (tail ? tail + gap * 100 : 0), down = below ? cap * 1.6 : cap;
    const size = 100 * Math.min(w / across, h / down) * 0.995;
    x.font = fontAt(face, size);
    const top = (h - down * size / 100) / 2, line = top + cap * size / 100;
    const sets = values.map((v) => tapeSet(x, v, size)), left = 0;
    x.globalCompositeOperation = 'lighter';
    const part = 255 / values.length;
    sets.forEach((s) => { x.fillStyle = `rgb(${part},${part},${part})`; tapeWrite(x, s, left, line); });
    x.globalCompositeOperation = 'source-over';
    if (unit) {
      x.font = fontAt(face, size * small);
      x.fillStyle = '#fff';
      const shown = Math.max(...sets.map((s) => s.width));
      x.fillText(unit, below ? left : left + shown + gap * size, below ? line + size * small * 1.28 : line);
    }
    const { gl } = this.g;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }
}
