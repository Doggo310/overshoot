import './bench.css';
import type { Session } from '../session';
import { h, spring } from '../lib/dom';
import { createCurve, OPEN_TIMELINE } from './curve';
import { createStage } from './stage';
import { createTimeline } from './timeline';
import { createTransport } from './transport';
import { audition, bag, clamp, sized } from './util';

export { createTimeline, OPEN_CURVE } from './timeline';
export { createCurve, OPEN_TIMELINE } from './curve';

/** Container width from which the timeline and curve sit under the stage. */
export const WIDE = 900;

export interface BenchOptions {
  /** false: never show the lower deck, the caller places the timeline and curve itself. */
  deck?: boolean;
}

/** One piece on the bench: stage, transport and, where there is room, timeline and curve editor. */
export function createBench(session: Session, options: BenchOptions = {}): { el: HTMLElement; stage: HTMLElement; destroy(): void } {
  const b = bag();
  const stage = createStage(session);
  const transport = createTransport(session, stage.view);
  const replay = audition(session);
  b.add(stage.destroy, transport.destroy, () => { replay.loop.set(false); replay.cancel(); session.compare(false); });
  const el = h('div.bn', { role: 'region', 'aria-label': `${session.entry.name}工作台` }, stage.el, transport.el);

  /* ---- lower deck ---- */
  let deck: HTMLElement | null = null;
  let want = 300; // what the visitor asked for; the room there is may allow less
  let H = 0;
  const limit = () => Math.max(170, Math.min(H * 0.7, H - 230));
  const lay = () => { if (deck) deck.style.height = `${Math.round(clamp(want, 170, limit()))}px`; };
  function build() {
    const timeline = createTimeline(session);
    const curve = createCurve(session);
    b.add(timeline.destroy, curve.destroy);
    b.on(curve.el, OPEN_TIMELINE, () => timeline.focus());
    const edge = h('div.bn-edge', { role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': '時間軸高度', tabindex: 0 }, h('i'));
    deck = h('div.bn-deck', null, edge, timeline.el, curve.el);
    const give = spring(0, (x) => edge.style.setProperty('--p', x.toFixed(3)), { stiffness: 700, damping: 28 });
    b.add(give.stop);
    let id = -1;
    let y0 = 0;
    let h0 = 0;
    let raf = 0;
    b.add(() => cancelAnimationFrame(raf));
    b.on<PointerEvent>(edge, 'pointerdown', (e) => {
      if (e.button) return;
      id = e.pointerId;
      edge.setPointerCapture(id);
      y0 = e.clientY;
      h0 = deck!.clientHeight;
      give.to(1);
    });
    b.on<PointerEvent>(edge, 'pointermove', (e) => {
      if (e.pointerId !== id) return;
      want = clamp(h0 + y0 - e.clientY, 170, limit());
      raf ||= requestAnimationFrame(() => { raf = 0; lay(); });
    });
    const up = () => { id = -1; give.to(0); };
    b.on(edge, 'pointerup', up);
    b.on(edge, 'pointercancel', up);
    b.on(edge, 'dblclick', () => { want = 300; lay(); });
    b.on<KeyboardEvent>(edge, 'keydown', (e) => {
      const d = { ArrowUp: 20, ArrowDown: -20 }[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      want = clamp(want + d, 170, limit());
      lay();
    });
    el.append(deck);
  }

  sized(el, b, (w, hh) => {
    H = hh;
    // A page that keeps the timeline down here must always show it, on a small laptop too.
    const wide = w >= WIDE || (options.deck !== false && w >= 500);
    el.classList.toggle('wide', wide);
    el.classList.toggle('mid', wide && w < WIDE);
    if (wide && options.deck !== false && !deck) build();
    if (deck) deck.hidden = !wide;
    lay();
  });
  return {
    el,
    stage: session.stage,
    destroy() {
      b.empty();
      el.remove();
    },
  };
}
