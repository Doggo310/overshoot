import type { Entry } from '../entry';
import { hang } from '../../../src/pieces/hang';

export const entry: Entry = {
  id: 'hang',
  create: hang,
  name: '懸珠',
  latin: 'Hang',
  line: '一千多顆鋼球各掛一條鋼索，散開之後，只有一個位置看得到字。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'HANG ON', options: {} },
    {
      name: 'NO STRINGS',
      options: {
        text: 'NO\nSTRINGS', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', stone: '#f4f4f2', steel: '#1c1d1f',
        count: 1400, ahead: 0.45, stretch: 2.2, swell: 0.6, depth: 0.7, light: 0.5, focus: 0.3,
      },
    },
    {
      name: 'PLUMB',
      options: {
        text: 'PLUMB', font: '900 "OS Wide", "OS Sans TC", sans-serif', steel: '#f0240a', red: '#f4f4f2',
        count: 520, ahead: 0.1, stretch: 0.2, swell: 0.4, depth: 1.5, light: -0.6, polish: 1,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '粗體、字少最清楚。二到八個字母最好，筆畫細的字會變成一排單顆的球。',
    '直的畫面最能看到鋼索；橫的畫面會自己選一行或兩行。',
    '每顆球只在自己的軌道上移動，誰也不超過誰，所以鋼索不會打結。',
    '混凝土顏色調淺，整個場地會變成白天的展廳，鋼球改深色就成了剪影。',
    '停留時鏡頭仍在慢慢移動，字邊會有一點視差，這是故意的。',
  ],
  hand: '手伸進鋼索裡撥，波會一排一排傳出去；鏡頭跟著走，字會散開再回來',
  kind: 'video',
  gpu: { film: [560, 930], phone: [560, 448], load: 5 },
};
