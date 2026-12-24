import { commonParams, type ColorParam, type Param } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';
import { flagRow, pickRow, textRow } from './basics';
import { paletteRow, swatches } from './color';
import { fontRow } from './fonts';
import { mediaRow } from './media';
import { numberRow } from './number';
import { presetRow } from './presets';
import type { Control } from './row';

function control(session: Session, key: string, p: Param): Control {
  switch (p.kind) {
    case 'media': return mediaRow(session, key, p);
    case 'num': return numberRow(session, key, p);
    case 'text': return textRow(session, key, p);
    case 'flag': return flagRow(session, key, p);
    case 'pick': return pickRow(session, key, p);
    case 'font': return fontRow(session, key, p);
    case 'colors': return paletteRow(session, key, p);
    case 'color': return swatches(session, [[key, p]]);
  }
}

/** A control panel written by the piece's own parameter declarations. */
export function createInspector(session: Session) {
  const { def } = session.entry.create;
  const own = Object.entries(def.params as Record<string, Param>).filter(([, p]) => !p.hidden);
  const controls: Control[] = [];
  const make = (c: Control) => { controls.push(c); return c.el; };
  const group = (name: string, ...kids: (HTMLElement | null)[]) => {
    const inside = kids.filter((k) => k !== null);
    return inside.length ? h('section.group', { 'aria-label': name }, h('h3', null, name), inside) : null;
  };
  const of = (...kinds: Param['kind'][]) => own.filter(([, p]) => kinds.includes(p.kind));

  const colors = of('color') as [string, ColorParam][];
  const common = (['speed', 'exit', 'loop', 'rest', 'trigger', 'seed'] as const).filter((k) => !(k in def.params));
  const reset = h('button.reset', { type: 'button', onclick: () => session.reset() }, '全部還原');
  const el = h('div.inspector', null,
    session.entry.presets.length ? make(presetRow(session)) : null,
    group('畫面', ...of('media').map(([k, p]) => make(control(session, k, p)))),
    group('文字', ...of('text', 'font').map(([k, p]) => make(control(session, k, p)))),
    group('造型', ...of('num', 'pick', 'flag').map(([k, p]) => make(control(session, k, p)))),
    group('顏色', colors.length ? make(swatches(session, colors)) : null, ...of('colors').map(([k, p]) => make(control(session, k, p)))),
    group('播放', ...common.map((k) => make(control(session, k, commonParams[k] as Param)))),
    reset);
  const touched = () => { reset.disabled = !Object.keys(session.options()).length && !session.edit(); };
  const offs = [session.options.watch(touched), session.edit.watch(touched)];
  return { el, destroy: () => { controls.forEach((c) => c.off()); offs.forEach((f) => f()); } };
}
