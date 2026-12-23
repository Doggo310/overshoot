import { rgba, type ColorParam, type ColorsParam, type Param } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';
import { icons } from './icons';
import { follow, mark, type Control } from './row';

type Hsv = [h: number, s: number, v: number];
const hex2 = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
const toHex = (css: string) => { const [r, g, b] = rgba(css); return `#${hex2(r)}${hex2(g)}${hex2(b)}`; };
function toHsv(css: string): Hsv {
  const [r, g, b] = rgba(css);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const hue = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue / 6, v ? d / v : 0, v];
}
function fromHsv([hue, sat, v]: Hsv) {
  const f = (n: number) => { const k = (n + hue * 6) % 6; return v - v * sat * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${hex2(f(5))}${hex2(f(3))}${hex2(f(1))}`;
}

/** Saturation and value on a square, hue on a strip, hex by hand, and the colours already in the piece. */
function createPicker(o: { palette: string[]; clear: boolean; set: (css: string) => void; begin: () => void; commit: () => void }) {
  let hsv: Hsv = [0, 0, 0];
  let current = '';
  const dot = h('i.dot');
  const square = h('div.square', { tabindex: 0, role: 'slider', 'aria-label': '飽和度與明度' }, dot);
  const pin = h('i.pin');
  const strip = h('div.strip', { tabindex: 0, role: 'slider', 'aria-label': '色相', 'aria-valuemin': 0, 'aria-valuemax': 360 }, pin);
  const hex = h('input.hex', { 'aria-label': '色碼', maxlength: 9, spellcheck: 'false', autocomplete: 'off' });
  const chips = h('div.chips', { role: 'group', 'aria-label': '這件作品的顏色' });
  const put = (css: string) => { current = css; o.set(css); paint(); };
  for (const c of o.palette) chips.append(h('button', { type: 'button', style: { '--c': c }, 'aria-label': c, 'data-c': c, onclick: () => { hsv = toHsv(c); put(c); } }));
  if (o.clear) chips.append(h('button.none', { type: 'button', 'aria-label': '透明', 'data-c': 'transparent', onclick: () => put('transparent') }));
  const n = chips.childElementCount;
  chips.style.setProperty('--n', String(n > 9 ? Math.ceil(n / 2) : n));
  const el = h('div.picker', null, square, strip, h('div.line', null, hex, chips));

  function paint() {
    square.style.setProperty('--hue', String(Math.round(hsv[0] * 360)));
    dot.style.left = `${hsv[1] * 100}%`;
    dot.style.top = `${(1 - hsv[2]) * 100}%`;
    dot.style.background = current === 'transparent' ? 'none' : current;
    pin.style.left = `${hsv[0] * 100}%`;
    square.setAttribute('aria-valuetext', `${Math.round(hsv[1] * 100)}%, ${Math.round(hsv[2] * 100)}%`);
    strip.setAttribute('aria-valuenow', String(Math.round(hsv[0] * 360)));
    if (document.activeElement !== hex) hex.value = current === 'transparent' ? '透明' : toHex(current);
    for (const c of chips.children) c.setAttribute('aria-pressed', String((c as HTMLElement).dataset.c === current));
  }
  const drag = (area: HTMLElement, fn: (x: number, y: number) => void) => {
    const at = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      fn(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
      put(fromHsv(hsv));
    };
    area.addEventListener('pointerdown', (e) => { if (e.button) return; area.setPointerCapture(e.pointerId); o.begin(); at(e); });
    for (const t of ['pointerup', 'pointercancel'] as const) area.addEventListener(t, () => o.commit());
    area.addEventListener('pointermove', (e) => { if (area.hasPointerCapture(e.pointerId)) at(e); });
  };
  drag(square, (x, y) => { hsv = [hsv[0], x, 1 - y]; });
  drag(strip, (x) => { hsv = [Math.min(0.9999, x), hsv[1], hsv[2]]; });
  const arrows = (area: HTMLElement, fn: (dx: number, dy: number) => void) => area.addEventListener('keydown', (e) => {
    const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const k = e.shiftKey ? 0.1 : 0.01;
    fn(d[0] * k, d[1] * k);
    put(fromHsv(hsv));
  });
  const unit = (x: number) => Math.min(1, Math.max(0, x));
  arrows(square, (dx, dy) => { hsv = [hsv[0], unit(hsv[1] + dx), unit(hsv[2] + dy)]; });
  arrows(strip, (dx, dy) => { hsv = [((hsv[0] + dx + dy) % 1 + 1) % 1, hsv[1], hsv[2]]; });
  hex.addEventListener('input', () => {
    const v = hex.value.trim().replace(/^#?/, '#');
    if (/^#([\da-f]{3}|[\da-f]{6})$/i.test(v)) { hsv = toHsv(v); put(toHex(v)); }
  });
  hex.addEventListener('focus', () => hex.select());
  hex.addEventListener('blur', paint);
  hex.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') hex.blur(); });
  return {
    el,
    show(css: string) {
      if (css === current) return;
      current = css;
      // Keep the hue while the colour passes through grey.
      const next = toHsv(css);
      if (css !== 'transparent') hsv = next[1] < 0.004 || next[2] < 0.004 ? [hsv[0], next[1], next[2]] : next;
      paint();
    },
  };
}

const stroke = (session: Session) => ({ begin: () => session.begin(), commit: () => session.commit() });

/** Every colour in the piece and its presets, without near-duplicates. */
function paletteOf(session: Session): string[] {
  const { def } = session.entry.create;
  const keys = Object.keys(def.params).filter((k) => (def.params[k] as Param).kind === 'color' || (def.params[k] as Param).kind === 'colors');
  const out = new Set<string>();
  const take = (v: unknown) => { for (const c of Array.isArray(v) ? v : [v]) if (typeof c === 'string' && c !== 'transparent') out.add(toHex(c)); };
  for (const k of keys) take(session.base(k));
  for (const p of session.entry.presets) for (const k of keys) take(p.options[k]);
  return [...out].slice(0, 16);
}

/** All single colours side by side, like tubes in a box; one opens at a time underneath. */
export function swatches(session: Session, list: [string, ColorParam][]): Control {
  const palette = paletteOf(session);
  const offs: (() => void)[] = [];
  const drawer = h('div.drawer');
  let opened = '';
  const cells = list.map(([key, p]) => {
    const chip = h('button.chip', { type: 'button', 'aria-label': p.label, 'aria-expanded': 'false', title: p.hint, onclick: () => toggle(key) }, h('i'));
    const cell = h('div.swatch', null, chip, h('span', null, p.label));
    const picker = createPicker({ palette, clear: !!p.clear, set: (c) => session.setOption(key, c), ...stroke(session) });
    const back = h('button.quiet', { type: 'button', onclick: () => session.setOption(key, session.base(key)) }, `還原${p.label}`);
    offs.push(session.options.watch(() => { back.hidden = !session.changed(key); cell.classList.toggle('edited', !back.hidden); }), follow<string>(session, key, (c) => {
      chip.classList.toggle('none', c === 'transparent');
      chip.style.setProperty('--c', c);
      picker.show(c);
    }));
    return { key, p, cell, chip, picker, back };
  });
  const toggle = (key: string) => {
    opened = opened === key ? '' : key;
    for (const c of cells) c.chip.setAttribute('aria-expanded', String(c.key === opened));
    const c = cells.find((x) => x.key === opened);
    drawer.replaceChildren(...(c ? [...(c.p.hint ? [h('p.hint', null, c.p.hint)] : []), c.picker.el, c.back] : []));
    // Where there is room, bring the picker in; on a phone keep the tubes on top of it.
    const low = (el.closest('.panel')?.clientHeight ?? 999) < 420;
    if (c) requestAnimationFrame(() => (low ? el : drawer).scrollIntoView({ block: low ? 'start' : 'nearest', behavior: 'smooth' }));
  };
  const el = h('div.colours', null, h('div.swatches', null, cells.map((c) => c.cell)), drawer);
  return { el, off: () => offs.forEach((f) => f()) };
}

/** An ordered list of colours. */
export function paletteRow(session: Session, key: string, p: ColorsParam): Control {
  const m = mark(session, key, p.label);
  const bar = h('div.palette', { role: 'group', 'aria-label': p.label });
  const drawer = h('div.drawer');
  let at = -1;
  let list: string[] = [];
  const picker = createPicker({
    palette: paletteOf(session), clear: false, ...stroke(session),
    set: (c) => { if (at >= 0 && list[at] !== c) session.setOption(key, list.map((x, i) => (i === at ? c : x))); },
  });
  const remove = h('button.quiet', { type: 'button', onclick: () => { const i = at; at = -1; session.setOption(key, list.filter((_, k) => k !== i)); render(); } }, '移除這個顏色');
  function render() {
    bar.replaceChildren(
      ...list.map((c, i) => h('button.chip', { type: 'button', 'aria-label': `${p.label} ${i + 1}`, 'aria-expanded': String(i === at), style: { '--c': c }, onclick: () => { at = at === i ? -1 : i; render(); } }, h('i'))),
      ...(list.length < 10 ? [h('button.add', { type: 'button', 'aria-label': '加一個顏色', onclick: () => { at = list.length; session.setOption(key, [...list, list[list.length - 1] ?? '#808080']); } }, icons.plus())] : []),
    );
    if (at >= 0 && list[at]) { picker.show(list[at]); if (!drawer.firstChild) drawer.append(picker.el, remove); remove.hidden = list.length < 2; }
    else drawer.replaceChildren();
  }
  const stop = follow<readonly string[]>(session, key, (v) => { list = [...v]; if (at >= list.length) at = -1; render(); });
  const el = h('div.colours', null, h('div.palette-head', null, m.el, h('span', null, p.label)), bar, drawer);
  return { el, off: () => { m.off(); stop(); } };
}
