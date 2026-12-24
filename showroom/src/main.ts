import './base.css';
import './shell.css';
import { categories, type Category } from './registry';
import { h } from './lib/dom';
import { read } from './panel/link';
import { createHealth } from './panel/health';
import { createPage, type Page } from './panel/page';
import { fly, hold, rectOf, settled, type Flight } from './wall/flight';
import { freeze, type Print } from './wall/print';
import { createWall, type WallView } from './wall/wall';
import { createWordmark } from './wall/wordmark';

const sheet = h('link', { rel: 'stylesheet', href: './fonts/fonts.css' });
document.head.append(sheet);
history.scrollRestoration = 'manual';

/* ---- the wall and its one line of header ---- */
const ready = categories.filter((c) => c.entries.length);
const walls = new Map<Category, WallView>();
/** The category an address belongs to: its own, that of the piece it names, or none. */
const homeOf = (name: string) => ready.find((c) => c.slug === name || c.entries.some((e) => e.id === name));
let category = homeOf(location.hash.slice(1).split('~')[0]) ?? ready[0];
const wallOf = (c: Category) => { if (!walls.has(c)) walls.set(c, createWall(c)); return walls.get(c)!; };
let wall = wallOf(category);
const wordmark = createWordmark(() => { if (!open) scrollTo({ top: 0, behavior: 'smooth' }); });
const news = h('div.unseen', { role: 'status' });
const names = categories.map((c) => {
  const full = c.entries.length > 0;
  const el = h('button', { type: 'button', 'aria-disabled': full ? undefined : 'true' }, h('span', null, c.name), full ? h('sup', { 'aria-hidden': 'true' }, String(c.entries.length)) : null);
  if (full) el.addEventListener('click', () => { if (c !== category) location.hash = c.slug; else scrollTo({ top: 0, behavior: 'smooth' }); });
  else {
    // Quiet until asked: the name answers in its own place, then goes back.
    let back = 0;
    el.addEventListener('click', () => {
      el.style.width = `${el.offsetWidth}px`;
      el.firstElementChild!.textContent = '製作中';
      news.textContent = `${c.name}製作中`;
      clearTimeout(back);
      back = setTimeout(() => { el.firstElementChild!.textContent = c.name; el.style.width = ''; news.textContent = ''; }, 1400) as unknown as number;
    });
  }
  return el;
});
const point = () => names.forEach((el, i) => {
  const on = categories[i] === category;
  el.classList.toggle('here', on);
  if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
});
point();
const health = createHealth(() => wall.prints);
addEventListener('os-health', () => health.show());
const header = h('header.top', null, wordmark.el, h('div.index', null, h('nav', { 'aria-label': '分類' }, names), health.button), news);
const lobby = h('div.lobby', null, header, wall.el, wall.dock);
document.body.append(lobby, health.dialog);
wall.hang();

