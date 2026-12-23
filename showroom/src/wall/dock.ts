import { h, s, spring } from '../lib/dom';
import type { Clock } from './clock';
import type { Print } from './print';

const FONT = '"OS B612", "OS Sans TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

/**
 * The master transport: an endless tape under a fixed needle. Every print has a lane on it, one bar
 * per loop, in the colour of its ground, so the ruler is also the score of the wall.
 */
export function createDock(clock: Clock, prints: Print[]) {
  const canvas = h('canvas');
  const tape = h('div.tape', {
    role: 'slider', tabindex: 0, 'aria-label': '總時間軸', 'aria-valuemin': 0, 'aria-valuemax': 3600, 'aria-valuenow': 0,
  }, canvas);
  const icon = s('svg', { viewBox: '0 0 24 24', width: 24, height: 24 }, s('path', { d: '' }), s('path', { d: '' }));
  const play = h('button.master', { type: 'button', onclick: () => clock.toggle() }, icon);
  const el = h('footer.dock', null, play, tape);
  const [left, right] = icon.querySelectorAll('path');

  // The two halves of the triangle pull apart into the bars of the pause sign.
  const glyph = spring(1, (p) => {
    const m = (a: number, b: number) => (a + (b - a) * p).toFixed(2);
    left.setAttribute('d', `M${m(6, 6)} ${m(4, 5)} L${m(12.6, 10)} ${m(8, 5)} L${m(12.6, 10)} ${m(16, 19)} L${m(6, 6)} ${m(20, 19)} Z`);
    right.setAttribute('d', `M${m(12, 14)} ${m(7.6, 5)} L${m(19.4, 18)} ${m(12, 5)} L${m(19.4, 18)} ${m(12, 19)} L${m(12, 14)} ${m(16.4, 19)} Z`);
  }, { stiffness: 520, damping: 30 });
  glyph.jump(1);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let lit: Print | null = null;
  let grip = 0;
  let drawn = '';
  let colors = { ink: '#000', ink2: '#333', ink3: '#555', now: '#f40', nowInk: '#000', panel: '#ccc', track: '#999' };
  const ctx = canvas.getContext('2d')!;
  const press = spring(0, (x) => { grip = x; draw(true); }, { stiffness: 600, damping: 32 });
  const scale = () => (W < 640 ? 48 : 112); // px per second

  function theme() {
    const c = getComputedStyle(el);
    const v = (n: string) => c.getPropertyValue(n).trim();
    colors = { ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), now: v('--now'), nowInk: v('--now-ink'), panel: v('--panel'), track: getComputedStyle(tape).backgroundColor };
    draw(true);
  }
  function draw(force = false) {
    if (!W) return;
    const { t } = clock;
    const key = t.toFixed(4) + (lit?.entry.id ?? '');
    if (!force && key === drawn) return;
    drawn = key;
    const px = scale();
    const x0 = W / 2;
    const at = (s: number) => x0 + (s - t) * px;
    const from = t - x0 / px;
    const to = t + (W - x0) / px;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Scale: tenths, halves, seconds.
    const base = 28;
    ctx.fillStyle = colors.panel;
    ctx.fillRect(0, 0, W, base);
    ctx.fillStyle = colors.ink3;
    for (let i = Math.ceil(from * 10); i <= to * 10; i++) {
      const long = i % 10 === 0 ? 11 : i % 5 === 0 ? 7 : 4;
      ctx.globalAlpha = i % 10 === 0 ? 1 : 0.6;
      ctx.fillRect(Math.round(at(i / 10) * dpr) / dpr, base - long, 1, long);
    }
    ctx.globalAlpha = 1;
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = colors.ink2;
    ctx.textBaseline = 'alphabetic';
    for (let i = Math.floor(from); i <= to; i++) ctx.fillText(String(i), at(i) + 5, base - 8);

    // Lanes.
    const n = prints.length;
    const top = base + 6;
    const pitch = Math.min(7, (H - top - 6) / n);
    ctx.fillStyle = colors.track;
    ctx.fillRect(0, base, W, H - base);
    prints.forEach((p, k) => {
      const { period, length } = p.loop;
      const y = top + k * pitch;
      const mine = lit === p;
      const tall = Math.max(2, pitch - 2 + grip * 1 + (mine ? 1 : 0));
      ctx.fillStyle = p.entry.ground;
      ctx.globalAlpha = lit && !mine ? 0.35 : 1;
      for (let c = Math.floor(from / period); c * period < to; c++) {
        const a = Math.max(-4, at(c * period));
        const b = Math.min(W + 4, at(c * period + length));
        if (b > a) ctx.fillRect(a, y - (mine ? 0.5 : 0), Math.max(1, b - a - 1), tall);
      }
    });
    ctx.globalAlpha = 1;

    // Needle and its reading.
    const label = (t < 0 ? '−' : '') + `${Math.abs(t).toFixed(2)} 秒`;
    ctx.font = `700 13px ${FONT}`;
    const w = Math.ceil(ctx.measureText(label.replace(/\d/g, '0')).width) + 14;
    const thick = 2 + grip;
    ctx.fillStyle = colors.nowInk; // a dark casing: the signal colour alone is weak on a light tape
    ctx.fillRect(x0 - thick / 2 - 1, 0, thick + 2, H);
    ctx.fillRect(x0 - thick / 2 - 1, 0, w + 2, 22 + grip * 2);
    ctx.fillStyle = colors.now;
    ctx.fillRect(x0 - thick / 2, 0, thick, H);
    ctx.fillRect(x0 - thick / 2, 0, w, 21 + grip * 2);
    ctx.fillStyle = colors.nowInk;
    ctx.fillText(label, x0 + 7, 15 + grip);
  }

  /* ---- hand on the tape ---- */
  let id = -1;
  let lastX = 0;
  let trail: [number, number][] = [];
  tape.addEventListener('pointerdown', (e) => {
    if (e.button || id >= 0) return;
    id = e.pointerId;
    tape.setPointerCapture(id);
    lastX = e.clientX;
    trail = [[e.timeStamp, e.clientX]];
    clock.grab();
    press.to(1);
    tape.classList.add('held');
  });
  tape.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    clock.move((lastX - e.clientX) / scale());
    lastX = e.clientX;
    trail.push([e.timeStamp, e.clientX]);
    while (trail.length > 2 && e.timeStamp - trail[0][0] > 90) trail.shift();
  });
  const drop = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    const [t0, a] = trail[0];
    const [t1, b] = trail[trail.length - 1];
    const fresh = e.timeStamp - t1 < 60 && t1 > t0;
    clock.release(fresh ? (((a - b) / (t1 - t0)) * 1000) / scale() : 0);
    press.to(0);
    tape.classList.remove('held');
  };
  tape.addEventListener('pointerup', drop);
  tape.addEventListener('pointercancel', drop);
  let wheel = 0;
  tape.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!clock.held) clock.grab();
    clock.move((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / scale());
    clearTimeout(wheel);
    wheel = setTimeout(() => { if (id < 0) clock.release(0); }, 140) as unknown as number;
  }, { passive: false });
  tape.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1 / 60, ArrowLeft: -1 / 60, ArrowUp: 1 / 60, ArrowDown: -1 / 60, PageUp: 1, PageDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    clock.nudge(e.shiftKey ? step * 10 : step);
  });

  const off = clock.playing.watch((on) => {
    glyph.to(on ? 1 : 0);
    play.setAttribute('aria-label', on ? '全部暫停' : '全部播放');
  });
  const size = new ResizeObserver(() => {
    W = tape.clientWidth;
    H = tape.clientHeight;
    dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    theme();
  });
  size.observe(tape);
  const dark = matchMedia('(prefers-color-scheme: dark)');
  dark.addEventListener('change', theme);
  const themed = new MutationObserver(theme);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  void document.fonts?.load(`700 13px ${FONT}`).then(() => draw(true), () => {});

  let said = 0;
  return {
    el,
    draw() {
      draw();
      if (Math.abs(clock.t - said) > 1 && !clock.playing()) { said = clock.t; tape.setAttribute('aria-valuenow', said.toFixed(2)); }
    },
    light(p: Print | null) { lit = p; draw(true); },
    destroy() { off(); size.disconnect(); themed.disconnect(); dark.removeEventListener('change', theme); },
  };
}
