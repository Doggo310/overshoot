import { clamp, fontAt, graphemes, isCjk } from '../../core';
import type { SlipOrder } from './score';

/** The printed paper, measured in paper widths from its lower end (`s` runs up towards the slot). */
export interface SlipSheet {
  /** How much paper is out after row 0 (tongue), 1 (title), … see slipScore. */
  stops: number[];
  length: number;
  /** One line of small print. */
  em: number;
  /** Between these two heights, right of the third number, the ink is the accent colour. */
  hot: [number, number, number];
  paint(px: number): HTMLCanvasElement;
}

/** The torn edge wanders this far from the teeth. */
export const SLIP_WANDER = 0.075;

interface SlipFace { font: string; mono: string; columns: number }
/**
 * `tall`: how long the paper may be, in widths; it closes up before it gets longer. Where every pixel of height
 * counts (`thrifty`) the title shares a line with the number under it (1), and the sum with its label (2).
 */
export function slipSheet(order: SlipOrder, face: SlipFace, tall: number, thrifty: readonly number[]): SlipSheet {
  const pen = document.createElement('canvas').getContext('2d')!;
  const U = 1000;                                     // measure large: small sizes are rounded by some browsers
  const wide = (font: string, s: string, tight = 0) => { pen.font = fontAt(font, U); return pen.measureText(s).width / U + tight * Math.max(0, graphemes(s).length - 1); };
  const cell = Math.max(0.3, wide(face.mono, '0'));
  const em = 1 / (cell * face.columns), side = em * cell * 1.5, inner = 1 - side * 2;
  const room = inner / em;                             // the line, in em

  /** Break without cutting words where that can be helped. */
  const wrap = (s: string, font: string, max: number, tight = 0): string[] => {
    const out: string[] = [];
    let line = '';
    const parts = s.split(/(\s+)/).flatMap((w) => (/\s/.test(w) ? [w] : [...w].some(isCjk) || wide(font, w, tight) > max ? graphemes(w) : [w]));
    for (const p of parts) {
      if (line.trim() && wide(font, line + p.trimEnd(), tight) > max) { out.push(line.trimEnd()); line = /\s/.test(p) ? '' : p; } else line += p;
    }
    if (line.trim() || !out.length) out.push(line.trimEnd());
    return out;
  };

  /* columns: the figures on the right share their decimal point, the amounts stand in the middle */
  const cents = (p: string) => { const k = p.lastIndexOf('.'); return k < 0 || /[^\d]/.test(p.slice(k + 1)) ? 0 : p.length - k; };
  const after = Math.max(0, ...order.items.map((i) => cents(i.price)));
  const priced = Math.max(0, ...order.items.map((i) => wide(face.mono, i.price) + (after - cents(i.price)) * cell));
  const counted = Math.max(0, ...order.items.map((i) => wide(face.mono, i.count)));
  const longest = Math.max(0, ...order.items.map((i) => wide(face.mono, i.name)));
  const middle = counted ? Math.min(Math.max(room * 0.6, longest + counted + cell * 1.5), room - priced - cell * 2) : room - priced - (priced ? cell * 1.5 : 0);
  const names = order.items.map((i) => wrap(i.name, face.mono, Math.max(cell * 6, middle - (counted ? counted + cell * 1.2 : 0))));

  const headTight = -0.03, headEm = 2;
  const title = order.title.slice(0, 1).flatMap((l) => wrap(l, face.font, room / headEm, headTight));
  const small = order.title.slice(1).flatMap((l) => wrap(l, face.mono, room));
  const sumTight = -0.045;
  const sumWide = order.sum ? wide(face.font, order.sum, sumTight) : 1;
  pen.font = fontAt(face.font, U);
  const ink = pen.measureText(order.sum || '0');
  const sumUp = ink.actualBoundingBoxAscent / U, sumDown = Math.max(0, ink.actualBoundingBoxDescent / U);

  /* From generous to tight until it fits; after that the whole paper has to be shown smaller. */
  let plan = measure(1.7, 0);
  for (const close of thrifty) for (let i = 0; i <= 24 && plan.length > tall; i++) plan = measure((close ? 1 : 1.7) * (1 - i / 24), close);
  function measure(air: number, close: number) {
    const paired = close > 0 && small.length > 0 && title.length === 1 && wide(face.font, title[0], headTight) * headEm + wide(face.mono, small[0]) + 1.5 < room;
    const lead = 1.34 + 0.42 * air;
    const tail = em * (2.8 + 2.8 * air);
    let s = Math.max(tail, SLIP_WANDER + em * 1.6);
    const stops = [s];
    const base = { small: [] as number[], title: [] as number[], items: [] as number[], rule: 0, sum: 0, label: 0 };
    for (let i = small.length - 1; i >= (paired ? 1 : 0); i--) { base.small[i] = s + 0.24 * em; s += em * 1.36; }
    if (small.length && title.length) s += em * 0.3;
    for (let i = title.length - 1; i >= 0; i--) { base.title[i] = s + em * headEm * 0.22; s += em * headEm * 1.06; }
    if (paired) base.small[0] = base.title[0];
    s += em * (0.5 + 0.9 * air);
    stops.push(s);
    for (let i = order.items.length - 1; i >= 0; i--) {
      base.items[i] = s + em * (0.3 + (names[i].length - 1) * lead);   // of its first line
      s += em * lead * names[i].length;
      stops.push(s);
    }
    let size = 0, sideways = false;
    if (order.sum) {
      base.rule = s + em * (0.34 + 0.3 * air);
      s = base.rule + em * (0.75 + 0.55 * air);
      size = Math.min(inner / sumWide, (0.2 + 0.12 * air + (sumWide < 1.1 ? 0.14 * air : 0)) / Math.max(0.3, sumUp));
      const beside = inner - em * (wide(face.mono, `${order.label}${order.unit}`) + 2.5);
      const row = close > 1 && beside > sumWide * 0.1;
      sideways = row;
      if (row) size = Math.min(size, beside / sumWide, 0.13 / Math.max(0.3, sumUp));
      base.sum = s + sumDown * size;
      s = base.sum + sumUp * size + (row ? 0 : em * (0.62 + 0.3 * air));
      base.label = row ? base.sum : s;
      if (!row) s += em * 1.05;
    }
    stops.push(s);
    s += SLIP_WANDER + em * (0.35 + 0.4 * air);
    stops.push(s);
    return { stops, base, size, lead, paired, beside: sideways, length: s };
  }

  return {
    stops: plan.stops, em, length: plan.length,
    hot: order.sum ? [plan.base.sum - sumDown * plan.size - em * 0.3, plan.beside ? plan.base.sum + (sumUp + 0.02) * plan.size : plan.base.label - em * 0.32, plan.beside ? 1 - side - sumWide * plan.size - em * 0.2 : 0] : [-9, -9, 0],
    paint(px) {
      const c = document.createElement('canvas'), all = plan.length + 0.1, { base } = plan;
      c.width = Math.round(px);
      c.height = Math.round(px * all);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      const X = (x: number) => x * c.width, Y = (s: number) => c.height * (1 - s / all);
      /** The head is cold after a stop: the foot of a line, which is burnt first, comes out a little lighter. */
      const burn = (s: number, high: number, cold: number) => {
        const g = ctx.createLinearGradient(0, Y(s), 0, Y(s + high)), k = Math.round(cold * 255);
        g.addColorStop(0, `rgb(${k},${k},${k})`);
        g.addColorStop(0.55, '#000');
        ctx.fillStyle = g;
      };
      const set = (s: string, font: string, size: number, x: number, y: number, align: 'left' | 'right', tight = 0) => {
        ctx.font = fontAt(font, X(size));
        ctx.textAlign = 'left';
        const chars = tight ? graphemes(s) : [s];
        let at = X(x) - (align === 'right' ? X(wide(font, s, tight) * size) : 0);
        for (let i = 0; i < chars.length; i++) {
          ctx.fillText(chars[i], at, Y(y));
          const both = ctx.measureText(chars[i] + (chars[i + 1] ?? '')).width;
          at += both - (chars[i + 1] ? ctx.measureText(chars[i + 1]).width : 0) + X(tight * size);
        }
      };
      small.forEach((l, i) => { burn(base.small[i], em * 0.72, 0.12); set(l, face.mono, em, i || !plan.paired ? side : 1 - side, base.small[i], i || !plan.paired ? 'left' : 'right'); });
      title.forEach((l, i) => { burn(base.title[i], em * headEm * 0.72, 0.1); set(l, face.font, em * headEm, side - em * 0.1, base.title[i], 'left', headTight); });
      order.items.forEach((it, i) => {
        const y = base.items[i];
        names[i].forEach((l, k) => { burn(y - k * plan.lead * em, em * 0.72, k ? 0 : 0.05 + 0.1 * ((i * 7) % 3) / 2); set(l, face.mono, em, side, y - k * plan.lead * em, 'left'); });
        burn(y, em * 0.72, 0.05 + 0.1 * ((i * 7) % 3) / 2);
        if (it.count) set(it.count, face.mono, em, side + middle * em, y, 'right');
        if (it.price) set(it.price, face.mono, em, 1 - side - (after - cents(it.price)) * cell * em, y, 'right');
      });
      if (order.sum) {
        ctx.fillStyle = '#000';
        const h = Math.max(1, Math.round(X(em * 0.13)));
        ctx.fillRect(Math.round(X(side)), Math.round(Y(base.rule)) - h, Math.round(X(inner)), h);
        burn(base.sum, plan.size * sumUp, 0.1);
        // Large figures carry their own white space: hang them out so that the ink meets the margin.
        ctx.font = fontAt(face.font, X(plan.size));
        const last = graphemes(order.sum).pop()!, m = ctx.measureText(last), spare = (m.width - m.actualBoundingBoxRight) / c.width;
        set(order.sum, face.font, plan.size, 1 - side + clamp(spare, 0, em), base.sum, 'right', sumTight);
        ctx.fillStyle = '#000';
        set(order.label, face.mono, em, side, base.label, 'left');
        if (order.unit) set(order.unit, face.mono, em, plan.beside ? side + em * (wide(face.mono, order.label) + 0.6) : 1 - side, base.label, plan.beside ? 'left' : 'right');
      }
      return c;
    },
  };
}
