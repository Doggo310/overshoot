import type { Category } from '../registry';
import { h } from '../lib/dom';
import { Clock } from './clock';
import { compose, type Rect, type Wall } from './compose';
import { createDock } from './dock';
import { Print } from './print';

const GAP = 20;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Every open piece of a category, live, on one clock. */
export function createWall(category: Category) {
  const clock = new Clock();
  const prints = category.entries.map((e) => new Print(e));
  // Transitions go off one after the other, down the wall.
  prints.forEach((p, i) => { if (p.entry.create.def.media) p.delay = i * 0.7; });
  const dock = createDock(clock, prints);
  const hall = h('main.wall', { 'aria-label': category.name }, prints.map((p) => p.el));
  let plan: Wall = { height: 0, solve: () => new Map() };
  let begun = false;
  let hidden = false;
  const column = () => innerWidth < 640;
  /** Captions line up on a wide wall; in one column each takes the height of its words. */
  const strip = (p: Print) => (column() ? p.measure(hall.clientWidth) : 40);

  /* ---- hanging ---- */
  let rects = new Map<string, Rect>();
  function hang() {
    const width = hall.clientWidth;
    if (!width || hidden) return;
    const style = getComputedStyle(hall);
    const room = innerHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const strips = new Map(prints.map((p) => [p.entry.id, strip(p)]));
    plan = compose(prints.map((p) => p.entry.id), width, room, width < 640 ? 8 : GAP, hall.offsetLeft, (id) => strips.get(id)!);
    hall.style.height = `${plan.height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)}px`;
    rects = plan.solve();
    for (const p of prints) {
      const r = rects.get(p.entry.id);
      if (r) p.hang(r, strips.get(p.entry.id)!);
    }
    lean();
  }
  let queued = false;
  function lean() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const now = plan.solve((id) => prints.find((p) => p.entry.id === id)!.interest);
      for (const p of prints) p.place(now.get(p.entry.id)!);
    });
  }
  const size = new ResizeObserver(hang);
  size.observe(hall);
  addEventListener('resize', hang);

  /* ---- attention ---- */
  let lit: Print | null = null;
  const attend = (p: Print | null) => {
    if (lit === p) return;
    lit = p;
    for (const q of prints) q.lean.to(q === p ? 1 : 0);
    dock.light(p);
  };
  for (const p of prints) {
    p.onlean = lean;
    p.onchange = () => { p.el.classList.toggle('touched', p.touched); dock.draw(); };
    p.el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') attend(p); });
    p.el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') attend(null); });
    p.el.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) attend(p); });
    p.el.addEventListener('focusout', () => attend(null));
  }

  /* ---- who is alive ---- */
  const small = () => innerWidth < 640 || matchMedia('(pointer: coarse)').matches;
  const near = new Set<Print>();
  let filling = false;
  /** One new piece per breath, nearest first: shaders and fonts are heavy to start. */
  async function fill() {
    if (filling) return;
    filling = true;
    for (;;) {
      if (hidden) break;
      const mid = innerHeight / 2;
      const gap = (p: Print) => { const r = p.el.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - mid); };
      const queue = [...near].filter((p) => !p.piece && !p.resting && !failed.has(p)).sort((a, b) => gap(a) - gap(b));
      if (!queue.length) break;
      const alive = prints.filter((p) => p.piece);
      if (alive.length >= (column() ? 5 : 11)) { // graphics contexts are few on a phone, but what is in view must live
        const far = alive.filter((p) => !p.seen && !p.away).sort((a, b) => gap(b) - gap(a))[0];
        if (!far || gap(far) <= gap(queue[0])) break;
        await far.unmount();
      }
      const p = queue[0];
      p.mount();
      if (!p.piece) { failed.add(p); continue; }
      void p.piece.ready.then(() => clock.wake()); // a wall that stands still still has to tell it the time
      // Its shaders are compiled and its first frame is measured before the next one may ask the card for anything.
      await Promise.race([p.piece.ready, new Promise((r) => setTimeout(r, 5000))]);
      if (!begun && performance.now() - born > 2600) begin();
      await new Promise((r) => requestAnimationFrame(r));
    }
    filling = false;
    // Start together: hold the first frame until everyone in view has fonts, but not for long.
    if (!begun) {
      await Promise.race([
        Promise.all(prints.filter((p) => p.seen).map((p) => p.piece?.ready)),
        new Promise((r) => setTimeout(r, Math.max(0, 2600 - (performance.now() - born)))),
      ]);
      begin();
    }
  }
  const failed = new Set<Print>();
  /** Nobody looks at an empty tile for long: what is not ready after a moment starts on film. */
  const patience = setInterval(() => {
    if (hidden) return;
    if (performance.now() - born > 2800) for (const p of prints) if (p.seen) p.cover();
    if (performance.now() - born > 30000) clearInterval(patience);
  }, 700);
  const born = performance.now();
  function begin() {
    if (begun) return;
    begun = true;
    if (hidden) return;
    const still = new URLSearchParams(location.search).get('t'); // ?t=5 opens paused there, for a picture of the wall
    if (still !== null && Number.isFinite(Number(still))) { clock.playing.set(false); clock.touched = true; clock.t = Number(still); }
    else if (calm.matches) clock.playing.set(false); // poster frames until someone moves the tape
    else clock.t = 1.9; // open on a readable word, a second before it turns
    clock.start();
  }
  const close = new IntersectionObserver((list) => {
    for (const e of list) {
      const p = prints.find((q) => q.el === e.target)!;
      if (e.isIntersecting) near.add(p);
      else near.delete(p);
    }
    void fill();
    if (small()) for (const p of prints) if (p.piece && !near.has(p) && !p.away && !hidden) void p.unmount();
  }, { rootMargin: '45% 0px' });
  const view = new IntersectionObserver((list) => {
    for (const e of list) {
      const p = prints.find((q) => q.el === e.target)!;
      if (p.seen && !e.isIntersecting && small() && !hidden) void p.leave();
      p.seen = e.isIntersecting;
    }
    clock.wake();
  });
  for (const p of prints) { close.observe(p.el); view.observe(p.el); }

  /* ---- the clock drives everything ---- */
  /**
   * Six scenes at once are a lot for a small graphics chip. The pieces lower their own resolution first;
   * if the page still stutters after that, one after the other goes on film until it runs.
   */
  let last = 0;
  let slow = 0;
  let calmFor = 0;
  let easing = false;
  function relieve(now: number) {
    const gap = now - last;
    last = now;
    if (gap > 4000 || !begun || easing) return;
    slow += (Math.min(gap, 500) - slow) * Math.min(1, gap / 800);
    if (slow < 42) { calmFor = now; return; }
    if (now - calmFor < 3500) return;
    const next = prints.filter((p) => p.entry.gpu && p !== lit && p.seen && p.piece && !p.piece.failed && !p.away && !p.touched).sort((a, b) => b.entry.gpu!.load - a.entry.gpu!.load)[0];
    if (!next) return;
    easing = true;
    void next.rest4good().finally(() => { easing = false; slow = 0; calmFor = performance.now(); });
  }

  clock.onstep = (mode) => {
    if (mode === 'run') relieve(performance.now());
    dock.draw();
    if (calm.matches && !clock.touched) return;
    prints.forEach((p, i) => p.drive(clock.t, mode, i));
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) clock.stop(); else if (!hidden && begun) clock.start(); });

  return {
    el: hall,
    dock: dock.el,
    clock,
    prints,
    hang,
    find: (id: string) => prints.find((p) => p.entry.id === id) ?? null,
    /** Rest rect of a print's picture in the viewport, wherever the wall is in its own animation. */
    slot(p: Print): Rect {
      const r = rects.get(p.entry.id) ?? { x: 0, y: 0, w: 100, h: 100 };
      const pad = parseFloat(getComputedStyle(hall).paddingTop);
      return { x: r.x + hall.offsetLeft, y: r.y + pad - scrollY, w: p.size.w, h: p.size.h };
    },
    /** The wall stops and lets go of every frame while a piece is on the bench. */
    sleep() {
      hidden = true;
      attend(null);
      clock.stop();
      hall.classList.add('asleep');
    },
    /** Another category takes the floor: every piece lets go of the graphics card. */
    async clear() {
      this.sleep();
      for (const p of prints) await p.unmount();
    },
    wake() {
      hidden = false;
      hall.classList.remove('asleep');
      hang();
      if (begun) clock.start();
      clock.wake();
      void fill();
    },
  };
}
export type WallView = ReturnType<typeof createWall>;
