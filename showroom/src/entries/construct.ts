import type { Entry } from '../entry';
import { construct } from '../../../src/pieces/construct';

export const entry: Entry = {
  id: 'construct',
  create: construct,
  name: '作圖',
  latin: 'Construct',
  line: '標誌不是畫的，是切的：圓和直線一刀刀切進去又抽走，剩下的就是它。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: '&', options: {} },
    {
      name: '4',
      options: {
        mark: 'M14 -60H46V14H60V39H46V60H16V39H-60V14ZM16 -20L-18 14H16Z',
        ground: '#f0240a', ink: '#f4f4f2', cutter: '#0a0a0a', turn: 60, open: 1.9, weight: 0.85, pace: 0.85, dwell: 0.1,
      },
    },
    {
      name: '字',
      options: {
        text: 'LEFT', ground: '#0a0a0a', ink: '#f4f4f2', cutter: '#f0240a',
        font: '400 "OS Tall", "OS Sans TC", sans-serif', cuts: 32, open: 1.5, turn: 32, weight: 0.2, pace: 1.1, dwell: 0.08, seed: 3,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '貼 SVG 路徑或整段 <svg> 就能換成自己的標誌；群組、位移旋轉、圓形和矩形都讀得懂，外框線（stroke）不算。',
    '切的位置是從外形算出來的：弧線找出它的圓，直邊找出它的線，再挑出最少最大的幾刀。圓和直線組成的標誌最乾脆，五到十刀就完成。',
    '形狀太細碎時，剩下的由最後一刀整片修齊；停住的畫面一律是原本的向量，邊緣不會走樣。',
    '有洞就從洞裡穿過去，沒有洞就穿過最寬的縫；穿過去後正好是第一格，循環間隔設 0 最緊湊。',
  ],
  hand: '抓住任何一塊圓或直線拖開，標誌跟著變；放手會盪回來',
  kind: 'video',
};
