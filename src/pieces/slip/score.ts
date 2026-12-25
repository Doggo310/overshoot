import type { Score, Signal } from '../../core';

/** One line of the order: what, how much of it, for how much. */
export interface SlipItem { name: string; count: string; price: string }
export interface SlipOrder { items: SlipItem[]; title: string[]; label: string; sum: string; unit: string }

/** '1,250.00' → 1250, '—' → nothing. */
const slipAmount = (s: string) => {
  const bare = s.replace(/[\s,_']/g, '');
  const hit = /^[^\d+\-−.]*([+\-−]?)[^\d.]*(\d*\.?\d+)\D*$/.exec(bare);
  return hit ? (hit[1] && hit[1] !== '+' ? -1 : 1) * Number(hit[2]) : null;
};

/** 'Espresso | 2 | 6.00' per line; the sum is worked out unless it was written behind the word for it. */
export function slipOrder(o: { lines: string; title: string; total: string; currency: string }): SlipOrder {
  const cells = (s: string) => s.split(/[|｜]/).map((c) => c.trim());
  const items = o.lines.split('\n').filter((l) => l.trim()).slice(0, 40).map((l) => {
    const [name, a = '', b] = cells(l);
    return b === undefined ? { name, count: '', price: a } : { name, count: a, price: b };
  });
  const [label, given = ''] = cells(o.total);
  let sum = given;
  if (!given && label) {
    let all = 0, places = 0, found = false;
    for (const { price } of items) {
      const v = slipAmount(price);
      if (v === null) continue;
      found = true;
      all += v;
      places = Math.max(places, (/\.(\d+)/.exec(price)?.[1] ?? '').length);
    }
    if (found) sum = `${all < 0 ? '−' : ''}${Math.abs(all).toFixed(places).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  }
  return { items, title: o.title.split('\n').map((l) => l.trim()).filter(Boolean), label: sum ? label : '', sum, unit: sum ? o.currency.trim() : '' };
}

export const SLIP_RIP = 0.25;        // seconds from one edge of the paper to the other, with the moment it sticks
/** Stops after a line, as parts of the longest: short, none, long, none … */
const slipRests = [0.5, 0.12, 1, 0.12, 0.62, 0.12, 0.12, 1];

/**
 * The feed counts rows, not millimetres: 0 the blank tongue of an empty slot, 1 the title, where the film
 * starts and ends, then every line from the last to the first, then the total, then the blank that brings
 * the paper to the teeth. In `next`, -1 is the stub the tear has left.
 */
export function slipScore(o: { lines: string; title: string; total: string; currency: string }): Score {
  const order = slipOrder(o), n = order.items.length;
  const feed: Score['tracks'][string]['keys'] = [{ t: 0, v: 1, e: 'hold' }];
  let t = 0.42, row = 1;
  const go = (by: number, takes: number, rest: number) => {
    feed.push({ t, v: row, e: [0.3, 0.1, 0.6, 1] });
    t += takes;
    row += by;
    feed.push({ t, v: row, e: 'hold' });
    t += rest;
  };
  if (n) {
    const rest = slipRests, sum = Array.from({ length: n - 1 }, (_, i) => rest[i % rest.length]).reduce((a, b) => a + b, 0);
    const step = Math.min(0.1, 1.5 / n), pause = Math.min(0.46, sum ? (2.35 - n * step) / sum : 0);
    for (let i = 0; i < n; i++) go(1, step, i < n - 1 ? Math.max(0, pause * rest[i % rest.length]) : 0);
  }
  if (order.sum) { t += 0.46; go(1, 0.44, 0.2); } else { t += 0.2; row++; }
  go(1, 0.1, 0);
  const done = t, hold = done + 2.05, tear = hold + 0.5, gone = tear + 0.8, end = tear + 1.88;
  return {
    tracks: {
      feed: { label: '出紙', count: 1, unit: '行', keys: feed },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: [0.45, 0, 0.35, 1] }, { t: done + 0.1, v: 0.94, e: [0.2, 0.4, 0.5, 1] }, { t: tear + 0.7, v: 1, e: [0.55, 0, 0.2, 1] }, { t: end, v: 0 }] },
      light: { label: '掃光', count: 1, keys: [{ t: 0, v: 0, e: [0.4, 0, 0.6, 1] }, { t: done - 0.1, v: 0.6, e: [0.3, 0.2, 0.3, 1] }, { t: done + 0.75, v: 1, e: 'hold' }, { t: tear + 0.7, v: 1, e: [0.55, 0, 0.3, 1] }, { t: end - 0.05, v: 0 }] },
      pull: { label: '撕', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.75, 0.6] }, { t: tear, v: 1, e: [0.45, 0.1, 0.5, 0.85] }, { t: gone, v: 2 }] },
      next: { label: '下一張', count: 1, unit: '行', keys: [{ t: tear + 1, v: -1, e: [0.3, 0.1, 0.6, 1] }, { t: tear + 1.1, v: 0, e: 'hold' }, { t: tear + 1.44, v: 0, e: [0.3, 0.1, 0.6, 1] }, { t: tear + 1.66, v: 1 }] },
    },
    marks: [...(order.sum ? [{ t: done - 0.74, label: '合計' }] : []), { t: tear, label: '撕開' }],
    hold,
    end,
  };
}
/** When the film tears: `pull` has come as far as the paper goes. */
export const slipTearAt = (s: Score) => s.tracks.pull.keys.find((k) => k.v >= 1)?.t ?? s.hold;
export const slipScript = (_: unknown, s: Score): Signal[] => [{ t: s.hold, value: true, page: true }];
