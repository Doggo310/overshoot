import type { Entry } from '../entry';
import { tilt } from '../../../src/pieces/tilt';

export const entry: Entry = {
  id: 'tilt',
  create: tilt,
  name: '鋼珠',
  latin: 'Tilt',
  line: '一整盤鋼珠滾過銑出來的字，一排一排填滿，最後一格等紅色那顆。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'FULL', options: {} },
    {
      name: 'DEAD WEIGHT',
      options: {
        text: 'DEAD\nWEIGHT', font: '400 "OS Tall", "OS Sans TC", sans-serif', ground: '#f0240a', last: '#0a0a0a',
        size: 1.3, weight: 1.6, bounce: 0, strike: 2.5, depth: 1.3, light: -65,
      },
    },
    {
      name: 'DROP IN',
      options: {
        text: 'DROP\nIN', font: '900 "OS Wide", "OS Sans TC", sans-serif', ground: '#0a0a0a', steel: '#f4f4f2',
        size: 1.3, spare: 0.4, depth: 0.95, bounce: 0.2, strike: 5, polish: 0.75, light: 45,
      },
    },
    {
      name: 'Spill',
      options: {
        text: 'Spill', font: '900 "OS Didone", "OS Serif TC", serif', ground: '#d9dadc', steel: '#141415', last: '#f4f4f2',
        size: 0.8, spare: 0.9, weight: 0.75, bounce: 0.75, strike: 12, polish: 1, light: 10,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '二到五個粗體字最清楚。筆畫越細，鋼珠會自動變小；細到放不下一顆的地方，刻槽會撐開到剛好一顆寬。',
    '鋼珠是逐格算出來的滾動和碰撞，換「隨機種子」就是另一次傾倒。還空著的格子會有鋼珠被帶過去補滿；紅色那顆大一號，走固定路線，掉進筆畫中間鑽好的洞。',
    '底板設成透明時只留下影子和鋼珠，可以疊在別的畫面上。',
    '一塊板最多放一千九百顆，字越多鋼珠越小；第一次跳到後段要先補算，會頓一下，之後就有存檔。',
  ],
  hand: '拖曳就是傾斜這塊板，鋼珠會往低處滾；用力一甩會彈出來',
  kind: 'video',
  gpu: { film: [1056, 420], phone: [560, 448], load: 6 },
};
