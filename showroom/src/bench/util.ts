import type { Key } from '../../../src/core';
import type { Session } from '../session';
import { spring } from '../lib/dom';
import { signal, type Signal } from '../lib/signal';

/* ---- time ---- */
export const FPS = 60;
export const toFrame = (t: number) => Math.round(t * FPS);
/** Nearest whole frame, short enough to read in copied code. */
export const onFrame = (t: number) => +(Math.round(t * FPS) / FPS).toFixed(4);
/** Time is said one way everywhere: seconds with two decimals. Frames are counted separately, 60 to a second. */
export const clock = (t: number) => (Math.max(0, toFrame(t)) / FPS).toFixed(2);
export const seconds = (t: number) => `${clock(t)} 秒`;
/** The spacing chart draws every second frame, like a chart drawn "on twos". */
export const TWOS = 2;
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

/**
 See what you did. After an edit the segment it touched plays once, with a breath either side; with
 `loop` on it goes round until told otherwise. Any other hand on the transport takes over at once.
*/
const BREATH = 0.2;
interface Run { a: number; z: number; rest: number | null }
export interface Audition {
  /** 循環此段 */
  readonly loop: Signal<boolean>;
  /** Show the segment that was just edited; the open one when nothing else is named. */
  show(at?: { track: string; index: number; whole?: boolean }): void;
  cancel(): void;
}
const auditions = new WeakMap<Session, Audition>();
export function audition(session: Session): Audition {
  const known = auditions.get(session);
  if (known) return known;
  const { piece } = session;
  const loop = signal(false);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let run: Run | null = null;
  let own = false; // these seeks and pauses are ours
  const mine = (fn: () => void) => { own = true; try { fn(); } finally { own = false; } };

  /** From the first unit's start to the last unit's end. */
  function span(at?: { track: string; index: number; whole?: boolean }): { from: number; to: number } | null {
    const open = openSegment(session);
    const track = at?.track ?? open?.id;
    const t = track !== undefined ? piece.score.tracks[track] : undefined;
    if (!t || t.keys.length < 2) return null;
    const i = clamp(at?.index ?? open!.index, 0, t.keys.length - 2);
    const lag = (t.each ?? 0) * (Math.max(1, t.count ?? piece.units) - 1);
    const [first, last] = at?.whole ? [t.keys[0], t.keys[t.keys.length - 1]] : [t.keys[i], t.keys[i + 1]];
    const top = piece.duration - 1 / FPS;
    return { from: clamp(first.t, 0, top), to: clamp(last.t + Math.max(0, lag), 0, top) };
  }
  function start(s: { from: number; to: number }, rest: number | null) {
    const top = piece.duration - 1 / FPS;
    run = { a: Math.max(0, s.from - BREATH), z: Math.min(top, Math.max(s.to + BREATH, s.from + 0.35)), rest };
    mine(() => { piece.seek(run!.a); piece.play(); });
  }
  const api: Audition = {
    loop,
    show(at) {
      const s = span(at);
      if (!s) return;
      const ours = run !== null && run.rest !== null; // the last replay is still going
      const going = piece.playing && !ours;
      if (calm.matches) { seek(session, onFrame((s.from + s.to) / 2)); return; }
      if (loop()) return start(s, null);
      // Someone studying one frame of the segment gets that frame back; otherwise it rests where the move ends.
      const kept = ours ? run!.rest! : piece.time;
      if (going) { run = null; mine(() => { piece.seek(Math.max(0, s.from - BREATH)); piece.play(); }); return; }
      start(s, onFrame(kept > s.from && kept < s.to ? kept : s.to));
    },
    cancel() { run = null; },
  };
  piece.on('tick', () => {
    if (!run || own || !piece.playing) return;
    if (piece.time < run.z && piece.time > run.a - 0.1) return;
    const { rest, a } = run;
    if (rest === null) mine(() => { piece.seek(a); piece.play(); });
    else { run = null; mine(() => { piece.pause(); seek(session, rest); }); }
  });
  piece.on('pause', () => { if (!own && run) { if (run.rest !== null) run = null; } });
  loop.watch((on) => {
    if (on) { const s = span(); if (s && !calm.matches) start(s, null); else loop.set(false); } else run = null;
  }, false);
  // Another segment, another loop; an undo may have moved the edges.
  session.segment.watch(() => { if (loop()) { const s = span(); if (s) start(s, null); } }, false);
  session.version.watch(() => {
    const s = run && run.rest === null ? span() : null;
    if (s && run) { run.a = Math.max(0, s.from - BREATH); run.z = Math.min(piece.duration - 1 / FPS, s.to + BREATH); }
  }, false);
  auditions.set(session, api);
  return api;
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
/** Nothing to bend: it waits, or it goes from a value to the same value. */
export const flat = (keys: readonly Key[], i: number) => keys[i].e === 'hold' || keys[i].v === keys[i + 1].v;
/** Something worth looking at before anyone chose: the longest segment that has a shape. */
export function openDefault(session: Session) {
  if (openSegment(session)) return;
  let best = -1;
  for (const [track, { keys }] of Object.entries(session.piece.score.tracks)) {
    for (let i = 0; i < keys.length - 1; i++) {
      const shaped = keys[i].e && keys[i].e !== 'linear';
      const len = flat(keys, i) ? 0 : (keys[i + 1].t - keys[i].t) * (shaped ? 1 : 0.1);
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

/** One drag: edits at most once a frame, one undo step, and the segment replays when the hand lets go. */
export function stroke(b: Bag, session: Session) {
  let last: (() => void) | null = null;
  const flush = perFrame(b, () => { last?.(); });
  const end = () => {
    if (!last) return false;
    last();
    last = null;
    session.commit();
    return true;
  };
  b.add(end);
  return {
    move(fn: () => void) {
      if (!last) session.begin();
      last = fn;
      flush();
    },
    /** True when something was edited. */
    end,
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

/** The interface face; set `font-variant-numeric: tabular-nums` where figures change. */
export const UI = '"OS Grotesk", "OS Sans TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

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
