import type { Entry } from '../entry';
import { vacuum } from '../../../src/pieces/vacuum';

export const entry: Entry = {
  id: 'vacuum',
  create: vacuum,
  name: '真空',
  latin: 'Vacuum',
  line: '一口氣把空氣抽光，紅色乳膠貼死底下的字；放氣就鼓回來。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'PULL', options: {} },
    {
      name: 'HOLD TIGHT',
      options: {
        text: 'HOLD\nTIGHT', font: '900 "OS Wide", "OS Sans TC", sans-serif', skin: '#0b0b0b',
        suction: 1.35, swell: 1.4, bounce: 0.85, depth: 0.9, round: 0.12, folds: 0.3, gloss: 1, light: 28,
      },
    },
    {
      name: 'rest',
      options: {
        text: 'rest', font: '800 "OS Grotesk", "OS Sans TC", sans-serif', skin: '#e9e8e4', finish: 'silicone',
        suction: 0.42, swell: 0.7, bounce: 0.1, depth: 1.2, round: 0.95, folds: 0, gloss: 0.45, light: -48,
      },
    },
    {
      name: 'SEALED',
      options: {
        text: 'SEALED', font: '400 "OS Tall", "OS Sans TC", sans-serif', skin: '#c9cbcd', finish: 'foil',
        suction: 1.6, swell: 0.35, bounce: 0, depth: 0.8, round: 0.2, folds: 0.3, gloss: 0.85, light: -10,
      },
    },
  ],
  ground: '#b01505',
  notes: [
    '粗體、筆畫之間有空隙的字最好看：抽氣輕時膜會跨過去，抽到底才陷進每個字縫。',
    '「拉扯皺褶」調高，膜會在字與字之間、字與框角之間拉出幾道長皺褶；位置由字形決定，空間不夠就不出現。',
    '按住膜會把空氣擠走；封死之後再按，手指底下會跑出一顆氣泡，拖著走，放手就被吸平。',
    '矽膠適合低吸力、大圓角；金屬箔不會回彈，請把「彈性」調低。',
    '膜是逐格模擬的。第一次跳到後段要補算，約需 0.1–0.4 秒，之後就有存檔。',
  ],
  hand: '用手指按膜，按住、拖著走',
  kind: 'video',
  gpu: { film: [900, 500], phone: [560, 404], load: 6 },
};
