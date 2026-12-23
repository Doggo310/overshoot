import { h } from '../lib/dom';

const BAND = 12; // perforated edge, top and bottom
const GAP = 3;

/**
 * Progress as exposed film. Every window stands for a run of frames; the one being exposed shows the
 * newest frame, the ones behind it keep their last picture.
 */
export class Strip {
  readonly el: HTMLElement;
  onresize = () => {};
  private canvas = h('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private probe = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true })!;
  private ratio = 16 / 9;
  private tall = 0;
  private frames = 1;
  private width = 0;
  private windows = 1;
  private wide = 0;
  private lead = 0;
  private live = -1;
  private sizes: ResizeObserver;

  constructor() {
    this.el = h('div.export-strip', { role: 'progressbar', 'aria-label': '匯出進度', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, this.canvas);
    this.sizes = new ResizeObserver(() => {
      if (Math.abs(this.el.clientWidth - this.width) < 1) return;
      this.clear();
      this.onresize();
    });
    this.sizes.observe(this.el);
  }

  shape(w: number, ht: number, frames: number) {
    this.ratio = w / ht;
    this.frames = frames;
    this.clear();
  }

  clear() {
    const { ctx, canvas } = this;
    this.width = this.el.clientWidth;
    if (!this.width) return;
    // Wide pictures get lower film, so that there are always enough windows to watch.
    const high = Math.round(Math.max(30, Math.min(60, (this.width / 6.15 - GAP) / this.ratio)));
    this.tall = high + BAND * 2;
    this.el.style.height = `${this.tall}px`;
    const dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(this.width * dpr);
    canvas.height = Math.round(this.tall * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.wide = Math.min(this.width - GAP * 2, Math.max(18, high * this.ratio));
    this.windows = Math.max(1, Math.min(this.frames, Math.floor((this.width - GAP) / (this.wide + GAP))));
    // Few windows sit in the middle of the strip; a full row reaches both ends.
    this.lead = (this.width - this.windows * (this.wide + GAP) + GAP) / 2;
    this.live = -1;
    this.el.setAttribute('aria-valuenow', '0');

    ctx.fillStyle = '#191816';
    ctx.fillRect(0, 0, this.width, this.tall);
    ctx.globalCompositeOperation = 'destination-out';
    const n = Math.floor(this.width / 13);
    const step = this.width / n;
    for (let i = 0; i < n; i++) for (const y of [3.5, this.tall - 8.5]) { ctx.beginPath(); ctx.roundRect((i + 0.5) * step - 3.5, y, 7, 5, 1.2); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < this.windows; i++) this.cell(i);
  }

  /** Returns true when the frame has see-through parts. */
  expose(frame: HTMLCanvasElement, index: number, total: number): boolean {
    const at = Math.min(this.windows - 1, Math.floor((index * this.windows) / total));
    if (this.width) {
      if (this.live >= 0 && this.live !== at) this.edge(this.live, false);
      this.live = at;
      this.cell(at, frame);
      this.edge(at, index < total - 1);
    }
    this.el.setAttribute('aria-valuenow', String(Math.round(((index + 1) / total) * 100)));
    this.probe.clearRect(0, 0, 8, 8);
    this.probe.drawImage(frame, 0, 0, 8, 8);
    const d = this.probe.getImageData(0, 0, 8, 8).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }
  destroy() { this.sizes.disconnect(); }

  private rect(i: number): [number, number, number, number] {
    // A shape wider or taller than the window is letterboxed inside it.
    const high = Math.min(this.tall - BAND * 2, this.wide / this.ratio);
    const w = high * this.ratio;
    return [this.lead + i * (this.wide + GAP) + (this.wide - w) / 2, BAND + (this.tall - BAND * 2 - high) / 2, w, high].map(Math.round) as [number, number, number, number];
  }
  private cell(i: number, frame?: HTMLCanvasElement) {
    const [x, y, w, ht] = this.rect(i);
    this.ctx.fillStyle = '#33302b'; // unexposed stock
    this.ctx.fillRect(x, y, w, ht);
    if (!frame) return;
    this.ctx.imageSmoothingQuality = 'medium';
    this.ctx.drawImage(frame, x, y, w, ht);
  }
  private edge(i: number, on: boolean) {
    const [x, y, w, ht] = this.rect(i);
    const { ctx } = this;
    ctx.lineWidth = 2; // whole pixels, so that painting it out leaves nothing behind
    ctx.strokeStyle = on ? '#ff4b12' : '#191816';
    ctx.strokeRect(x - 1, y - 1, w + 2, ht + 2);
  }
}
