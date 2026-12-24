import type { Params, Piece, ScoreEdit } from '../../../src/core';
import type { Entry } from '../entry';
import { h, spring } from '../lib/dom';
import { backed, Reel, reelOf } from '../lib/reel';
import type { Work } from '../panel/link';
import { Session } from '../session';
import type { Rect } from './compose';

/** Copy what the piece has on screen right now. Free: it reads the canvas in the frame that drew it. */
export function freeze(piece: Piece<any>, limit = 1600): Promise<HTMLElement> {
  const copy = () => {
    const reel = reelOf(piece);
    if (reel?.showing) return reel.still(limit);
    const art = piece.root.lastElementChild as HTMLElement;
    const out = art.cloneNode(true) as HTMLElement;
    const from = art.querySelectorAll('canvas');
    out.querySelectorAll('canvas').forEach((c, i) => {
      const k = Math.min(1, limit / Math.max(1, from[i].width, from[i].height));
      c.width = Math.max(1, Math.round(from[i].width * k));
      c.height = Math.max(1, Math.round(from[i].height * k));
      if (from[i].width && from[i].height) c.getContext('2d')?.drawImage(from[i], 0, 0, c.width, c.height);
    });
    return out;
  };
  return new Promise((done) => {
    const off = piece.on('tick', () => { off(); clearTimeout(late); done(copy()); });
    if (!piece.playing) piece.seek(piece.time);
    const late = setTimeout(() => { off(); done(piece.ghost(piece.time)); }, 120);
  });
}

/**
 * One piece on the wall. `art` is the element the live piece lives in: it hangs in `window` here and
 * travels to the bench when the piece is opened, so the piece itself never notices.
 */
export class Print {
  readonly art = h('div.art');
  readonly window = h('div.window');
  readonly caption: HTMLElement;
  readonly el: HTMLElement;
  readonly tick = h('i.phase');
  piece: Piece<any> | null = null;
  session: Session | null = null;
  /** The live piece is on the bench; its place on the wall stays empty. */
  get away() { return this.out; }
  set away(v) { this.out = v; this.el.classList.toggle('away', v); }
  private out = false;
  /** Overlaps the viewport. */
  seen = false;
  /** 0..1: how much room it asks for. */
  interest = 0;
  readonly lean = spring(0, (x) => { this.interest = x; this.onlean(); }, { stiffness: 210, damping: 21 });
  onlean = () => {};
  /** Size the art is laid out at. Hovering only scales and crops it: nothing re-lays out mid-motion. */
  private rest = { w: 0, h: 0 };
  private strip = 0;
  private poster: HTMLElement | null = null;
  private saved: { options: Record<string, unknown>; edit?: ScoreEdit } = { options: {} };
  /** Seconds it starts after the wall's clock. Pictures that change all at once would drown each other out. */
  delay = 0;
  private cycle = { length: 1, rest: 0.6, speed: 1 };
  private lastSeek = 0;
  private lastT = NaN;
  private hold: ReturnType<typeof setInterval> | undefined;

  readonly entry: Entry;

  constructor(entry: Entry) {
    this.entry = entry;
    const { id, name, line, ground } = entry;
    this.window.style.background = ground;
    this.window.append(this.art, h('a.open', { href: `#${id}`, 'aria-label': `${name}：${line}`, draggable: 'false' }));
    this.caption = h('p.caption', { 'aria-hidden': 'true' }, h('b', null, entry.latin), h('b', null, name), h('span', null, line));
    this.el = h('article.print', { 'data-piece': id }, this.window, this.tick, this.caption);
    // A first guess at the loop, so the master ruler is complete before every piece has been built.
    const { def } = entry.create;
    const all: Record<string, unknown> = { speed: 1, rest: 0.6, exit: true, loop: true, seed: 1 };
    for (const [k, p] of Object.entries(def.params as Params)) all[k] = p.default;
    Object.assign(all, entry.options);
    try { this.cycle = { length: def.score(all as never, 4).end, rest: Number(all.rest), speed: Number(all.speed) }; } catch { /* the real one follows */ }
  }

  /** How tall the caption is at a width; on a phone it takes only what its words need. */
  measure(width: number) {
    this.el.style.width = `${width}px`;
    return this.caption.offsetHeight;
  }
  /** Rest size of the picture, without its caption. */
  get size() { return this.rest; }

