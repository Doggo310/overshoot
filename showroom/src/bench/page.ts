import type { Held, Piece } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';
import { icons } from './icons';

/** Can this piece be put to work on a page of its own? */
export const usable = (session: Session) => !!session.entry.create.def.control || !!session.entry.create.def.scroll;

/** What is on the stage, as a reader would meet it: a component at its real size, a layout in a page that scrolls. */
export function openPage(session: Session) {
  const { entry } = session;
  const { def } = entry.create;
  const made: Piece<any>[] = [];
  const mine = { ...entry.options, ...session.options(), score: session.edit() };
  const shut = h('button.pg-shut', { type: 'button', 'aria-label': '關閉', title: '關閉（Esc）', onclick: () => box.close() }, icons.close());
  const body = h('div.pg-body', { tabindex: -1 });
  const box = h('dialog.pg', { 'aria-label': `${entry.name}，在網頁裡` }, body, shut);
  document.body.append(box);
  const was = session.piece.playing;
  session.piece.pause();
  box.addEventListener('close', () => {
    made.forEach((p) => p.destroy());
    box.remove();
    if (was) session.piece.play();
  });
  // The bench listens for keys on the window: none of them is meant for it now.
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.showModal();

  if (def.scroll) {
    const spot = h('div');
    body.append(h('div.pg-lead', null, h('b', null, entry.latin), h('span', null, entry.line)), spot, h('div.pg-tail'));
    made.push(entry.create(spot, { ...mine, scroll: true, trigger: 'manual' }));
    body.focus({ preventScroll: true });
    return;
  }
  const use = entry.use ?? { sizes: [[360, 160]] };
  body.classList.add('pg-desk');
  for (const [w, hh] of use.sizes) {
    const stage = h('div.pg-stage', { style: { height: `${hh}px` } });
    const says = h('output');
    const size = h('span', null, `${w} × ${hh}`);
    const sets = (use.set ?? []).map(([name, options]) => h('button', { type: 'button', onclick: () => { p.set(options); tell(); } }, name));
    body.append(h('figure.pg-unit', { style: { width: `${w}px` } }, stage, h('figcaption', null, h('div', null, says, size), sets.length ? h('div.pg-sets', null, sets) : null)));
    const p = entry.create(stage, { ...mine, live: true });
    const word = (v: Held | undefined) => (typeof v === 'string' ? `'${v}'` : typeof v === 'number' ? String(Number(v.toFixed(3))) : String(v));
    const tell = () => { says.textContent = `value ${word(p.value)}`; };
    p.on('value', tell);
    p.on('change', tell);
    tell();
    made.push(p);
  }
}
