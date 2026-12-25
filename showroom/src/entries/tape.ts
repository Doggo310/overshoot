import type { Entry } from '../entry';
import { tape } from '../../../src/pieces/tape';

export const entry: Entry = {
  id: 'tape',
  create: tape,
  name: '捲尺',
  latin: 'Tape',
  line: '從黑色外殼拉出來的鋼捲尺；紅線壓在哪一格，數字就是多少。',
  options: { font: '600 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: '長度', options: {} },
    {
      name: '預算',
      options: {
        value: 41.5, min: 0, max: 100, step: 0.5, major: 10, unit: 'K EUR', label: '年度預算',
        font: '500 "OS Mono", "OS Sans TC", monospace', shell: '#f4f4f2', blade: '#0a0a0a', ground: '#c9cac9',
      },
    },
    {
      name: '水溫',
      options: {
        value: 37, min: -10, max: 60, step: 1, major: 5, unit: '°C', label: '水溫', pitch: 14, glide: 0.6,
        font: '400 "OS Tall", "OS Sans TC", sans-serif', shell: '#f0240a', blade: '#f4f4f2', mark: '#0a0a0a', ground: '#0a0a0a',
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '適合一個範圍大、又要調得準的數字：尺寸、金額、溫度。拖曳粗調，方向鍵一格一格走，點尺面上的刻度會直接過去。',
    '放進頁面時寬 320 px、高 96 px 以上；高度決定字的大小，寬度決定看得到幾格。',
    '值是紅線壓住的那一格，已經貼齊「一格多少」，不會超出最小值與最大值。',
    '關掉「放手後鎖住」，一放手就捲回最小值，適合按住才算數的操作。',
  ],
  hand: '往左拉出尺帶，甩一下會滑行；點一格就過去',
  kind: 'video',
  use: {
    sizes: [[360, 110], [420, 140], [300, 96]],
    set: [['設成 47.3', { value: 47.3 }], ['歸零', { value: 0 }], ['改成 0–3 m', { min: 0, max: 3, step: 0.01, unit: 'm', value: 1.68 }]],
  },
  gpu: { film: [880, 600], phone: [560, 448], load: 3 },
};
