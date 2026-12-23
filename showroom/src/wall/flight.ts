import { h, spring } from '../lib/dom';
import type { Rect } from './compose';

/** A still of the piece, held in place while the page behind it changes. */
export function hold(before: HTMLElement, r: Rect) {
  const el = h('div.flight', { 'aria-hidden': 'true' }, h('div.pane', { style: { width: `${r.w}px`, height: `${r.h}px`, transform: `translate(${r.x}px, ${r.y}px)` } }, before));
  document.body.append(el);
  return el;
}

/**
 * Carries a live element from one frame on screen to another. The element already has its final
 * size, so it is laid out once; the window around it opens or closes on a spring, and a picture of
 * how it looked at the start lies on top for the first moments.
 */
export function fly(o: { art: HTMLElement; before: HTMLElement | null; from: Rect; to: Rect; land: () => void }) {
  const pane = (r: Rect, ...kids: HTMLElement[]) => h('div.pane', { style: { width: `${r.w}px`, height: `${r.h}px` } }, ...kids);
  const live = pane(o.to, o.art);
  const old = o.before ? pane(o.from, o.before) : null;
  const sky = h('div.flight', { 'aria-hidden': 'true' }, live, old);
  document.body.append(sky);
  let win = o.from;
  let done = false;

  const cover = (el: HTMLElement, n: Rect) => {
    const k = Math.max(win.w / n.w, win.h / n.h);
    const [cx, cy] = [win.x + win.w / 2, win.y + win.h / 2];
    const [ix, iy] = [(n.w - win.w / k) / 2, (n.h - win.h / k) / 2];
    el.style.transform = `translate(${cx - n.w / 2}px, ${cy - n.h / 2}px) scale(${k})`;
    el.style.clipPath = `inset(${Math.max(0, iy)}px ${Math.max(0, ix)}px)`;
  };
  const draw = (p: number) => {
    const mix = (a: number, b: number) => a + (b - a) * p;
    win = { x: mix(o.from.x, o.to.x), y: mix(o.from.y, o.to.y), w: Math.max(8, mix(o.from.w, o.to.w)), h: Math.max(8, mix(o.from.h, o.to.h)) };
    cover(live, o.to);
    if (old) {
      cover(old, o.from);
      old.style.opacity = String(Math.max(0, 1 - Math.max(0, p - 0.06) / 0.26));
    }
  };
  const finish = () => {
    if (done) return;
    done = true;
    s.stop();
    o.land();
    sky.remove();
  };
  const s = spring(0, (p) => { draw(p); if (p === 1) finish(); }, { stiffness: 230, damping: 25 });
  draw(0);
  // One frame for the piece to redraw at its new size, hidden behind the old picture.
  requestAnimationFrame(() => { if (!done) s.to(1); });
  return {
    finish,
    /** Where it is right now, for turning round in mid-air. */
    get window() { return win; },
  };
}
export type Flight = ReturnType<typeof fly>;

/** The bench measures itself before it sizes its frame, so the landing spot can take a frame or two. */
export async function settled(el: Element): Promise<Rect> {
  for (let i = 0; i < 12; i++) {
    const r = rectOf(el);
    if (r.w > 20 && r.h > 20) return r;
    await new Promise((f) => requestAnimationFrame(f));
  }
  return { x: 0, y: 0, w: innerWidth, h: innerHeight / 2 };
}

export const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
