import { h, spring } from '../lib/dom';
import { clamp, num, pressable, type Bag } from './util';

type Kid = Node | string;

/** A plain key. `on` turns it into a toggle with a lamp. */
export function key(b: Bag, label: string, kid: Kid, act: () => void, cls = '') {
  const el = h('button', { type: 'button', class: `bn-key ${cls}`, 'aria-label': label, title: label, onclick: act }, kid);
  pressable(el, b);
  return el;
}
/** Holding it down keeps going, after a pause long enough for a single tap. */
export function repeats(b: Bag, el: HTMLElement, act: () => void) {
  let wait = 0;
  let going = 0;
  let ran = false;
  const stop = () => { clearTimeout(wait); clearInterval(going); };
  b.on<PointerEvent>(el, 'pointerdown', (e) => {
    if (e.button) return;
    stop();
    ran = false;
    wait = setTimeout(() => { ran = true; act(); going = setInterval(act, 80) as unknown as number; }, 350) as unknown as number;
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.on(el, t, stop);
  b.on(el, 'contextmenu', (e) => e.preventDefault());
  // The click that ends a hold is not one more step.
  b.on<MouseEvent>(el, 'click', (e) => { if (ran) { ran = false; e.stopImmediatePropagation(); } }, { capture: true });
  b.add(stop);
  return el;
}
export const lamp = (el: HTMLElement, on: boolean) => {
  if (el.getAttribute('aria-pressed') !== String(on)) el.setAttribute('aria-pressed', String(on));
};

/** One of a few. A plate slides under the choice; it can be dragged as well as tapped. */
export function choice<T extends string | number>(b: Bag, o: {
  label: string;
  items: { value: T; face: Kid; name: string }[];
  value: T;
  vertical?: boolean;
  change: (v: T) => void;
}) {
  const plate = h('i.bn-plate');
  const cells = o.items.map((it) => h('button.bn-cell', { type: 'button', role: 'radio', 'aria-label': it.name, title: it.name }, it.face));
  const el = h('div', { class: `bn-choice ${o.vertical ? 'bn-v' : ''}`, role: 'radiogroup', 'aria-label': o.label, style: { '--n': String(cells.length) } }, plate, ...cells);
  let at = o.items.findIndex((it) => it.value === o.value);
  const slide = spring(at, (x) => el.style.setProperty('--x', x.toFixed(4)), { stiffness: 620, damping: 34 });
  slide.jump(at);
  const grip = spring(0, (x) => el.style.setProperty('--p', x.toFixed(3)), { stiffness: 900, damping: 32 });
  const mark = () => cells.forEach((c, i) => {
    c.setAttribute('aria-checked', String(i === at));
    c.tabIndex = i === at ? 0 : -1;
  });
  const pick = (i: number, tell = true) => {
    i = clamp(i, 0, cells.length - 1);
    if (i === at) return;
    at = i;
    mark();
    if (tell) o.change(o.items[i].value);
  };
  mark();
  let held = -1;
  const where = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return ((o.vertical ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width) * cells.length) - 0.5;
  };
  b.on<PointerEvent>(el, 'pointerdown', (e) => {
    if (e.button || held >= 0) return;
    held = e.pointerId;
    el.setPointerCapture(held);
    grip.to(1);
    pick(Math.round(where(e)));
    slide.to(at);
  });
  b.on<PointerEvent>(el, 'pointermove', (e) => {
    if (e.pointerId !== held) return;
    const x = clamp(where(e), -0.12, cells.length - 0.88);
    pick(Math.round(x));
    slide.to(at + (x - at) * 0.35); // leans towards the finger before it lets go
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = -1;
    grip.to(0);
    slide.to(at);
  };
  b.on(el, 'pointerup', up);
  b.on(el, 'pointercancel', up);
  b.on<KeyboardEvent>(el, 'keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    pick((at + d + cells.length) % cells.length);
    slide.to(at);
    cells[at].focus();
  });
  b.add(slide.stop, grip.stop);
  return {
    el,
    set(v: T) { pick(o.items.findIndex((it) => it.value === v), false); slide.to(at); },
  };
}

/** A small count: words that say the setting, notches you can tap or run a finger along. */
export function notches(b: Bag, o: { label: string; max: number; value: number; say: (v: number) => string; change: (v: number) => void }) {
  const word = h('span.bn-word', null, o.say(o.value));
  const pips = Array.from({ length: o.max }, () => h('i'));
  const row = h('span.bn-pips', { style: { '--n': String(o.max) } }, ...pips);
  const el = h('div.bn-notches', { role: 'slider', tabindex: 0, 'aria-label': o.label, 'aria-valuemin': 1, 'aria-valuemax': o.max }, word, row);
  let v = o.value;
  const show = () => {
    word.textContent = o.say(v);
    pips.forEach((p, i) => p.classList.toggle('on', i < v));
    el.setAttribute('aria-valuenow', String(v));
    el.setAttribute('aria-valuetext', o.say(v));
  };
  const set = (n: number) => {
    n = clamp(n, 1, o.max);
    if (n === v) return;
    v = n;
    show();
    o.change(v);
  };
  show();
  pressable(el, b);
  let held = -1;
  const at = (e: PointerEvent) => {
    const r = row.getBoundingClientRect();
    set(Math.ceil(((e.clientX - r.left) / r.width) * o.max));
  };
  b.on<PointerEvent>(el, 'pointerdown', (e) => {
    if (e.button) return;
    held = e.pointerId;
    el.setPointerCapture(held);
    if (e.clientX < row.getBoundingClientRect().left) set((v % o.max) + 1); // tapping the words counts up
    else at(e);
  });
  b.on<PointerEvent>(el, 'pointermove', (e) => { if (e.pointerId === held && e.clientX >= row.getBoundingClientRect().left - 6) at(e); });
  const up = () => { held = -1; };
  b.on(el, 'pointerup', up);
  b.on(el, 'pointercancel', up);
  b.on<KeyboardEvent>(el, 'keydown', (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    set(v + d);
  });
  return { el };
}

/** An exact value: type it, nudge it with the arrows, or drag across it. */
export function field(b: Bag, o: { label: string; name: string; step: number; min?: number; max?: number; change: (v: number) => void; begin?: () => void; done?: () => void }) {
  const input = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': o.name, title: o.name, autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done' });
  const tag = h('span', { 'aria-hidden': 'true' }, o.label);
  const el = h('label.bn-field', null, tag, input);
  let v = 0;
  const digits = o.step < 0.01 ? 3 : o.step < 1 ? 2 : 0;
  const text = () => num(v, digits);
  const set = (n: number) => {
    if (!Number.isFinite(n)) return;
    v = +clamp(n, o.min ?? -1e6, o.max ?? 1e6).toFixed(4);
    input.value = text();
    o.change(v);
  };
  const commit = () => {
    const s = input.value.trim().replace(',', '.').replace('−', '-');
    if (s === text()) return;
    const n = s === '' ? NaN : Number(s);
    if (Number.isFinite(n)) { set(n); o.done?.(); } else input.value = text();
  };
  b.on(input, 'blur', commit);
  b.on(input, 'focus', () => input.select());
  b.on<KeyboardEvent>(input, 'keydown', (e) => {
    if (e.key === 'Enter') { commit(); input.blur(); }
    else if (e.key === 'Escape') { input.value = text(); input.blur(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      commit();
      set(v + (e.key === 'ArrowUp' ? 1 : -1) * o.step * (e.shiftKey ? 10 : 1));
      o.done?.();
    }
  });
  let held = -1;
  let x0 = 0;
  let v0 = 0;
  let moved = false;
  b.on<PointerEvent>(el, 'pointerdown', (e) => {
    if (e.button || document.activeElement === input) return;
    held = e.pointerId;
    x0 = e.clientX;
    v0 = v;
    moved = false;
    if (e.pointerType === 'mouse') e.preventDefault();
  });
  b.on<PointerEvent>(el, 'pointermove', (e) => {
    if (e.pointerId !== held) return;
    if (!moved) {
      if (Math.abs(e.clientX - x0) < 5) return;
      moved = true;
      o.begin?.();
      x0 = e.clientX;
      el.setPointerCapture(held);
      el.classList.add('held');
    }
    const n = v0 + Math.round((e.clientX - x0) / 3) * o.step;
    if (n !== v) set(n);
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = -1;
    el.classList.remove('held');
    if (moved) o.done?.();
    else if (e.type === 'pointerup') input.focus();
  };
  b.on(el, 'pointerup', up);
  b.on(el, 'pointercancel', up);
  b.on(el, 'click', (e) => { if (moved) e.preventDefault(); }); // a drag must not open the keyboard
  return {
    el,
    show(n: number) {
      v = n;
      if (document.activeElement !== input) input.value = text();
    },
  };
}
