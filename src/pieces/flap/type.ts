import { fontAt, isCjk, type GL, type Tex } from '../../core';
import { FLAP_BLANK } from './plan';

/** Every character is printed once on its own layer of a texture; a leaf shows the upper or the lower half of one. */
export class FlapType {
  readonly tex: Tex;
  private ids = new Map<string, number>([[FLAP_BLANK, 0]]);
  private names = [FLAP_BLANK];
  private printed = 0;
  private room = 0;
  private g: GL;
  private key = '';
  private font = '';
  private w = 8;
  private h = 8;
  private pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  constructor(g: GL) {
    this.g = g;
    this.tex = { tex: g.gl.createTexture()!, width: 8, height: 8 };
  }
  /** Layer of a character; a new one gets the next free layer. */
  id(ch: string): number {
    let n = this.ids.get(ch);
    if (n === undefined) { n = this.ids.size; if (n > 250) return 0; this.ids.set(ch, n); this.names[n] = ch; }
    return n;
  }
  char(id: number): string { return this.names[id] ?? FLAP_BLANK; }
  get text() { return [...this.ids.keys()].join(''); }
  /** Which characters are waiting for their first print. */
  get fresh() { return [...this.ids.keys()].slice(this.printed).join(''); }

  /** `high` = height of both halves in texels, `wide` = width of a leaf for a height of 1. */
  print(font: string, high: number, wide: number, again: boolean) {
    const { gl } = this.g;
    const h = Math.max(48, Math.min(512, Math.ceil(high / 32) * 32)), w = Math.max(16, Math.round(h * wide));
    const key = `${font} ${w} ${h}`;
    if (key !== this.key || again || this.ids.size > this.room) {
      this.key = key; this.font = font; this.w = w; this.h = h;
      this.printed = 0;
      this.room = Math.min(256, Math.max(64, Math.ceil((this.ids.size + 16) / 32) * 32));
      // Storage is sized anew: some drivers dislike a texture that changes its shape.
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.tex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, w, h, this.room, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      this.tex.width = w; this.tex.height = h;
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (this.printed === this.ids.size) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    [...this.ids].slice(this.printed).forEach(([ch, layer]) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, this.w, this.h, 1, gl.RED, gl.UNSIGNED_BYTE, this.raster(ch)));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.printed = this.ids.size;
  }

  /**
   * Capitals stand a little below the middle, so that the hinge passes over the bar of an E and an H instead of through it.
   * In a narrow window they are set narrower and stay tall, as sign makers did.
   */
  private raster(ch: string): Uint8Array {
    const { w, h, pen } = this;
    if (pen.canvas.width !== w || pen.canvas.height !== h) { pen.canvas.width = w; pen.canvas.height = h; }
    const out = new Uint8Array(w * h);
    if (!ch.trim()) return out;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = '#fff';
    const measure = (c: string, px: number) => { pen.font = fontAt(this.font, px); return pen.measureText(c); };
    const ink = (m: TextMetrics) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const cap = measure('H', 200), round = measure('O', 200);
    const capHigh = Math.max(0.3, cap.actualBoundingBoxAscent / 200);
    let px = Math.min((0.74 * h) / capHigh, (200 * 1.13 * w) / Math.max(1, ink(cap), ink(round)));
    let base = h * 0.543 + (capHigh * px) / 2;
    const own = !/^[\x20-\u024f]$/.test(ch.normalize('NFC')[0]);
    if (own) {
      const m = measure(ch, 200), tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      px = 200 * Math.min((isCjk(ch) ? 0.90 * w : 0.84 * w) / Math.max(1, ink(m)), (0.74 * h) / Math.max(1, tall), isCjk(ch) ? (0.94 * w) / 200 : 9);
      base = h / 2 + ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2) * (px / 200);
      if (isCjk(ch) && tall < 100) { const box = measure('國', px); base = h / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2; }
    }
    // An accent has to stay on the leaf: the letter gets a little smaller, its foot stays on the line.
    const high = measure(ch, px).actualBoundingBoxAscent;
    if (high > base - 0.03 * h) px *= (base - 0.03 * h) / high;
    const m = measure(ch, px), wide = ink(m), squeeze = Math.min(1, (0.87 * w) / Math.max(1, wide));
    const under = Math.max(0, base + m.actualBoundingBoxDescent - 0.95 * h);
    pen.setTransform(squeeze, 0, 0, 1, w / 2 - squeeze * ((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2), base - under);
    pen.fillText(ch, 0, 0);
    const d = pen.getImageData(0, 0, w, h).data;
    // A leaf is printed in one ink: a coloured picture keeps its light and dark.
    let colour = false;
    for (let i = 0; i < d.length && !colour; i += 16) colour = d[i + 3] > 200 && Math.min(d[i], d[i + 1], d[i + 2]) < 200;
    for (let i = 0; i < out.length; i++) {
      const k = i * 4;
      out[i] = colour ? Math.min(1, Math.max(0, (0.3 * d[k] + 0.6 * d[k + 1] + 0.1 * d[k + 2]) / 210) ** 1.4) * d[k + 3] : d[k + 3];
    }
    return out;
  }
  dispose() { this.g.gl.deleteTexture(this.tex.tex); }
}
