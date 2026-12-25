import type { Entry } from '../entry';
import { tally } from '../../../src/pieces/tally';

export const entry: Entry = {
  id: 'tally',
  create: tally,
  name: '點數',
  latin: 'Tally',
  line: '同一批點把一張表說完：長條、圓、段落，主角離群，最後排成總數。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'ONE WEEK', options: {} },
    {
      name: 'ETAOIN',
      options: {
        data: 'E 127\nT 91\nA 82\nO 75\nI 70\nN 67\nS 63\nOther 425', row: 1, title: 'Letters in English, per 1,000', word: 'ETAOIN',
        font: '400 "OS Tall", "OS Sans TC", sans-serif', dots: 1000, size: 0.92, weight: 0.1, rest: 0.35,
      },
    },
    {
      name: 'DAYS OFF',
      options: {
        data: 'Weekdays 261\nWeekends 104', row: 2, title: '2027', font: '800 "OS Wide", "OS Sans TC", sans-serif', dots: 350, size: 0.86, weight: 0.85, rest: 0.55,
        ground: '#f0240a', ink: '#0a0a0a', hot: '#f4f4f2',
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '資料一行一項，名稱加數字就好；逗號、冒號、Tab、金額、百分比和單位都讀得懂，最多九行。',
    '一點代表多少會自動取整數，右上角會寫出來；畫面上的數字就是已經到位的點數，全程不增不減。',
    '最後的大字可以是總和，也可以換成一個短字；從左讀到右還是同一份比例。',
    '第一格和最後一格相同，開啟循環與退場、循環間隔設 0 就接得起來。',
    'ONE WEEK 是一份編出來的時間表，加起來剛好 168 小時；ETAOIN 是英文字母的常見頻率表。',
  ],
  hand: '從一條抓一把點，倒進另一條，數字跟著改；其他畫面可以用手撥開，點會自己回去',
  kind: 'video',
  gpu: { film: [880, 600], phone: [560, 448], load: 1 },
};
