import type { Entry } from '../entry';
import { domino } from '../../../src/pieces/domino';

export const entry: Entry = {
  id: 'domino',
  create: domino,
  name: '骨牌',
  latin: 'Domino',
  line: '推倒第一片，上千片跟著倒；全倒之後，字自己站起來。',
  options: { font: '700 "OS Archivo", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'STILL', options: {} },
    {
      name: 'NEXT',
      options: {
        text: 'NEXT', font: '700 "OS Grotesk", "OS Sans TC", sans-serif', floor: '#f4f4f2', face: '#f0240a',
        size: 1.15, weight: 1.5, thick: 0.19, spring: 0.75, polish: 0.35, shade: 0.85,
      },
    },
    {
      name: 'AFTER YOU',
      options: {
        text: 'AFTER\nYOU', font: '700 "OS Barlow Cond", "OS Sans TC", sans-serif', floor: '#0a0a0a',
        weight: 0.75, thick: 0.09, gap: 0.4, spring: 1.8, polish: 1, shade: 0.8, lens: 1.6,
      },
    },
  ],
  ground: '#f0240a',
  notes: [
    '字底下的骨牌裝了彈簧：跟著倒，等全部倒完再站起來。被推倒也一樣，自己會回來。',
    '片數跟著字數走，大約一千到三千片；一到六個字最好看，中文建議四個字以內。',
    '筆畫中等粗細的字體比特粗體清楚，因為站著的骨牌本身有高度，會遮掉一排空隙。',
    '改「份量」會連整段時間一起拉長或縮短，自己排過關鍵格的話要再對一次。',
  ],
  hand: '推倒任何一片，整排會跟著走；倒下的可以往回拉起來',
  kind: 'video',
  gpu: { film: [600, 676], phone: [560, 448], load: 5 },
};
