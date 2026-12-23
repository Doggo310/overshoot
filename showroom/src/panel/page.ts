import { h, spring } from '../lib/dom';
import type { Session } from '../session';
import { createCode } from './code';
import { icons } from './icons';
import { createInspector } from './inspector';
import type { Rect } from '../wall/compose';

interface Part { el: HTMLElement; destroy(): void }
interface Bench extends Part { stage: HTMLElement }
interface BenchModule {
  createBench(session: Session, o: { deck: boolean }): Bench;
  createTimeline(session: Session): Part;
  createCurve(session: Session): Part;
}
const benches = import.meta.glob<BenchModule>('../bench/index.ts', { eager: true });
const exporters = import.meta.glob<{ createExport(session: Session): Part }>('../export/index.ts');
const bench = Object.values(benches)[0];

export interface Page {
  readonly el: HTMLElement;
  /** The element the live piece sits in. */
  readonly stage: HTMLElement;
  readonly session: Session;
  /** Push the previous piece out sideways. */
  slide(before: HTMLElement | null, from: Rect, dir: number): void;
  destroy(): void;
}

/** Which tab was open stays open when stepping through the pieces. */
let lastTab = '參數';

export function createPage(session: Session, o: { wide: boolean; leave: () => void; step: (dir: 1 | -1) => void }): Page {
  const { entry } = session;
  const key = (label: string, icon: Node, onclick: () => void) => h('button.key', { type: 'button', 'aria-label': label, title: label, onclick }, icon);

  /* ---- header ---- */
  const title = h('h1', null, h('b', null, entry.name), h('span', { lang: 'en' }, entry.latin));
  const header = h('header.bench-top', null,
    key('回到牆上', icons.back(), o.leave), title, o.wide ? h('p.line', null, entry.line) : null,
    h('div.keys', null, key('上一件', icons.prev(), () => o.step(-1)), key('下一件', icons.next(), () => o.step(1))));
  swipe(title, o.step);

  /* ---- stage ---- */
  const table = bench.createBench(session, { deck: o.wide });
  if (!table.el.contains(session.stage)) table.stage.append(session.stage);

  /* ---- tabs ---- */
  const parts = new Map<string, Part>();
  const makers: [string, () => Part | Promise<Part>][] = [
    ['參數', () => createInspector(session)],
    ...(o.wide ? [] : [['時間軸', () => bench.createTimeline(session)], ['曲線', () => bench.createCurve(session)]] as [string, () => Part][]),
    ['程式碼', () => createCode(session)],
    ...Object.values(exporters).map((load): [string, () => Promise<Part>] => ['匯出', async () => (await load()).createExport(session)]),
  ];
  const line = h('i.under');
  const panel = h('div.panel', { role: 'tabpanel' });
  const tabs = makers.map(([name]) => h('button', { type: 'button', role: 'tab', onclick: () => void choose(name) }, name));
  const bar = h('div.tabs', { role: 'tablist' }, tabs, line);
  let box = { x: 0, w: 0 };
  let from = box;
  const slideLine = spring(1, (p) => {
    line.style.transform = `translateX(${from.x + (box.x - from.x) * p}px)`;
    line.style.width = `${Math.max(0, from.w + (box.w - from.w) * p)}px`;
  }, { stiffness: 520, damping: 36 });
  const underline = (move: boolean) => {
    const b = tabs.find((t) => t.getAttribute('aria-selected') === 'true')!;
    if (!b.offsetWidth) return;
    from = box;
    box = { x: b.offsetLeft, w: b.offsetWidth };
    if (!move || !from.w) { from = box; slideLine.jump(1); } else { slideLine.jump(0); slideLine.to(1); }
  };
  const scrolls = new Map<string, number>();
  let current = '';
  let gone = false;
  async function choose(name: string) {
    if (name === current) return;
    scrolls.set(current, panel.scrollTop);
    current = lastTab = name;
    tabs.forEach((t, i) => { const on = makers[i][0] === name; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    underline(true);
    if (!parts.has(name)) {
      const part = await makers.find((m) => m[0] === name)![1]();
      if (gone || parts.has(name)) { if (gone) part.destroy(); return; }
      parts.set(name, part);
      part.el.classList.add('part');
      panel.append(part.el);
    }
    for (const [n, p] of parts) p.el.hidden = n !== current;
    panel.scrollTop = scrolls.get(current) ?? 0;
  }
  bar.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const i = (makers.findIndex((m) => m[0] === current) + d + makers.length) % makers.length;
    void choose(makers[i][0]);
    tabs[i].focus();
  });
  const el = h('div.page', { class: `page ${o.wide ? 'wide' : 'narrow'}` }, header, h('div.bench', null, table.el), h('div.side', null, bar, panel));
  void choose(makers.some((m) => m[0] === lastTab) ? lastTab : '參數');
  const size = new ResizeObserver(() => underline(false));
  size.observe(bar);

  return {
    el,
    stage: session.stage,
    session,
    slide(before, r, dir) {
      const art = session.stage;
      const table = el.querySelector<HTMLElement>('.bench')!;
      const a = table.getBoundingClientRect();
      const old = before ? h('div.outgoing', { style: { width: `${r.w}px`, height: `${r.h}px`, left: `${r.x - a.left}px`, top: `${r.y - a.top}px` } }, before) : null;
      const track = h('div.track', { 'aria-hidden': 'true' }, old);
      const view = art.parentElement?.parentElement?.getBoundingClientRect();
      if (view) track.style.clipPath = `inset(${view.top - a.top}px ${a.right - view.right}px ${a.bottom - view.bottom}px ${view.left - a.left}px)`;
      table.append(track);
      const s = spring(0, (p) => {
        art.style.transform = p === 1 ? '' : `translateX(${dir * (1 - p) * a.width}px)`;
        if (old) old.style.transform = `translateX(${-dir * p * a.width}px)`;
        if (p === 1) track.remove();
      }, { stiffness: 240, damping: 30 });
      art.style.transform = `translateX(${dir * a.width}px)`;
      // Two frames: the bench sizes its frame, the piece draws, then both move.
      requestAnimationFrame(() => requestAnimationFrame(() => s.to(1)));
    },
    destroy() {
      gone = true;
      size.disconnect();
      parts.forEach((p) => p.destroy());
      table.destroy();
    },
  };
}

/** The title follows a sideways finger and hands over to the next piece past a third of its way. */
function swipe(el: HTMLElement, step: (dir: 1 | -1) => void) {
  let id = -1;
  let x0 = 0;
  let dx = 0;
  const back = spring(0, (x) => { el.style.transform = x ? `translateX(${x}px)` : ''; el.style.opacity = String(1 - Math.min(0.75, Math.abs(x) / 120)); });
  el.addEventListener('pointerdown', (e) => { if (e.button) return; id = e.pointerId; x0 = e.clientX; dx = 0; el.setPointerCapture(id); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { dx = e.clientX - x0; back.jump(dx * 0.7); } });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (e.type === 'pointerup' && Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
    else back.to(0);
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
