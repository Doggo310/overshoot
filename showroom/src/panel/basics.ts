import type { FlagParam, PickParam, TextParam } from '../../../src/core';
import { h, spring } from '../lib/dom';
import type { Session } from '../session';
import { follow, row, type Control } from './row';

export function textRow(session: Session, key: string, p: TextParam): Control {
  const field = p.multiline
    ? h('textarea', { rows: 1, placeholder: '無', 'aria-label': p.label, maxlength: p.max, spellcheck: 'false' })
    : h('input', { type: 'text', placeholder: '無', 'aria-label': p.label, maxlength: p.max, spellcheck: 'false', autocomplete: 'off', enterkeyhint: 'done' });
  const { el, off } = row(session, key, p, p.multiline ? 'text tall' : 'text', field);
  const grow = () => {
    if (!p.multiline) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  };
  const stop = follow<string>(session, key, (v) => { if (field.value !== v) field.value = v; grow(); });
  let composing = false;
  // While an input method is composing the piece keeps still: half-typed Zhuyin is not the text.
  field.addEventListener('compositionstart', () => (composing = true));
  field.addEventListener('compositionend', () => { composing = false; session.setOption(key, field.value); });
  field.addEventListener('input', () => { grow(); if (!composing) session.setOption(key, field.value); });
  field.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape' || ((e as KeyboardEvent).key === 'Enter' && !p.multiline && !(e as KeyboardEvent).isComposing)) field.blur();
  });
  el.addEventListener('click', (e) => { if (e.target !== field && !(e.target as Element).closest('.mark')) field.focus(); });
  requestAnimationFrame(grow);
  const wide = new ResizeObserver(grow);
  wide.observe(el);
  return { el, off: () => { off(); stop(); wide.disconnect(); } };
}

export function flagRow(session: Session, key: string, p: FlagParam): Control {
  const knob = h('i.switch', null, h('i'));
  const { el, off } = row(session, key, p, 'flag', knob);
  el.tabIndex = 0;
  el.setAttribute('role', 'switch');
  el.setAttribute('aria-label', p.label);
  const stop = follow<boolean>(session, key, (v) => el.setAttribute('aria-checked', String(!!v)));
  const flip = () => session.setOption(key, !session.value(key));
  el.addEventListener('click', flip);
  el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); flip(); } });
  return { el, off: () => { off(); stop(); } };
}

/** A row of picks with one plate that slides under the chosen one. */
export function segments<T extends string>(of: Record<T, string>, label: string, choose: (v: T) => void) {
  const keys = Object.keys(of) as T[];
  const plate = h('i.plate');
  const buttons = keys.map((k) => h('button', { type: 'button', role: 'radio', 'data-value': k, onclick: () => choose(k) }, of[k]));
  const el = h('div.segments', { role: 'radiogroup', 'aria-label': label }, plate, buttons);
  let box = { x: 0, y: 0, w: 0, h: 0 };
  let from = box;
  const slide = spring(1, (p) => {
    const m = (a: number, b: number) => a + (b - a) * p;
    plate.style.transform = `translate(${m(from.x, box.x)}px, ${m(from.y, box.y)}px)`;
    plate.style.width = `${Math.max(0, m(from.w, box.w))}px`;
    plate.style.height = `${Math.max(0, m(from.h, box.h))}px`;
  }, { stiffness: 560, damping: 36 });
  let chosen: T = keys[0];
  const settle = (move: boolean) => {
    const b = buttons[keys.indexOf(chosen)];
    if (!b?.offsetWidth) return;
    from = move && box.w ? { ...box } : { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
    box = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
    slide.jump(move ? 0 : 1);
    if (move) slide.to(1);
  };
  const size = new ResizeObserver(() => settle(false));
  size.observe(el);
  el.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const next = keys[(keys.indexOf(chosen) + d + keys.length) % keys.length];
    choose(next);
    buttons[keys.indexOf(next)].focus();
  });
  return {
    el,
    set(v: T) {
      const move = chosen !== v;
      chosen = v;
      buttons.forEach((b, i) => { b.setAttribute('aria-checked', String(keys[i] === v)); b.tabIndex = keys[i] === v ? 0 : -1; });
      settle(move);
    },
    off: () => { size.disconnect(); slide.stop(); },
  };
}

export function pickRow(session: Session, key: string, p: PickParam): Control {
  const seg = segments(p.of, p.label, (v) => session.setOption(key, v));
  const long = Object.values(p.of).join('').length + Object.keys(p.of).length * 2 > 17;
  const { el, off } = row(session, key, p, long ? 'pick below' : 'pick', seg.el);
  const stop = follow<string>(session, key, (v) => seg.set(v));
  return { el, off: () => { off(); stop(); seg.off(); } };
}
