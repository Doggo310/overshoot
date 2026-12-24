import type { Entry } from '../entry';
import { sequin } from '../../../src/pieces/sequin';

export const entry: Entry = {
  id: 'sequin',
  create: sequin,
  name: '亮片',
  latin: 'Sequin',
  line: '兩千多片雙面圓片，一撫全部翻亮，再撫回去，只有字留在亮面。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'FLIP', options: {} },
    {
      name: 'ON OFF',
      options: {
        text: 'ON\nOFF', font: '900 "OS Wide", "OS Sans TC", sans-serif', size: 0.8, face: '#f4f4f2', panel: '#0a0a0a',
        polish: 0, disorder: 0.3, weight: 0.5, bounce: 0.75, nap: 90, breath: 0.15, light: 0.3,
      },
    },
    {
      name: 'AGAINST THE GRAIN',
      options: {
        text: 'AGAINST\nTHE GRAIN', font: '400 "OS Tall", "OS Sans TC", sans-serif', face: '#f0240a', panel: '#f4f4f2',
        polish: 1, disorder: 0.9, weight: 2.2, bounce: 0.15, nap: 120, breath: 1.2, light: -0.4,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '二到五個粗體字最清楚。字多或筆畫細時亮片會自動變小，整面最多約六千片。',
    '底板的顏色只在亮片掀起時露出來：平常是字下緣的一條細線，起風時是整面。',
    '拖曳就是用手撫：往鱗片方向撫會翻亮，反方向翻暗；太慢只掀到一半，放手就落回去。',
    '字也撫得掉。每一下都會錄進時間軸，循環時回到原本的演出。',
    '拋光設 0 是霧面烤漆，配純白亮面就是翻牌顯示器；設 1 每片都照得出棚燈。',
  ],
  hand: '往右上撫會翻亮，往左下撫會翻暗',
  kind: 'video',
  gpu: { film: [1056, 420], phone: [560, 448], load: 6 },
};