  hang(r: Rect, strip: number) {
    this.strip = strip;
    this.el.classList.toggle('bleeds', r.x < 0);
    this.rest = { w: Math.round(r.w), h: Math.round(r.h - strip) };
    if (!this.away) this.fit();
    this.place(r);
  }
  /** Give the art its size on the wall. */
  fit() {
    this.art.style.cssText = `position:absolute;left:50%;top:50%;width:${this.rest.w}px;height:${this.rest.h}px;`;
  }
  place(r: Rect) {
    const s = this.el.style;
    const height = r.h - this.strip;
    s.transform = `translate(${r.x}px, ${r.y}px)`;
    s.width = `${r.w}px`;
    s.height = `${r.h}px`;
    this.window.style.height = `${height}px`;
    this.tick.style.top = `${height}px`;
    this.width = r.w;
    if (!this.away && this.rest.w) {
      const k = Math.max(r.w / this.rest.w, height / this.rest.h);
      this.art.style.transform = `translate(-50%, -50%) scale(${Math.abs(k - 1) < 1e-4 ? 1 : k})`;
    }
  }
  private width = 0;

  /** Bring the piece to life in its art element, with whatever the visitor changed last time. */
  mount() {
    if (this.piece) return;
    const { entry, saved } = this;
    try {
      this.piece = entry.create(this.art, { ...entry.options, loop: true, exit: true, ...saved.options, score: saved.edit } as never);
    } catch (e) {
      console.error(`overshoot: ${entry.id} could not start`, e);
      this.caption.children[2].textContent = '這件作品在這個瀏覽器開不起來。';
      return;
    }
    const piece = this.piece;
    const read = () => {
      this.cycle = { length: piece.duration, rest: Number(piece.options.rest) || 0, speed: Number(piece.options.speed) || 1 };
      this.onchange();
    };
    piece.on('change', () => queueMicrotask(read));
    this.lastT = NaN;
    // The wall decides when it starts. Under reduced motion it hangs as its poster frame.
    const { def } = entry.create;
    piece.seek(matchMedia('(prefers-reduced-motion: reduce)').matches ? piece.score.hold * (def.poster ?? 1) : 0);
    backed(piece, entry);
    this.rested?.destroy();
    this.rested = null;
    this.shown = false;
    void piece.ready.then(() => { read(); this.poster?.remove(); this.poster = null; if (piece === this.piece) { this.shown = true; this.curtain?.destroy(); this.curtain = null; } });
  }
  onchange = () => {};

