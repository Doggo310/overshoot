import type { Entry } from '../entry';
import { grain } from '../../../src/pieces/grain';

export const entry: Entry = {
  id: 'grain',
  create: grain,
  name: '刷紋',
  latin: 'Grain',
  line: '整塊鋁板沒有印刷也沒有刻字，字只是刷的方向不同；燈轉到對的位置才看得見。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'NO INK', options: {} },
    {
      name: 'BARE',
      options: {
        text: 'BARE', font: '900 "OS Wide", "OS Sans TC", sans-serif', ground: '#f4f4f2', hand: 'lamp',
        depth: 0.16, scale: 0.7, spread: 0.85, wave: 1.1, box: 1.25, feed: 0.3, exposure: 0.9,
      },
    },
    {
      name: 'SAME METAL',
      options: {
        text: 'SAME\nMETAL', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', metal: '#a9a6a2', speed: 0.85,
        depth: 1, scale: 2.2, spread: 0.3, wave: 0.15, box: 0.95, feed: 0.12, exposure: 1.3,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '粗體、筆畫寬的字最清楚；細字裡放不下幾條刮痕，看起來會像灰色。',
    '停格是黑底亮字；先後出現的三種狀態是同一塊板、同一盞燈，只有燈的位置不同。',
    '拖曳會在板上刷出新的紋路，刷過的地方同樣跟著燈翻面。也可以把手改成「移動燈」，放手後燈會自己晃回來。',
    '開頭和退場的最後一格都是同一處車削紋，循環時接得起來。',
    '反光是直接算出來的，沒有取樣雜訊；縮得很小也不會閃爍。',
  ],
  hand: '在板上拖曳，刷出自己的紋路',
  kind: 'video',
  gpu: { film: [880, 400], phone: [560, 448], load: 3 },
};
