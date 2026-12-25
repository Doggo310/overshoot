import { curves, type Key, type Score } from '../../core';

/** When each letter is let go: pairs and rests, never a drum machine. */
function sagBeats(n: number, seed: number): number[] {
  const gaps = [0.85, 0.62, 0.3, 0.8, 0.34, 0.6, 0.26, 0.5], out = [0];
  for (let i = 1; i < n; i++) out.push(out[i - 1] + gaps[(i - 1 + (seed - 1) * 3) % gaps.length]);
  // Many letters come as a shower: the whole word has to be there in good time.
  const most = Math.min(2.25, 0.5 + n * 0.4), last = out[n - 1] || 1, by = last > most ? most / last : 1;
  return out.map((t) => t * by);
}

export function sagScore(o: { last: string; seed: number }, units: number): Score {
  const beats = sagBeats(Math.max(1, units), o.seed), all = beats[beats.length - 1];
  const tail = o.last === 'none' ? all : all + 1.35, sink = tail + 1.05, hold = (o.last === 'none' ? all + 3.2 : sink + 2.6), let_go = hold + 0.42, end = hold + 1.24;
  /* it yields, catches, and yields again */
  const deep = o.last === 'none' ? 0 : 1, drops: Key[] = [];
  beats.forEach((t, i) => drops.push({ t, v: i + 1, e: 'hold' }));
  if (o.last === 'letter' && units > 1) drops[units - 1].t = tail;
  return {
    tracks: {
      drop: { label: '落下', count: 1, keys: drops },
      ball: { label: '最後一個', count: 1, keys: [{ t: tail - 0.01, v: 0, e: 'hold' }, { t: tail, v: o.last === 'ball' ? 1 : 0 }] },
      give: { label: '再沉一點', count: 1, keys: [{ t: sink, v: 0, e: [0.45, 0, 0.35, 1] }, { t: sink + 0.8, v: deep * 0.7, e: 'linear' }, { t: sink + 0.98, v: deep * 0.73, e: [0.5, 0, 0.3, 1] }, { t: sink + 1.6, v: deep }] },
      pluck: { label: '拉下一端', count: 1, keys: [{ t: hold, v: 0, e: [0.4, 0, 0.3, 1] }, { t: let_go - 0.05, v: 1, e: 'linear' }, { t: let_go, v: 1.02, e: [0.3, 0, 0.6, 1] }, { t: let_go + 0.05, v: 0 }] },
      snap: { label: '彈開', count: 1, keys: [{ t: let_go, v: 0, e: 'linear' }, { t: let_go + 0.46, v: 1 }] },
      hum: { label: '餘振', count: 1, keys: [{ t: 0, v: 0.35, e: curves.settle }, { t: 0.16, v: 0.1, e: 'hold' }, { t: 0.2, v: 0, e: 'hold' }, { t: sink, v: 0, e: curves.swing }, { t: sink + 0.55, v: 0.16 * deep, e: 'linear' }, { t: sink + 1.2, v: 0.16 * deep, e: curves.settle }, { t: sink + 1.7, v: 0, e: 'hold' }, { t: let_go + 0.22, v: 0, e: curves.snap }, { t: let_go + 0.5, v: 1, e: curves.settle }, { t: end, v: 0.35 }] },
      camera: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -0.7, e: curves.swing }, { t: sink, v: 0.35, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -0.7 }] },
    },
    marks: [{ t: 0.12, label: '第一個' }, { t: all + 0.25, label: '最後一個字' }, { t: tail + 0.3, label: '輕的' }, { t: sink, label: '沉下去' }, { t: let_go, label: '放手' }],
    hold,
    end,
  };
}
