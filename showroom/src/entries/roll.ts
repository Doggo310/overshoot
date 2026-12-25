import type { Entry } from '../entry';
import { roll } from '../../../src/pieces/roll';

export const entry: Entry = {
  id: 'roll',
  create: roll,
  name: '滾印',
  latin: 'Roll',
  line: '鋼滾筒刻著整頁的反字，滾一圈印完一頁；紅墨乾了就變黑。',
  options: { font: '800 "OS Grotesk", "OS Sans TC", sans-serif', small: '500 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'ONE TURN', options: {} },
  ],
  ground: '#f4f4f2',
  notes: [],
  hand: '抓住滾筒來回推，會在同一個地方再印一次',
  kind: 'video',
  gpu: { film: [842, 371], phone: [560, 404], load: 5 },
};
