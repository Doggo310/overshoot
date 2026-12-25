import { curves, type Score } from '../../core';

/** The hand moves the lever between -1 and 1; with grip 0 it has let go. */
export function leverScore(): Score {
  const load = 0.35, wait = 1.42, snap = 1.92, hold = 4.7, a = hold + 0.12, b = a + 0.42, c = b + 0.78, end = 7.6, cut = snap - 0.012;
  return {
    tracks: {
      hand: { label: '手的位置', count: 1, keys: [
        { t: load, v: -1.05, e: [0.5, 0, 0.5, 1] }, { t: wait, v: -0.08, e: 'linear' }, { t: snap - 0.1, v: -0.03, e: curves.gather }, { t: snap, v: 0.4, e: 'hold' },
        { t: a - 0.09, v: 1.05, e: curves.gather }, { t: a, v: -0.4, e: 'hold' }, { t: b - 0.08, v: -1.05, e: curves.gather }, { t: b, v: 0.4, e: 'hold' }, { t: c - 0.13, v: 1.05, e: curves.gather }, { t: c, v: -0.4 },
      ] },
      grip: { label: '手的力道', count: 1, keys: [
        { t: load, v: 1, e: 'hold' }, { t: snap + 0.1, v: 0, e: 'hold' },
        { t: a - 0.09, v: 1, e: 'hold' }, { t: a + 0.05, v: 0, e: 'hold' }, { t: b - 0.08, v: 1, e: 'hold' }, { t: b + 0.05, v: 0, e: 'hold' }, { t: c - 0.13, v: 1, e: 'hold' }, { t: c + 0.05, v: 0 },
      ] },
      camera: { label: '鏡頭推近', count: 1, unit: '×', keys: [{ t: 0, v: 1.03, e: curves.swing }, { t: snap, v: 1.07, e: curves.settle }, { t: snap + 0.5, v: 1, e: 'linear' }, { t: hold, v: 1.02, e: curves.swing }, { t: end, v: 1.03 }] },
      close: { label: '特寫', count: 1, keys: [{ t: 0, v: -1, e: 'hold' }, { t: cut, v: 0, e: 'hold' }, { t: b + 0.014, v: 1, e: 'hold' }, { t: c, v: 0, e: 'hold' }, { t: c + 0.42, v: 0, e: curves.swing }, { t: end, v: -1 }] },
      orbit: { label: '鏡頭繞行', count: 1, unit: '°', keys: [{ t: 0, v: -7, e: 'linear' }, { t: snap, v: -3, e: 'linear' }, { t: hold, v: 5, e: curves.swing }, { t: end, v: -7 }] },
    },
    marks: [{ t: wait, label: '頂住' }, { t: snap, label: '翻過去' }, { t: a, label: '關' }, { t: b, label: '開' }, { t: c, label: '關' }],
    hold,
    end,
  };
}