/** A red sheet crosses the window; behind it one category leaves and the next one hangs. */
let sweeping: Animation | null = null;
async function visit(next: Category, quick = false) {
  if (next === category) return;
  const old = wall;
  category = next;
  point();
  const change = () => {
    wall = wallOf(category);
    if (wall === old) return;
    old.el.replaceWith(wall.el);
    old.dock.replaceWith(wall.dock);
    void old.clear();
    wall.wake();
  };
  if (quick || calm()) { change(); return; }
  sweeping?.finish();
  const sheet = h('div.sweep', { 'aria-hidden': 'true' });
  document.body.append(sheet);
  lobby.inert = true;
  sweeping = sheet.animate([{ transform: 'translateX(-101%)' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' });
  await sweeping.finished.catch(() => {});
  scrollTo(0, 0);
  change();
  lobby.inert = false;
  await new Promise((r) => setTimeout(r, 90));
  await sheet.animate([{ transform: 'none' }, { transform: 'translateX(101%)' }], { duration: 520, easing: 'cubic-bezier(.6,0,.1,1)', fill: 'forwards' }).finished.catch(() => {});
  sheet.remove();
}

/* ---- one piece on the bench ---- */
let open: { print: Print; page: Page } | null = null;
let flight: Flight | null = null;
let scroll = 0;
let fromWall = false;
let byKeys = false;

const wide = () => innerWidth >= 900;
const place = () => location.hash.slice(1).split('~');
const here = () => wall.find(place()[0]);
/** Someone's version in the address goes onto the piece; the address then becomes the plain one. */
function receive(print: Print) {
  const code = place()[1];
  if (!code) return;
  const work = read(print.entry, code);
  if (work) print.bring(work);
  history.replaceState(history.state, '', `#${print.entry.id}`);
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function build(print: Print): Page | null {
  const session = print.open();
  if (!session) return null;
  print.away = true;
  print.art.style.cssText = '';
  return createPage(session, { wide: wide(), leave, step });
}
function show(print: Print, page: Page) {
  open = { print, page };
  document.title = `${print.entry.name}｜Overshoot`;
  document.body.append(page.el);
  document.documentElement.classList.add('benched');
}

/** The print leaves the wall and lands on the stage. */
async function enter(print: Print) {
  flight?.finish();
  receive(print);
  scroll = scrollY;
  const live = !!print.piece && print.seen;
  const from = live ? wall.slot(print) : null;
  const before = live ? await freeze(print.piece!) : null;
  if (here() !== print || open) return;
  const page = build(print);
  if (!page) return leave();
  show(print, page);
  const piece = print.piece!;
  if (!piece.playing && !calm()) piece.play();
  lobby.inert = true;
  page.focus();
  if (!from) { settle(); return; }

  const still = hold(before!, from);
  page.el.classList.add('arriving');
  lobby.classList.add('receding');
  const to = await settled(print.art);
  if ((open as { page: Page } | null)?.page !== page) { still.remove(); return; }
  const home = document.createComment('stage');
  print.art.before(home);
  flight = fly({
    art: print.art, before, from, to,
    land: () => { home.replaceWith(print.art); flight = null; page.el.classList.remove('arriving'); settle(); },
  });
  still.remove();
  function settle() {
    if (open?.print !== print) return;
    lobby.classList.add('gone');
    wall.sleep();
  }
}

/** And goes back to its place, still running; the wall's clock picks up from where it is. */
async function exit() {
  const { print, page } = open!;
  const piece = print.piece!;
  const from = flight ? flight.window : rectOf(page.stage);
  const before = await freeze(piece);
  flight?.finish();
  if (here() || open?.print !== print) return route();
  open = null;
  if (piece.taken) piece.clearTake();
  piece.rate = 1;
  document.title = 'Overshoot';
  document.documentElement.classList.remove('benched');
  lobby.classList.remove('gone');
  lobby.inert = false;
  wall.clock.t = print.clockFor(wall.clock.t);
  wall.wake();
  scrollTo(0, scroll);
  let to = wall.slot(print);
  if (to.y + to.h < 60 || to.y > innerHeight - 100) {
    // Stepped to another piece on the bench: bring its place on the wall into view first.
    scrollTo(0, scroll = Math.max(0, to.y + scrollY - (innerHeight - to.h) / 2));
    to = wall.slot(print);
  }
  requestAnimationFrame(() => lobby.classList.remove('receding'));
  print.art.style.cssText = ''; // it fills the pane, as on the way in; the wall sizes it when it lands
  page.el.classList.add('leaving');
  flight = fly({
    art: print.art, before, from, to,
    land: () => {
      flight = null;
      print.away = false;
      print.window.prepend(print.art);
      wall.hang();
      if (byKeys) print.el.querySelector<HTMLElement>('.open')?.focus({ preventScroll: true });
    },
  });
  page.destroy();
  setTimeout(() => page.el.remove(), 200);
}

/** Straight from one piece to the next, without passing the wall. */
async function swap(next: Print) {
  flight?.finish();
  const { print, page } = open!;
  const dir = Math.sign(wall.prints.indexOf(next) - wall.prints.indexOf(print)) || 1;
  const before = print.piece ? await freeze(print.piece) : null;
  if (here() !== next || open?.print !== print) return route();
  const from = rectOf(page.stage);
  page.destroy();
  page.el.remove();
  print.window.prepend(print.art);
  print.away = false;
  print.fit();
  open = null;
  const fresh = build(next);
  if (!fresh) return leave();
  show(next, fresh);
  if (!calm()) next.piece!.replay();
  fresh.slide(before, from, dir);
  fresh.focus();
}

function route() {
  const home = place()[0] ? homeOf(place()[0]) : ready[0];
  if (home && home !== category && !open) void visit(home, home.slug !== place()[0]);
  const next = here();
  if (open && next === open.print) return receive(next);
  if (next) receive(next);
  if (open && next) void swap(next);
  else if (open) void exit();
  else if (next) void enter(next);
}
addEventListener('hashchange', route);

function leave() {
  if (fromWall) { fromWall = false; history.back(); } else location.hash = category === ready[0] ? '' : category.slug;
}
function step(dir: 1 | -1) {
  if (!open) return;
  const list = wall.prints;
  const next = list[(list.indexOf(open.print) + dir + list.length) % list.length];
  // Browsing on the bench is one visit: back still means the wall.
  location.replace(`#${next.entry.id}`);
}
lobby.addEventListener('click', (e) => { if ((e.target as Element).closest('.print .open')) fromWall = true; });

/* ---- keys ---- */
addEventListener('keydown', () => { byKeys = true; }, true);
addEventListener('pointerdown', () => { byKeys = false; }, true);
const typing = (e: Event) => (e.target as Element)?.matches?.('input, textarea, [contenteditable]');
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || typing(e) || e.altKey) return;
  if (open) {
    // Undo, play and stepping belong to the bench.
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === '[') step(-1);
    else if (e.key === ']') step(1);
    else if (e.key === 'Escape') leave();
    return;
  }
  if (e.ctrlKey || e.metaKey) return;
  if (e.key === ' ' && !(e.target as Element).closest('button, a')) { e.preventDefault(); wall.clock.toggle(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); wall.clock.nudge(((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1)) / 60); }
});

/* ---- crossing the breakpoint rebuilds the page around the same session ---- */
let was = wide();
addEventListener('resize', () => {
  if (!open || was === wide()) { was = wide(); return; }
  was = wide();
  flight?.finish();
  const { print, page } = open;
  page.destroy();
  print.art.remove();
  page.el.remove();
  const next = createPage(print.session!, { wide: was, leave, step });
  show(print, next);
});

route();
if (!open && !here()) wordmark.run();
