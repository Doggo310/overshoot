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
  /** Take the keyboard and the screen reader to the piece's name. */
  focus(): void;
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
  const title = h('h1', { tabindex: -1 }, h('b', null, entry.name), h('span', { lang: 'en' }, entry.latin));
  const header = h('header.bench-top', null,
    h('button.skip', { type: 'button', onclick: () => tabs.find((t) => t.tabIndex === 0)?.focus() }, '跳到參數與程式碼'),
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
  const panel = h('div.panel', { role: 'tabpanel', id: 'panel', 'aria-labelledby': 'tab-0' });
  const tabs = makers.map(([name], i) => h('button', { type: 'button', role: 'tab', id: `tab-${i}`, 'aria-controls': 'panel', onclick: () => void choose(name) }, name));
  const bar = h('div.tabs', { role: 'tablist', 'aria-label': '工作台面板' }, tabs, line);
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
    panel.setAttribute('aria-labelledby', tabs[makers.findIndex((m) => m[0] === name)].id);
    el.dataset.tab = name;
    slim();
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
  const side = h('div.side', { role: 'region', 'aria-label': '參數與程式碼' }, bar, panel);
  const el = h('div.page', { class: `page ${o.wide ? 'wide' : 'narrow'}` }, header, h('div.bench', null, table.el), side);

  /* ---- the phone layout follows the task ---- */
  const lying = matchMedia('(max-height: 520px) and (orientation: landscape)');
  let thin = false;
  const lift = spring(0, (y) => { side.style.transform = y ? `translateY(${y}px)` : ''; }, { stiffness: 420, damping: 38 });
  /** Only the first tab is for playing around with time; the others need the transport's room. */
  function slim() {
    if (o.wide) return;
    const next = lying.matches || current !== '參數';
    if (next === thin) return;
    const was = side.offsetTop;
    thin = next;
    el.classList.toggle('slim-bench', thin);
    table.el.classList.toggle('slim', thin);
    // The stage keeps its size; the panel slides over the wheel, or off it.
    if (el.isConnected && !lying.matches) { lift.jump(was - side.offsetTop); lift.to(0); }
  }
  /** The stage's height is fixed before a keyboard can squeeze the page, and stays through it. */
  let across = 0;
  function measure() {
    if (o.wide) return;
    const [w, hh] = [innerWidth, innerHeight];
    if (typing && w === across) { bring(); return; }
    across = w;
    el.style.setProperty('--stage', `${Math.round(Math.max(160, Math.min(hh - 541, hh * (w < 640 ? 0.31 : 0.46))))}px`);
    slim();
  }
  let typing: HTMLElement | null = null;
  let calmDown = 0;
  /** The field being typed in sits right under the stage. */
  const bring = () => requestAnimationFrame(() => {
    const row = typing?.closest<HTMLElement>('.row, .picker .line, .export-own, .bn-cv-fields');
    if (row) panel.scrollTop += row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  });
  const isField = (t: EventTarget | null): t is HTMLElement => t instanceof HTMLElement && t.matches('input:not([type=radio]), textarea');
  if (!o.wide) {
    side.addEventListener('focusin', (e) => {
      if (!isField(e.target) || !matchMedia('(pointer: coarse)').matches) return;
      clearTimeout(calmDown);
      typing = e.target;
      el.classList.add('typing');
      bring();
    });
    side.addEventListener('focusout', (e) => {
      if (!isField(e.target)) return;
      // The next field may be about to take over.
      calmDown = setTimeout(() => { typing = null; el.classList.remove('typing'); measure(); }, 160) as unknown as number;
    });
    addEventListener('resize', measure);
    measure();
  }

  /* ---- segment and curve point at each other ---- */
  el.addEventListener('bench:curve', () => { if (!o.wide) void choose('曲線'); });
  el.addEventListener('bench:timeline', () => { if (!o.wide) void choose('時間軸'); });
  /* F6 walks between the regions, as in any desktop tool. */
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'F6') return;
    e.preventDefault();
    const stops = [title, table.el.querySelector<HTMLElement>('.bn-play'), o.wide ? table.el.querySelector<HTMLElement>('.bn-tl-name[aria-pressed=true], .bn-tl-name') : null, tabs.find((t) => t.tabIndex === 0)].filter((x) => !!x) as HTMLElement[];
    const now = stops.findLastIndex((x) => x === document.activeElement || !!(x.compareDocumentPosition(document.activeElement!) & Node.DOCUMENT_POSITION_FOLLOWING));
    stops[(now + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
  });
  void choose(makers.some((m) => m[0] === lastTab) ? lastTab : '參數');
  const size = new ResizeObserver(() => underline(false));
  size.observe(bar);

  return {
    el,
    stage: session.stage,
    session,
    focus() { title.focus({ preventScroll: true }); },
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
      clearTimeout(calmDown);
      lift.stop();
      removeEventListener('resize', measure);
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
