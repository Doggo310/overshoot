import { flag, num, type Params } from './params';

/** Every layout piece understands these on top of its own options. Spread them into `params`. */
export const scrollParams = {
  scroll: flag(false, '由捲動推進', { hint: '放進網頁時打開：畫面黏在視窗上，捲到哪裡就演到哪裡' }),
  screens: num(4, '捲動長度', { min: 1.5, max: 12, step: 0.5, unit: '個視窗高', hint: '從頭演到尾要捲多遠；越長越從容' }),
} satisfies Params;
export type ScrollOptions = { scroll: boolean; screens: number };

export interface ScrollHooks {
  root: HTMLElement;
  opts(): ScrollOptions;
  /** How far the reader has come, 0..1. Called on every frame in which it changes. */
  moved(share: number): void;
}
export interface ScrollHandle {
  /** Options changed. */
  update(): void;
  dispose(): void;
}
export type ScrollKit = (hooks: ScrollHooks) => ScrollHandle;

/**
 * The page's own scrolling drives the piece: nothing is hijacked, so wheel, keyboard, touch, the scroll bar and
 * "find on page" keep working. The stage sticks to the window while a tall block scrolls behind it. A short lag
 * takes the steps out of a mouse wheel; it is the only thing added.
 */
export const scrollKit: ScrollKit = ({ root, opts, moved }) => {
  let track: HTMLElement | null = null;
  let css = '';
  let shown = -1;
  let raf = 0;
  let before = 0;
  const where = () => {
    const r = track!.getBoundingClientRect();
    return Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - root.clientHeight)));
  };
  const step = (now: number) => {
    raf = 0;
    if (!track) return;
    const want = where(), dt = Math.min(0.05, before ? (now - before) / 1000 : 0.016);
    before = now;
    // The first look and big jumps (an anchor, the End key) are taken as they are.
    if (shown < 0 || Math.abs(want - shown) > 0.4 || matchMedia('(prefers-reduced-motion: reduce)').matches) shown = want;
    else shown += (want - shown) * (1 - Math.exp(-dt / 0.08));
    if (Math.abs(want - shown) < 0.0002) shown = want;
    moved(shown);
    if (shown !== want) raf = requestAnimationFrame(step);
    else before = 0;
  };
  const look = () => { if (track && !raf) raf = requestAnimationFrame(step); };
  // Capturing: whichever element scrolls, the window or a panel of the page, is heard.
  addEventListener('scroll', look, { capture: true, passive: true });
  addEventListener('resize', look);
  const update = () => {
    const { scroll, screens } = opts();
    if (scroll && !track) {
      track = document.createElement('div');
      track.style.cssText = 'position:relative;';
      css = root.style.cssText;
      root.style.cssText += 'position:sticky;top:0;height:100vh;height:100svh;';
      root.before(track);
      track.append(root);
    } else if (!scroll && track) {
      track.before(root);
      track.remove();
      track = null;
      root.style.cssText = css;
      shown = -1;
    }
    if (track) { track.style.height = `${screens * 100}vh`; look(); }
  };
  update();
  return {
    update,
    dispose() {
      removeEventListener('scroll', look, { capture: true });
      removeEventListener('resize', look);
      cancelAnimationFrame(raf);
      track?.remove();
      track = null;
    },
  };
};
