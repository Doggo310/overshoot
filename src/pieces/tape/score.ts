import { curves, type Score } from '../../core';

/** Pulled out in one go, three careful ticks, a click. Read. Let go. */
export function tapeScore(): Score {
  const hold = 5.15, off = hold + 0.44, end = hold + 1.8;
  return {
    tracks: {
      pull: { label: '拉出', count: 1, keys: [{ t: 0.62, v: 0, e: [0.62, 0, 0.14, 1] }, { t: 1.95, v: 1 }] },
      creep: {
        label: '最後幾格', count: 1, unit: '格', keys: [
          { t: 0.3, v: 0, e: curves.snap }, { t: 0.42, v: 1.4, e: 'hold' },
          { t: 0.62, v: 1.4, e: [0.5, 0, 0.3, 1] }, { t: 1.3, v: -3, e: 'hold' },
          { t: 2.1, v: -3, e: [0.7, 0, 0.2, 1] }, { t: 2.2, v: -2, e: 'hold' },
          { t: 2.36, v: -2, e: [0.7, 0, 0.2, 1] }, { t: 2.46, v: -1, e: 'hold' },
          { t: 2.84, v: -1, e: [0.8, 0, 0.2, 1] }, { t: 2.96, v: 0 },
        ],
      },
      grip: { label: '手', count: 1, keys: [{ t: 0.25, v: 1, e: 'hold' }, { t: 3.12, v: 0 }] },
      let: { label: '放開', count: 1, keys: [{ t: off - 0.001, v: 0, e: 'hold' }, { t: off, v: 1 }] },
      close: {
        label: '鏡頭遠近', count: 1, keys: [
          { t: 0, v: 1.6, e: [0.3, 0, 0.6, 1] }, { t: 0.62, v: 1.48, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: 0.4, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: 0.95, e: 'linear' },
          { t: hold, v: 1.04, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: 0.5, e: 'linear' }, { t: off + 0.18, v: 0.52, e: [0.4, 0, 0.1, 1] }, { t: off + 0.58, v: 1.5, e: 'linear' }, { t: end, v: 1.6 },
        ],
      },
      tilt: {
        label: '鏡頭俯角', count: 1, unit: '°', keys: [
          { t: 0, v: 37, e: 'linear' }, { t: 0.62, v: 38, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: 50, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: 18, e: 'linear' },
          { t: hold, v: 10, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: 47, e: 'linear' }, { t: off + 0.18, v: 46, e: [0.4, 0, 0.1, 1] }, { t: off + 0.58, v: 38, e: 'linear' }, { t: end, v: 37 },
        ],
      },
      yaw: {
        label: '鏡頭側轉', count: 1, unit: '°', keys: [
          { t: 0, v: -27, e: 'linear' }, { t: 0.62, v: -26, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: -16, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: -9, e: 'linear' },
          { t: hold, v: -2, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: -14, e: 'linear' }, { t: off + 0.18, v: -15, e: [0.4, 0, 0.1, 1] }, { t: off + 0.58, v: -26, e: 'linear' }, { t: end, v: -27 },
        ],
      },
    },
    marks: [{ t: 0.3, label: '拉緊' }, { t: 0.7, label: '拉出' }, { t: 2.96, label: '對準' }, { t: 3.12, label: '鎖住' }, { t: off, label: '放開' }, { t: off + 0.29, label: '撞回' }],
    hold,
    end,
  };
}
