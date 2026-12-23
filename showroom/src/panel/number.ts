import type { NumParam } from '../../../src/core';
import { h } from '../lib/dom';
import { follow, row, type Control, type Source } from './row';

const places = (step: number) => (String(step).split('.')[1] ?? '').length;

/** The whole row is the slider: grab it anywhere, pull away from it for fine control, tap the figure to type. */
export function numberRow(session: Source, key: string, p: NumParam): Control {
  const digits = places(p.step);
  const show = (v: number) => (Object.is(Math.round(v * 1e6), -0) ? 0 : v).toFixed(digits);
  const snap = (v: number) => {
    const n = Math.round((v - p.min) / p.step) * p.step + p.min;
    return Number(Math.min(p.max, Math.max(p.min, n)).toFixed(Math.max(digits, places(p.min))));
  };
  const part = (v: number) => Math.min(1, Math.max(0, (v - p.min) / (p.max - p.min)));

  const fill = h('i.fill');
  const zero = h('i.zero');
  const figure = h('button.figure', { type: 'button', tabindex: -1, 'aria-label': `輸入${p.label}` });
  const field = h('input.type-in', { inputmode: p.min < 0 ? 'text' : 'decimal', 'aria-label': p.label, hidden: true, enterkeyhint: 'done' });
  const { el, off } = row(session, key, p, 'num', fill, zero, figure, field);
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', p.label);
  el.setAttribute('aria-valuemin', String(p.min));
  el.setAttribute('aria-valuemax', String(p.max));
  if (p.hint) el.setAttribute('aria-describedby', `hint-${key}`);
  const base = Number(session.base(key));
  zero.style.left = `${part(base) * 100}%`;

  let value = base;
  const stop = follow<number>(session, key, (v) => {
    value = Number(v);
    fill.style.transform = `scaleX(${part(value)})`;
    el.style.setProperty('--at', String(part(value)));
    figure.replaceChildren(show(value), ...(p.unit ? [h('small', null, p.unit)] : []));
    el.setAttribute('aria-valuenow', String(value));
    el.setAttribute('aria-valuetext', show(value) + (p.unit ?? ''));
  });
  const set = (v: number) => { const n = snap(v); if (n !== value) session.setOption(key, n); };

  let id = -1;
  let x = 0;
  let y0 = 0;
  let raw = 0; // unrounded value under the finger
  let moved = false;
  let onMark = false; // a tap on the reset mark; a drag that starts on it is still a drag
  el.addEventListener('pointerdown', (e) => {
    if (e.button || id >= 0 || e.target === field) return;
    onMark = !!(e.target as Element).closest('.mark');
    id = e.pointerId;
    [x, y0, raw, moved] = [e.clientX, e.clientY, value, false];
    el.setPointerCapture(id);
    el.classList.add('on');
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x;
    if (!moved && Math.abs(dx) < 4) return;
    if (!moved) { moved = true; x = e.clientX; session.begin?.(); return; }
    x = e.clientX;
    const away = Math.max(0, Math.abs(e.clientY - y0) - 36);
    const fine = (e.shiftKey ? 0.1 : 1) / (1 + away / 28);
    el.classList.toggle('fine', fine < 0.5);
    raw = Math.min(p.max, Math.max(p.min, raw + (dx / el.clientWidth) * (p.max - p.min) * fine));
    // The shipped value has a small detent.
    const near = Math.abs(raw - base) / (p.max - p.min) * el.clientWidth < 4 && fine > 0.5;
    set(near ? base : raw);
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    el.classList.remove('on', 'fine');
    if (moved) session.commit?.();
    else if (onMark) session.setOption(key, base);
    if (e.type !== 'pointerup' || moved) return;
    const r = figure.getBoundingClientRect();
    if (e.clientX > r.left - 6) edit();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('keydown', (e) => {
    if (e.target === field || e.ctrlKey || e.metaKey) return;
    const big = e.shiftKey ? 10 : 1;
    const to = {
      ArrowRight: value + p.step * big, ArrowUp: value + p.step * big, ArrowLeft: value - p.step * big, ArrowDown: value - p.step * big,
      PageUp: value + (p.max - p.min) / 10, PageDown: value - (p.max - p.min) / 10, Home: p.min, End: p.max,
    }[e.key];
    if (to !== undefined) { e.preventDefault(); e.stopPropagation(); set(to); }
    else if (e.key === 'Enter') { e.preventDefault(); edit(); }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); set(base); }
  });
  function edit() {
    field.hidden = false;
    figure.style.visibility = 'hidden';
    field.value = show(value);
    field.focus();
    field.select();
  }
  const finish = (keep: boolean) => {
    if (field.hidden) return;
    const v = Number(field.value.replace(',', '.').replace('−', '-'));
    field.hidden = true;
    figure.style.visibility = '';
    if (keep && field.value.trim() && Number.isFinite(v)) set(v);
  };
  field.addEventListener('blur', () => finish(true));
  field.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' || e.key === 'Escape') { finish(e.key === 'Enter'); el.focus(); }
  });
  return { el, off: () => { off(); stop(); } };
}
