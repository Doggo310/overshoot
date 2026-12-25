import type { Entry } from '../entry';
import { shred } from '../../../src/pieces/shred';

export const entry: Entry = {
  id: 'shred',
  create: shred,
  name: '碎紙',
  latin: 'Shred',
  line: '按住，紙被切成條；中途放手，紙條全部退回去，拼回原來那張；按到底才算數。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'DELETE', options: {} },
    {
      name: 'Erase all',
      options: {
        text: 'Erase all', item: '312 messages', cue: 'Press and hold', done: 'Erased', font: '600 "OS Grotesk", "OS Sans TC", sans-serif', paper: '#ffffff', ink: '#0a0a0a', ground: '#dcdddd',
        hold: 1.2, strips: 26, curl: 0.2,
      },
    },
    {
      name: 'QUIT',
      options: {
        text: 'QUIT', item: '3 UNSAVED FILES', cue: 'HOLD', done: 'OVER', font: '800 "OS Wide", "OS Sans TC", sans-serif', ink: '#0a0a0a', mark: '#f4f4f2', ground: '#0a0a0a',
        hold: 2.6, wait: 0.6, strips: 64, curl: 0.95,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '用在刪除、退出、付款這類做了就回不來的事。切到哪裡看得到，還來得及放手也看得到。',
    '放進產品時打開「操作模式」，寬 300 px、高 84 px 以上。紙條就掛在紙原來的位置，不用另外留空間。',
    '「要刪的東西」印在同一張紙上，換成檔名、筆數或帳號，讓人按之前知道會少掉什麼。',
    '值是「切完了沒」：按著不算，最後一刀才變成 true。設回 false 會落下一張新的紙；設成 true，它自己切完。',
    '空白鍵和 Enter 也要一直按著；手指移到外面放開也算放手。',
  ],
  use: {
    sizes: [[360, 110], [300, 84], [420, 200]],
    set: [['換一張新的紙', { value: false }], ['直接切完', { value: true }], ['換成別的檔案', { value: false, text: 'DELETE', item: 'REPORT.PDF' }]],
  },
  hand: '按住整張紙往下切；中途放手，紙條全部退回去拼好',
  kind: 'video',
  gpu: { film: [920, 410], phone: [560, 448], load: 3 },
};