  /** Shown from film because the machine has enough to do, not because anything is broken. */
  private rested: Reel | null = null;
  get resting() { return !!this.rested; }
  /** Let go of the graphics card and keep moving on film. */
  async rest4good() {
    if (this.away || this.touched || !Reel.has(this.entry) || !this.piece) return false;
    const reel = new Reel(this.entry, this.rest.w / Math.max(1, this.rest.h));
    this.art.append(reel.el);
    await new Promise<void>((f) => { reel.video.addEventListener('loadeddata', () => f(), { once: true }); setTimeout(f, 6000); });
    if (this.away || !this.piece || !reel.showing) { reel.destroy(); return false; }
    await this.unmount();
    this.rested = reel;
    this.art.append(reel.el);
    reel.fit();
    return true;
  }
  /** The film stands in until the piece has drawn its first frame. */
  private curtain: Reel | null = null;
  private shown = false;
  cover() {
    if (this.shown || this.curtain || this.rested || this.poster || this.away || this.touched || !Reel.has(this.entry) || this.piece?.failed) return;
    this.curtain = new Reel(this.entry, this.rest.w / Math.max(1, this.rest.h));
    this.art.append(this.curtain.el);
  }
  /** Ask a stranded piece, or one on film, to go live again. */
  retry() {
    if (this.piece?.failed) this.piece.retry();
    else if (this.rested) this.mount();
  }
  get state(): '即時' | '錄影' | '簡化版' | '還沒載入' {
    if (this.rested) return '錄影';
    if (!this.piece) return '還沒載入';
    return this.piece.failed ? (reelOf(this.piece)?.showing ? '錄影' : '簡化版') : '即時';
  }
  get report() {
    const { piece } = this;
    if (!piece) return this.rested ? 'film, to spare the machine' : 'not loaded';
    const sizes = [...piece.root.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`).join(' ');
    return `${piece.failed ? `FAILED ${piece.why}` : 'live'} t=${piece.time.toFixed(2)} ${sizes}`;
  }

  /** Take the piece down but leave its last frame hanging. */
  async unmount() {
    const { piece, session } = this;
    if (!piece || this.away) return;
    if (session) this.saved = { options: session.options(), edit: session.edit() };
    this.piece = null;
    this.session = null;
    const last = this.last ?? piece.ghost(piece.time);
    this.last = null;
    this.poster?.remove();
    this.poster = h('div.poster', null, last);
    this.art.append(this.poster);
    if (session) session.destroy();
    else piece.destroy();
  }
  /** Frame kept from the moment the print left the view. */
  private last: HTMLElement | null = null;
  async leave() {
    if (this.piece && !this.away) this.last = await freeze(this.piece, 720).catch(() => null);
  }

  /** Someone else's version, from a link. */
  bring(work: Work) {
    if (this.session) return this.session.applyPreset({ ...work.options, score: work.edit });
    this.saved = { options: work.options, edit: work.edit };
    this.piece?.set({ ...work.options, score: work.edit } as never);
  }

  /** The session is kept with the print: edits and undo survive a trip back to the wall. */
  open(): Session | null {
    this.curtain?.destroy();
    this.curtain = null;
    this.mount();
    if (!this.piece) return null;
    this.piece.rate = 1;
    return (this.session ??= this.adopt(this.piece));
  }
  private adopt(piece: Piece<any>) {
    const s = new Session(this.entry, this.art, piece);
    s.options.set(this.saved.options);
    s.edit.set(this.saved.edit);
    return s;
  }
  get touched() {
    const s = this.session;
    return s ? Object.keys(s.options()).length > 0 || !!s.edit() : Object.keys(this.saved.options).length > 0 || !!this.saved.edit;
  }

  /* ---- following the wall's clock ---- */

  /** Length of one loop in wall seconds, and where its entrance ends. */
  get loop() {
    const { length, rest, speed } = this.cycle;
    return { period: (length + rest) / speed, length: length / speed };
  }
  private phase(t: number) {
    const { length, rest, speed } = this.cycle;
    const p = length + rest;
    return ((((t - this.delay) * speed) % p) + p) % p;
  }
  /** Where the wall's clock would have to be for this piece to be where it is now. */
  clockFor(t: number) {
    if (!this.piece) return t;
    const { length, rest, speed } = this.cycle;
    const p = (length + rest) / speed;
    let d = this.piece.time / speed - this.phase(t) / speed;
    d -= Math.round(d / p) * p;
    return t + d;
  }
  drive(t: number, mode: 'run' | 'scrub' | 'rest', order: number) {
    const u = this.phase(t);
    const { length, rest } = this.cycle;
    this.tick.style.transform = `translateX(${(Math.min(u, length) / length) * (this.width - 2)}px)`;
    const { piece } = this;
    this.curtain?.follow(Math.min(u, length), length, mode === 'run', this.cycle.speed);
    if (this.rested && this.seen) this.rested.follow(Math.min(u, length), length, mode === 'run', this.cycle.speed);
    if (!piece || this.away || !this.seen) return;
    const resting = u >= length;
    if (mode === 'run') {
      let d = u - piece.time;
      const p = length + rest;
      if (resting && piece.time > length - 0.06) d = 0;
      d -= Math.round(d / p) * p;
      if (piece.playing && Math.abs(d) < 0.3) { piece.rate = 1 + Math.max(-0.3, Math.min(0.3, d * 2.5)); return; }
      piece.rate = 1;
      if (resting) { if (piece.playing || piece.time < length) piece.seek(length); return; }
      piece.seek(u);
      piece.play();
      return;
    }
    const now = performance.now();
    const at = Math.min(u, length);
    if (mode === 'rest') {
      if (at !== piece.time || piece.playing) { piece.seek(at); piece.seek(at); }
      // Once the reel stops every piece redraws at full quality: one after the other, never all at once.
      const until = now + order * 130;
      clearInterval(this.hold);
      this.hold = setInterval(() => {
        if (performance.now() > until || piece !== this.piece || piece.playing || this.away) clearInterval(this.hold);
        else piece.seek(piece.time);
      }, 80);
      return;
    }
    if (at === this.lastT && now - this.lastSeek < 70 && !piece.playing) return;
    if (now - this.lastSeek > 85) piece.seek(at); // a second call in a row tells the piece this is a scrub
    piece.seek(at);
    this.lastSeek = now;
    this.lastT = at;
  }
}
