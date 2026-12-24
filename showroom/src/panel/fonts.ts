import type { FontParam } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';
import { icons } from './icons';
import { numberRow } from './number';
import { follow, mark, type Control } from './row';

export interface Face {
  /** Family in showroom/fonts/fonts.css; empty for the visitor's own system fonts. */
  family: string;
  name: string;
  /** Where the same design can be had by anyone. */
  public: string;
  weights: [min: number, max: number, step: number];
  after: string;
}
const cjk = '"OS Sans TC", sans-serif';
export const SYSTEM = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
export const faces: Face[] = [
  { family: 'OS Grotesk', name: 'Inter Tight', public: 'Inter Tight', weights: [100, 900, 100], after: cjk },
  { family: 'OS Wide', name: 'Zalando Expanded', public: 'Zalando Sans Expanded', weights: [200, 900, 100], after: cjk },
  { family: 'OS Didone', name: 'Bodoni Moda', public: 'Bodoni Moda', weights: [400, 900, 100], after: '"OS Serif TC", serif' },
  { family: 'OS Tall', name: 'Anton', public: 'Anton', weights: [400, 400, 100], after: cjk },
  { family: 'OS Sans TC', name: '思源黑體', public: 'Noto Sans TC', weights: [100, 900, 100], after: 'sans-serif' },
  { family: 'OS Serif TC', name: '思源宋體', public: 'Noto Serif TC', weights: [200, 900, 100], after: 'serif' },
  { family: 'OS Round TC', name: '昭源環方', public: 'Chiron GoRound TC', weights: [200, 900, 100], after: 'sans-serif' },
  { family: 'OS Lubrifont', name: '滑油字', public: 'WDXL Lubrifont TC', weights: [400, 400, 100], after: 'sans-serif' },
  { family: 'OS Hand TC', name: '芫荽手寫', public: 'Iansui', weights: [400, 400, 100], after: 'cursive' },
  { family: 'OS Archivo', name: 'Archivo', public: 'Archivo', weights: [100, 900, 100], after: cjk },
  { family: 'OS Barlow Cond', name: 'Barlow Condensed', public: 'Barlow Condensed', weights: [500, 700, 100], after: cjk },
  { family: 'OS Mono', name: 'Geist Mono', public: 'Geist Mono', weights: [100, 900, 100], after: cjk },
  { family: '', name: '系統字體', public: '', weights: [100, 900, 100], after: SYSTEM },
];
export const faceOf = (font: string) => faces.find((f) => f.family && font.includes(`"${f.family}"`)) ?? faces[faces.length - 1];
const weightOf = (font: string) => Number(/(?:^|\s)([1-9]00)(?=\s)/.exec(font)?.[1] ?? (/\bbold\b/.test(font) ? 700 : 400));
const write = (f: Face, weight: number) => `${Math.min(f.weights[1], Math.max(f.weights[0], weight))} ${f.family ? `"${f.family}", ` : ''}${f.after}`;

export interface Used { family: string; weight: number }
/** Swap the showroom's font names for the public ones, for code that leaves this page. */
export function publish(font: string): { font: string; from: Used[] } {
  const from: Used[] = [];
  const weight = weightOf(font);
  for (const f of faces) {
    if (!f.family || !(font.includes(`"${f.family}"`) || font.includes(`"${f.public}"`))) continue;
    font = font.replaceAll(`"${f.family}"`, `"${f.public}"`);
    const [min, max, step] = f.weights;
    from.push({ family: f.public, weight: Math.min(max, min + Math.max(0, Math.round((weight - min) / step)) * step) });
  }
  return { font, from };
}
/** One stylesheet for every family and weight in use. */
export function googleFonts(used: Used[]): string {
  const by = new Map<string, Set<number>>();
  for (const { family, weight } of used) by.set(family, (by.get(family) ?? new Set()).add(weight));
  const families = [...by].map(([name, w]) => `family=${name.replaceAll(' ', '+')}:wght@${[...w].sort((a, b) => a - b).join(';')}`);
  return families.length ? `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap` : '';
}

/** Each typeface introduces itself. The weight is a slider of its own, as wide as the family goes. */
export function fontRow(session: Session, key: string, p: FontParam): Control {
  const m = mark(session, key, p.label);
  const name = h('span.specimen');
  const head = h('button.font-head', { type: 'button', 'aria-expanded': 'false', onclick: () => toggle() }, h('span.label', null, p.label), name, icons.down());
  const list = h('div.faces', { role: 'radiogroup', 'aria-label': p.label, hidden: true });
  const slot = h('div');
  let control: Control | null = null;
  let face = faces[0];
  let built = false;
  const toggle = () => {
    list.hidden = !list.hidden;
    head.setAttribute('aria-expanded', String(!list.hidden));
    // On a phone the list opens below the fold: bring its head to the top.
    if (!list.hidden && (el.closest('.panel')?.clientHeight ?? 999) < 520) requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    if (built) return;
    built = true; // the specimens pull in font files, so only when asked for
    list.append(...faces.map((f) => h('button', {
      type: 'button', role: 'radio', 'data-face': f.family || 'system', 'aria-checked': String(f === face), style: { 'font-family': f.family ? `"${f.family}", ${f.after}` : f.after },
      onclick: () => session.setOption(key, write(f, weightOf(String(session.value(key))))),
    }, f.name)));
  };
  const stop = follow<string>(session, key, (v) => {
    const next = faceOf(v);
    if (next !== face || !control) {
      control?.off();
      control = null;
      face = next;
      const [min, max, step] = face.weights;
      if (max > min) {
        const now = () => String(session.value(key));
        const base = () => Math.min(max, Math.max(min, weightOf(String(session.base(key)))));
        const word = /(^|\s)([1-9]00|bold|normal)(?=\s)/;
        control = numberRow({
          options: session.options,
          value: () => weightOf(now()),
          base,
          changed: () => weightOf(now()) !== base(),
          begin: () => session.begin(),
          commit: () => session.commit(),
          setOption: (_, w) => session.setOption(key, word.test(now()) ? now().replace(word, `$1${w}`) : `${w} ${now()}`),
        }, `${key}-weight`, { kind: 'num', label: '字重', default: base(), min, max, step });
      }
      slot.replaceChildren(...(control ? [control.el] : []));
    }
    name.textContent = face.name;
    name.style.fontFamily = face.family ? `"${face.family}", ${face.after}` : face.after;
    for (const b of list.children) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.face === (face.family || 'system')));
  });
  const el = h('div.font', null, h('div.font-line', null, m.el, head), list, slot);
  return { el, off: () => { m.off(); stop(); control?.off(); } };
}
