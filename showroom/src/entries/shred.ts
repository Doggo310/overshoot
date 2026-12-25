import type { Entry } from '../entry';
import { shred } from '../../../src/pieces/shred';

export const entry: Entry = {
  id: 'shred',
  create: shred,
  name: '碎紙',
  latin: 'Shred',
  line: '按住，紙被切成條；中途放手，紙條全部退回去變成原來那張；按到底才算數。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'DELETE', options: {} },
    {
      name: 'Erase all',
      options: {
        text: 'Erase all', done: 'Erased', font: '600 "OS Grotesk", "OS Sans TC", sans-serif', paper: '#ffffff', ink: '#0a0a0a', ground: '#dcdddd',
        hold: 1.2, strips: 26, curl: 0.2, shake: 0.2,
      },
    },
    {
      name: 'QUIT',
      options: {
        text: 'QUIT', done: 'OVER', font: '800 "OS Wide", "OS Sans TC", sans-serif', ink: '#0a0a0a', mark: '#f4f4f2', ground: '#0a0a0a',
        hold: 2.6, wait: 0.6, strips: 64, curl: 0.95, shake: 0.9,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '用在刪除、退出、付款這類做了就回不來的事。看得到切到哪裡，也看得到放手還來得及。',
    '放進產品時打開「操作模式」，寬 300 到 420 px、高 84 px 以上。紙下面那一段是留給紙條的，不要裁掉。',
    '值是「切完了沒」：按著不算，最後一刀才變成 true。設回 false，會落下一張新的紙；設成 true，它自己切完。',
    '空白鍵和 Enter 要一直按著，跟手指一樣；手指移到外面放開也算放手。',
  ],
  hand: '按住整張紙往下切；中途放手，紙條全部退回去',
  kind: 'video',
  gpu: { film: [920, 410], phone: [560, 404], load: 3 },
};
