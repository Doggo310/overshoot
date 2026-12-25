import type { Entry } from '../entry';
import { domino } from '../../../src/pieces/domino';

export const entry: Entry = {
  id: 'domino',
  create: domino,
  name: '骨牌',
  latin: 'Domino',
  line: '推倒第一片，兩三千片沿著筆畫倒過去；字是最後倒下的那幾片寫出來的。',
  options: { font: '700 "OS Barlow Cond", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'STILL', options: {} },
    {
      name: 'NEXT',
      options: {
        text: 'NEXT', font: '700 "OS Grotesk", "OS Sans TC", sans-serif', floor: '#f4f4f2', face: '#f0240a',
        size: 1.15, weight: 1.4, thick: 0.19, polish: 0.35, shade: 0.85,
      },
    },
    {
      name: 'AFTER YOU',
      options: {
        text: 'AFTER\nYOU', font: '800 "OS Archivo", "OS Sans TC", sans-serif', floor: '#0a0a0a',
        weight: 0.75, thick: 0.09, gap: 0.4, polish: 1, shade: 0.8,
      },
    },
  ],
  ground: '#f0240a',
  notes: [
    '場地的骨牌一圈圈繞著字排，字的骨牌順著筆畫排；換字、換字體都會重排。',
    '片數跟著畫面和字數走，大約一千五到四千片。',
    '筆畫粗細平均的字體最清楚；髮絲般的細線會自動加粗。直式畫面用窄一點的字體，字會比較大。',
    '「字的背面」和「場地的背面」對比越大，越容易讀。',
    '改「份量」會連整段時間一起拉長或縮短，自己排過關鍵格的話要再對一次。',
  ],
  hand: '還站著的，推了就倒；已經倒下的，劃過去會立起來，放手後再一片推一片倒回去',
  kind: 'video',
  gpu: { film: [600, 676], phone: [560, 448], load: 5 },
};
