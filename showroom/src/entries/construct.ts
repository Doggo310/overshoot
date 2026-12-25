import type { Entry } from '../entry';
import { construct } from '../../../src/pieces/construct';

export const entry: Entry = {
  id: 'construct',
  create: construct,
  name: '作圖',
  latin: 'Construct',
  line: '標誌不是畫的，是切的：大圓和直線一刀刀下去，剩下的就是它。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: '圓', options: {} },
    {
      name: '直線',
      options: {
        mark: 'M-60 -10L-14 -56H60V-18H6L-22 10V56H-60ZM20 0H60V56H-4V22Z',
        ground: '#f4f4f2', white: '#f0240a', turn: 60, open: 2.8, weight: 0.85, pace: 0.85, blade: 0.2,
      },
    },
    {
      name: '字',
      options: {
        text: '&', ground: '#0a0a0a', ink: '#f4f4f2', white: '#f0240a',
        cuts: 24, open: 2.6, turn: 25, weight: 0.2, pace: 1.15, blade: 0.12, seed: 3,
      },
    },
  ],
  ground: '#f0240a',
  notes: [
    '貼 SVG 路徑或整段 <svg> 就能換成自己的標誌；群組、位移旋轉、圓形和矩形都讀得懂，外框線（stroke）不算。',
    '切的位置是從外形算出來的：弧線找出它的圓，直邊找出它的線，再挑出最少最大的幾刀。圓和直線組成的標誌最乾脆，五到十刀就完成。',
    '形狀太細碎時，剩下的由最後一刀整片修齊；停住的畫面一律是原本的向量，邊緣不會走樣。',
    '有洞就從洞裡穿過去，沒有洞就穿過最寬的縫；穿過去後正好是第一格，循環間隔設 0 最緊湊。',
  ],
  hand: '抓住任何一塊圓或直線拖開，標誌跟著變；放手會盪回來',
  kind: 'video',
};
