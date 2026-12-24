import type { Entry } from '../entry';
import { temper } from '../../../src/pieces/temper';

export const entry: Entry = {
  id: 'temper',
  create: temper,
  name: '熾鐵',
  latin: 'Temper',
  line: '整塊鍛鐵只有字是燒紅的；一道水線劈過，黑色鐵皮崩落，露出亮鋼。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'HOT', options: {} },
    {
      // Never gets past dull red, breaks into small scale, struck from the side, lit from above.
      name: 'COLD WORK',
      options: {
        text: 'COLD\nWORK', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', heat: 860, conduct: 0.85, flake: 0.085, relief: 0.045,
        quench: -8, light: 100, glow: 1.5, temper: 0.2,
      },
    },
    {
      // Hottest, heavy blows, large plates of scale, struck from below, lit from the other side.
      name: 'HOLD FAST',
      options: {
        text: 'HOLD\nFAST', font: '900 "OS Wide", "OS Sans TC", sans-serif', heat: 1300, conduct: 0.15, flake: 0.16, relief: 0.1, forge: 0.9,
        quench: 74, light: 35, glow: 1.3, temper: 1,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '三到五個粗體大寫字最好：筆畫越厚，中心和邊緣的溫差越明顯。細字燒得均勻，但涼得快。',
    '溫度是真的在鋼上擴散，顏色照黑體輻射換算；改最高溫度，整段的顏色和周圍受光都會跟著變。',
    '關閉退場時停在亮鋼。之後用手加熱，燒過的地方會留下草黃到藍的回火色。',
    '背景就是同一塊鐵，不能去背；要換底色請改鐵皮顏色。',
  ],
  hand: '手指就是噴槍：慢慢畫燒得透，快速劃過只微微發紅',
  kind: 'video',
  gpu: { film: [880, 600], phone: [560, 448], load: 5 },
};
