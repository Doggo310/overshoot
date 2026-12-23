import type { Key } from '../../../src/core';
import type { Session } from '../session';
import { spring } from '../lib/dom';

/* ---- time ---- */
export const FPS = 60;
export const toFrame = (t: number) => Math.round(t * FPS);
/** Nearest whole frame, short enough to read in copied code. */
export const onFrame = (t: number) => +(Math.round(t * FPS) / FPS).toFixed(4);
const two = (n: number) => String(n).padStart(2, '0');
/** 3.45 s → 03:27, seconds and frames. */
export const timecode = (t: number) => {
  const f = Math.max(0, toFrame(t));
  return `${two(Math.floor(f / FPS))}:${two(f % FPS)}`;
};
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const num = (v: number, digits = 2) => {
  const s = v.toFixed(digits);
  return digits ? s.replace(/\.?0+$/, '').replace(/^-0$/, '0') : s;
};

/* Seeking only repaints when the stage is on screen, so the panels also hear about it directly. */
const heard = new WeakMap<Session, Set<() => void>>();
export function seek(session: Session, t: number) {
  session.piece.seek(clamp(t, 0, session.piece.duration));
  heard.get(session)?.forEach((fn) => fn());
}
/** Calls back whenever the time shown may have moved. */
export function onTime(session: Session, fn: () => void): () => void {
  let set = heard.get(session);
  if (!set) heard.set(session, (set = new Set()));
  set.add(fn);
  const offs = (['tick', 'loop', 'take', 'end'] as const).map((e) => session.piece.on(e, fn));
  return () => {
    set.delete(fn);
    offs.forEach((o) => o());
  };
}
/** Pausing lands on a whole frame, so the timecode is always the truth. */
export function halt(session: Session) {
  session.piece.pause();
  seek(session, toFrame(session.piece.time) / FPS);
}

/* ---- keys ---- */
/** The keys and segment open in the curve editor, or null when an undo took them away. */
export function openSegment(session: Session): { id: string; index: number; keys: Key[] } | null {
  const s = session.segment();
  const track = s && session.piece.score.tracks[s.track];
  if (!s || !track || track.keys.length < 2) return null;
  return { id: s.track, index: clamp(s.index, 0, track.keys.length - 2), keys: track.keys };
}
/** Something worth looking at before anyone chose: the longest segment that is not a plain drift. */
export function openDefault(session: Session) {
  if (openSegment(session)) return;
  let best = -1;
  for (const [track, { keys }] of Object.entries(session.piece.score.tracks)) {
    for (let i = 0; i < keys.length - 1; i++) {
      const shaped = keys[i].e && keys[i].e !== 'linear' && keys[i].e !== 'hold';
      const len = (keys[i + 1].t - keys[i].t) * (shaped ? 1 : 0.1);
      if (len > best) { best = len; session.segment.set({ track, index: i }); }
    }
  }
}

/* ---- life cycle ---- */
/** Collects everything that has to be undone. */
export function bag() {
  const offs: (() => void)[] = [];
  return {
    add(...fns: (() => void)[]) { offs.push(...fns); },
    on<E extends Event>(target: EventTarget, type: string, fn: (e: E) => void, o?: AddEventListenerOptions) {
      target.addEventListener(type, fn as EventListener, o);
      offs.push(() => target.removeEventListener(type, fn as EventListener, o));
    },
    empty() { while (offs.length) offs.pop()!(); },
  };
}
export type Bag = ReturnType<typeof bag>;

/** Run at most once per frame, however often it is asked for. */
export function perFrame(b: Bag, fn: () => void) {
  let id = 0;
  b.add(() => cancelAnimationFrame(id));
  return () => { id ||= requestAnimationFrame(() => { id = 0; fn(); }); };
}

/**
 * One drag = one undo step. The session joins edits less than a second apart, so a hand that rests
 * mid-drag repeats its last value to keep the step open.
 */
export function stroke(b: Bag) {
  let last: (() => void) | null = null;
  let timer = 0;
  const flush = perFrame(b, () => { last?.(); });
  const end = () => { clearInterval(timer); timer = 0; last = null; };
  b.add(end);
  return {
    move(fn: () => void) {
      last = fn;
      flush();
      timer ||= setInterval(() => last?.(), 350) as unknown as number;
    },
    end() { last?.(); end(); },
  };
}

/* ---- touch ---- */
let buzzed = 0;
/** A tick in the hand, at most ~30 a second: a motor that is asked for more just hums. */
export function buzz(ms: number) {
  const now = performance.now();
  if (now - buzzed < 32 || !navigator.vibrate || !navigator.userActivation?.hasBeenActive) return;
  buzzed = now;
  navigator.vibrate(ms);
}

/** A key that goes down under the finger and comes back with a little life. Drives --p. */
export function pressable(el: HTMLElement, b: Bag) {
  const sp = spring(0, (x) => el.style.setProperty('--p', x.toFixed(3)), { stiffness: 900, damping: 30 });
  const up = () => sp.to(0);
  b.on<PointerEvent>(el, 'pointerdown', (e) => { if (!e.button) sp.to(1); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.on(el, t, up);
  b.on<KeyboardEvent>(el, 'keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') sp.to(1); });
  b.on(el, 'keyup', up);
  b.add(sp.stop);
}

/* ---- canvas ---- */
/** Token colours for canvas, re-read when the theme changes. */
export function palette(el: HTMLElement, b: Bag, changed: () => void) {
  const c = { ground: '', panel: '', raised: '', well: '', ink: '', ink2: '', ink3: '', line: '', edge: '', now: '', past: '', ahead: '', dark: false };
  const read = () => {
    const css = getComputedStyle(el);
    const v = (n: string) => css.getPropertyValue(n).trim();
    Object.assign(c, {
      ground: v('--ground'), panel: v('--panel'), raised: v('--raised'), well: v('--well'), ink: v('--ink'), ink2: v('--ink-2'),
      ink3: v('--ink-3'), line: v('--line'), edge: v('--edge'), now: v('--now'), past: v('--past'), ahead: v('--ahead'),
      dark: css.colorScheme === 'dark',
    });
  };
  const again = () => { read(); changed(); };
  b.on(matchMedia('(prefers-color-scheme: dark)'), 'change', again);
  const seen = new MutationObserver(again);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  b.add(() => seen.disconnect());
  b.on(document.fonts, 'loadingdone', changed);
  return { c, read };
}
export type Palette = ReturnType<typeof palette>['c'];

/** A hex token with some transparency. */
export const fade = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${a.toFixed(3)})`;
};

/** B612's figures all share one width, so numbers need no monospace. */
export const UI = '"OS B612", "OS Sans TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

/** Match a canvas to its box at device resolution; returns a context scaled to CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(3, devicePixelRatio || 1);
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}
/** Tracks an element's size without reading layout while drawing. */
export function sized(el: HTMLElement, b: Bag, fn: (w: number, h: number) => void) {
  const ro = new ResizeObserver(([e]) => fn(e.contentRect.width, e.contentRect.height));
  ro.observe(el);
  b.add(() => ro.disconnect());
}
