import type { Entry } from '../entry';
import { strata } from '../../../src/pieces/strata';

export const entry: Entry = {
  id: 'strata',
  create: strata,
  name: '層紙',
  latin: 'Strata',
  line: '一疊厚紙從正上方往下挖，每張的洞小一圈，挖到底是紅的。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'DIG', options: {} },
    {
      name: '&',
      options: {
        text: '&', font: '700 "OS Didone", "OS Serif TC", serif', paper: '#0a0a0a', core: '#f4f4f2', ground: '#f0240a',
        sheets: 20, reach: 0.62, bowl: 1.6, drop: 0.7, sun: 58, size: 1.12, soft: 0.05, stiff: 1,
      },
    },
    {
      name: 'ONE DOWN',
      options: {
        text: 'ONE\nDOWN', font: '800 "OS Wide", "OS Sans TC", sans-serif', paper: '#f0240a', core: '#f0240a', ground: '#0a0a0a',
        sheets: 7, reach: 0.4, bowl: 1, drop: 0.7, sun: 34, soft: 0.45, stiff: 0.1,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '一到四個粗體字最深；字越細，紅的面積越小。中文、emoji 都能挖，筆畫密的地方幾圈會自己併成一片。',
    '每一圈都是字形外框真正的等距線，影子逐點從上面每張紙的洞算出來，落差越大，邊緣越散。',
    '切口顏色和紙不同時，坑壁會變成線稿，& 就是黑紙白芯。',
    '張數多、坑口窄時，小尺寸會糊成灰階；手機上 10 到 14 張剛好。',
    '直式版面裡，拉丁字會躺下來佔滿高度；中文照字分行，不會躺。',
    '結尾坑口一圈圈收攏、字塊升回來，正好是下一輪的第一格，循環間隔設 0 看不出接點。',
  ],
  hand: '移動：燈和視線跟著走；按下：紙陷下去，坑口撐開',
  kind: 'video',
  gpu: { film: [700, 656], phone: [560, 448], load: 3 },
};
