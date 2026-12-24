import { ease } from '../../../src/core/ease';
import { h, s } from '../lib/dom';

/**
 * The name does what it says. The ticks are an animator's spacing chart: where the last letter was
 * on each frame of its move, close together where it is slow, past the mark where it overshoots.
 */
export function createWordmark(onpress?: () => void) {
  const word = 'Overshoot';
  const FRAMES = 15;
  const letters = [...word].map((c) => h('i', null, c));
  const chart = s('svg', { 'aria-hidden': 'true', height: 12 });
  const el = h('a.wordmark', { href: '#', 'aria-label': 'Overshoot' }, h('span.letters', { 'aria-hidden': 'true' }, letters), chart);
  // Out fast, well past the mark, back, rest.
  const travel = (p: number) => ease({ spring: [0.8, 0.27] }, p);
  let width = 0;
  let homes: number[] = [];
  let raf = 0;
  const ticks = Array.from({ length: FRAMES + 1 }, () => s('path'));
  chart.append(...ticks);

  function measure() {
    letters.forEach((l) => (l.style.transform = ''));
    homes = letters.map((l) => l.offsetLeft);
    width = letters[letters.length - 1].offsetLeft + letters[letters.length - 1].offsetWidth;
    chart.setAttribute('width', String(Math.ceil(width * 1.4)));
    const inked: number[] = [Math.round(width) + 0.5];
    ticks.forEach((t, i) => {
      const x = Math.max(0.5, Math.round(width * travel(i / FRAMES)) + 0.5);
      // Frames that land on top of each other share a tick; the mark itself always keeps its own.
      const free = i === FRAMES || inked.every((o) => Math.abs(o - x) >= 3);
      if (free) inked.push(x);
      t.setAttribute('d', !free ? '' : `M${x} 0V${i === FRAMES ? 12 : i % 4 === 0 ? 8 : 5}`);
    });
  }
  function draw(p: number) {
    const last = homes.length - 1;
    // The last letter leads and drags the others: each one trails it by a little.
    letters.forEach((l, i) => {
      const lag = Math.max(0, p - (last - i) * 0.012);
      l.style.transform = p >= 1 ? '' : `translateX(${(homes[i] * (travel(Math.min(1, lag)) - 1)).toFixed(2)}px)`;
    });
    ticks.forEach((t, i) => t.setAttribute('opacity', i / FRAMES <= p + 1e-3 ? '1' : '0.18'));
  }
  function run() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cancelAnimationFrame(raf);
    let t0 = 0;
    const step = (now: number) => {
      t0 ||= now;
      const p = Math.min(1, (now - t0) / 820);
      draw(p);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  el.addEventListener('pointerdown', run);
  el.addEventListener('click', (e) => { e.preventDefault(); if (!(e as PointerEvent).pointerType) run(); onpress?.(); });
  requestAnimationFrame(measure);
  addEventListener('resize', () => { measure(); draw(1); });
  void document.fonts?.load('600 17px "OS Grotesk"').then(() => { measure(); draw(1); }, () => {});
  return { el, run };
}
