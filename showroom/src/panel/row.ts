import type { Param } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';

/** What a control needs from the session; a control can also be pointed at part of a value. */
export type Source = Pick<Session, 'value' | 'base' | 'changed' | 'setOption' | 'options'>;

/** Runs `fn` with the value in force: now, and whenever anyone (undo, presets, reset) changes it. */
export function follow<T>(session: Source, key: string, fn: (value: T) => void): () => void {
  let last: string | undefined;
  const read = () => {
    const v = session.value(key) as T;
    const now = JSON.stringify(v);
    if (now === last) return;
    last = now;
    fn(v);
  };
  read();
  return session.options.watch(() => queueMicrotask(read), false);
}

/** The mark that says "not what the piece ships with". Tapping it puts the value back. */
export function mark(session: Source, key: string, label: string) {
  const el = h('button.mark', { type: 'button', 'aria-label': `還原${label}`, title: '還原' });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { e.stopPropagation(); session.setOption(key, session.base(key)); });
  const off = session.options.watch(() => { el.hidden = !session.changed(key); });
  return { el, off };
}

/** Label on the left, control on the right; the hint takes the line under the label while in use. */
export function row(session: Source, key: string, p: Param, cls: string, ...control: Node[]) {
  const m = mark(session, key, p.label);
  const name = h('span.name', null, h('span.label', null, p.label), p.hint ? h('span.hint', { id: `hint-${key}` }, p.hint) : null);
  const el = h('div.row', { class: `row ${cls}`, 'data-key': key }, m.el, name, ...control);
  return { el, name, off: m.off };
}

export interface Control { el: HTMLElement; off: () => void }
