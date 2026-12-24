import type { Piece } from '../../../src/core';
import type { Entry } from '../entry';
import { h } from './dom';

const loads = new Map<string, Promise<string | null>>();
/** Read whole and played from memory, so any moment can be reached at once. */
const load = (id: string) => {
  if (!loads.has(id)) {
    loads.set(id, fetch(`./film/${id}.mp4`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => URL.createObjectURL(new Blob([b], { type: 'video/mp4' })), () => { loads.delete(id); return null; }));
  }
  return loads.get(id)!;
};

/** A film of the piece, made beforehand for machines whose graphics card cannot show it live. It obeys the same clock as the piece would. */
export class Reel {
  readonly video = h('video', { muted: true, playsinline: true, 'aria-hidden': 'true', disablepictureinpicture: true });
  readonly el: HTMLElement;
  private ready = false;
  private asked = 0;
  private readonly whole: boolean;
  /** `shape`: width over height of the place it will hang in. */
  constructor(entry: Entry, shape: number) {
    this.whole = !!entry.create.def.media;
    this.el = h('div.reel', null, this.video);
    this.el.style.background = entry.ground;
    this.video.muted = true;
    this.video.addEventListener('loadeddata', () => { this.ready = true; this.el.classList.add('on'); this.fit(); }, { once: true });
    const { gpu } = entry;
    const far = (s?: [number, number]) => (s ? Math.abs(Math.log(s[0] / s[1] / (shape || 1))) : Infinity);
    if (gpu) void load(far(gpu.phone) < far(gpu.film) ? `${entry.id}-phone` : entry.id).then((url) => { if (url) this.video.src = url; });
  }
  static has(entry: Entry) { return !!entry.gpu; }
  get showing() { return this.ready && this.el.isConnected && !this.el.hidden; }
  /** Fill the frame while that costs only a little of the picture; otherwise show all of it on its own ground. */
  fit() {
    const { video: v, el } = this;
    if (!v.videoWidth || !el.clientHeight) return;
    const k = v.videoWidth / v.videoHeight / (el.clientWidth / el.clientHeight);
    const off = Math.max(k, 1 / k);
    // A picture handed to a transition carries words to its very edge: a slight stretch is kinder than a cut.
    v.style.objectFit = off > 1.3 ? 'contain' : !this.whole ? 'cover' : off < 1.16 ? 'fill' : 'contain';
  }
  /** Be at t of a piece that lasts `length` seconds. */
  follow(t: number, length: number, playing: boolean, rate: number) {
    const { video: v } = this;
    if (!this.ready || !v.duration) return;
    const k = v.duration / Math.max(0.1, length);
    const goal = Math.min(v.duration - 0.02, Math.max(0, t * k));
    const off = goal - v.currentTime;
    if (playing && t < length - 0.05) {
      v.playbackRate = Math.max(0.1, Math.min(4, rate * k * (1 + Math.max(-0.25, Math.min(0.25, off)))));
      if (Math.abs(off) > 0.35 && !v.seeking) v.currentTime = goal;
      if (v.paused && performance.now() - this.asked > 400) {
        this.asked = performance.now();
        v.play().catch(() => { /* not allowed to play by itself: the seeks above keep it moving */ });
      }
      if (v.paused && Math.abs(off) > 0.03 && !v.seeking) v.currentTime = goal;
      return;
    }
    if (!v.paused) v.pause();
    if (Math.abs(off) > 0.012 && !v.seeking) v.currentTime = goal;
  }
  /** What it shows now, as a picture that stays. */
  still(limit = 1600) {
    const { video: v, el } = this;
    const c = h('canvas');
    const k = Math.min(devicePixelRatio || 1, limit / Math.max(1, el.clientWidth, el.clientHeight));
    c.width = Math.max(1, Math.round(el.clientWidth * k));
    c.height = Math.max(1, Math.round(el.clientHeight * k));
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    const x = c.getContext('2d')!;
    x.fillStyle = el.style.background;
    x.fillRect(0, 0, c.width, c.height);
    if (v.style.objectFit === 'fill') { x.drawImage(v, 0, 0, c.width, c.height); return h('div', { style: { position: 'absolute', inset: '0' } }, c); }
    const s = Math[v.style.objectFit === 'cover' ? 'max' : 'min'](c.width / v.videoWidth, c.height / v.videoHeight);
    x.drawImage(v, (c.width - v.videoWidth * s) / 2, (c.height - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
    return h('div', { style: { position: 'absolute', inset: '0' } }, c);
  }
  destroy() {
    this.video.pause();
    this.video.removeAttribute('src');
    this.el.remove();
  }
}
const reels = new WeakMap<object, Reel>();
export const reelOf = (piece: Piece<any>) => reels.get(piece);

/** Whenever the live piece cannot use the graphics card, its film takes the stage, as long as nobody has changed the piece. */
export function backed(piece: Piece<any>, entry: Entry) {
  const shipped = () => !piece.options.score && Object.entries(entry.create.def.params).every(([k, p]: [string, any]) => JSON.stringify((piece.options as Record<string, unknown>)[k]) === JSON.stringify(entry.options[k] ?? p.default));
  let reel: Reel | null = null;
  let size: ResizeObserver | null = null;
  const check = () => {
    const want = piece.failed && Reel.has(entry) && shipped();
    if (want && !reel) {
      reel = new Reel(entry, piece.root.clientWidth / Math.max(1, piece.root.clientHeight));
      reels.set(piece, reel);
      piece.root.insertBefore(reel.el, piece.root.lastElementChild);
      size = new ResizeObserver(() => reel?.fit());
      size.observe(reel.el);
      reel.video.addEventListener('loadeddata', sync);
      sync();
    } else if (!want && reel) {
      size?.disconnect();
      reel.destroy();
      reels.delete(piece);
      reel = null;
    }
  };
  const sync = () => reel?.follow(piece.time, piece.duration, piece.playing, piece.rate * Number(piece.options.speed || 1));
  piece.on('fail', () => queueMicrotask(check));
  piece.on('recover', check);
  piece.on('change', check);
  piece.on('tick', sync);
  piece.on('pause', sync);
  check();
}
