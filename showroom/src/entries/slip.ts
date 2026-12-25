import type { Entry } from '../entry';
import { slip } from '../../../src/pieces/slip';

export const entry: Entry = {
  id: 'slip',
  create: slip,
  name: '收據',
  latin: 'Slip',
  line: '訂單一行一行印出來，合計最後到；看完，從一邊撕掉。',
  options: { font: '600 "OS Grotesk", "OS Sans TC", sans-serif', mono: '500 "OS Mono", "OS Sans TC", monospace' },
  presets: [
    { name: 'ONE CHAIR', options: {} },
    {
      name: 'ORDER 2041',
      options: {
        title: 'Order 2041', lines: 'Desk lamp, black | 1 | 129.00\nBulb, 2700 K | 2 | 18.00\nDelivery, Tuesday |  | 6.00', total: 'Total', currency: 'EUR',
        ground: '#e9e9e7', paper: '#ffffff', accent: '#0a0a0a', font: '500 "OS Grotesk", "OS Sans TC", sans-serif', columns: 32, curl: 0.35, pull: 0.8,
      },
    },
    {
      name: 'LAST TRAIN',
      options: {
        title: 'Last train\nDaily except Sunday', lines: 'Paris Nord | 23:12\nLille | 00:14\nBruxelles | 00:51', total: 'Track | 9', currency: '',
        ground: '#c4c6c7', paper: '#f0240a', ink: '#0a0a0a', accent: '#0a0a0a', font: '400 "OS Tall", "OS Sans TC", sans-serif', columns: 24, curl: -0.45, pull: 1.4,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '用在結帳後的訂單摘要或一則通知；看完撕掉，就等於關閉。',
    '操作模式寬 300 px 以上，320×420 放五行明細最舒服；高度只有 240 時，標題和合計會自動併成一行。',
    '值是「撕掉了沒」：變成 true 時就把元件移走。留著的話，先換好內容，再 set({ value: false }) 印下一張。',
    '想在出現時才印：用 value: true 建立，接著 set({ value: false })。手機上要橫著拉，直著滑是捲動頁面。',
  ],
  hand: '抓住紙往旁邊拉，拉到底就撕下來；輕輕拉會彈回去',
  kind: 'video',
  gpu: { film: [560, 930], load: 4 },
  use: {
    sizes: [[320, 420], [360, 240]],
    set: [
      ['撕掉', { value: true }],
      ['印下一張', { value: false }],
      ['換一筆訂單', { title: 'Two chairs\nNo. 0413', lines: 'Oak | 6 kg | 36.00\nSteel | 8 m | 19.00\nHands | 11 h | 242.00', value: false }],
    ],
  },
};
