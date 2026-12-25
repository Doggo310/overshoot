import type { Entry } from '../entry';
import { folio } from '../../../src/pieces/folio';

export const entry: Entry = {
  id: 'folio',
  create: folio,
  name: '索引',
  latin: 'Folio',
  line: '一抽屜的厚卡片，選哪一張，前面那疊就一起倒下，把它的正面讓出來。',
  options: { font: '700 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'PAPER SIZE', options: {} },
    {
      name: 'STATUS',
      options: {
        items: 'Draft | Only you can see it\nReview | Waiting for two people\nApproved | Ready to go out\nLive | Public since Monday', label: 'Status', value: 2,
        font: '600 "OS Grotesk", "OS Sans TC", sans-serif', ground: '#e4e4e2', card: '#ffffff', ink: '#1c1d1e', view: 27, stiff: 0.85,
      },
    },
    {
      name: 'MONTH',
      options: {
        items: 'JAN | 31\nFEB | 28\nMAR | 31\nAPR | 30\nMAY | 31\nJUN | 30\nJUL | 31\nAUG | 31\nSEP | 30\nOCT | 31\nNOV | 30\nDEC | 31', label: 'Month', value: 9,
        font: '400 "OS Tall", "OS Sans TC", sans-serif', ground: '#f0240a', card: '#0a0a0a', ink: '#f4f4f2', accent: '#f4f4f2', view: 38, tab: 1.25, stiff: 0.12,
      },
    },
  ],
  ground: '#191a1b',
  notes: [
    '適合 3 到 12 個各自需要一點說明的選項；只有兩個時用開關，超過 12 個改用清單。',
    '值是第幾張，從 0 算起。放進產品時打開「操作模式」，寬 320 px 以上、高 120 px 以上；高 200 px 時說明最好讀。',
    '標籤正反兩面都印字，背面上下顛倒：卡片倒下以後，名稱仍然是正的。',
    '整組名稱用同一個字級，最長的那個決定大小；名稱短，字就大。',
    '方向鍵一次一張；用程式跳很多張時，前面的卡片會互相推著一起倒。',
  ],
  hand: '點標籤選一張，按住沿著標籤滑過去會一張張翻',
  kind: 'video',
  gpu: { film: [700, 656], phone: [560, 448], load: 4 },
};
