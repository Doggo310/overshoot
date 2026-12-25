import '../scenes';
import type { Entry } from '../entry';
import { contact } from '../../../src/pieces/contact';

export const entry: Entry = {
  id: 'contact',
  create: contact,
  name: '印樣',
  latin: 'Contact',
  line: '一捲底片印成一張樣張，放大鏡沿片條找到要的那格，紅筆圈起來，那格放大成一頁。',
  options: {
    font: '600 "OS Grotesk", "OS Sans TC", sans-serif',
    picture1: 'scene:photo-still', picture2: 'scene:photo-road', picture3: 'scene:photo-colonnade',
    picture4: 'scene:photo-china', picture5: 'scene:photo-moon', picture6: 'scene:photo-slab',
  },
  presets: [
    { name: 'SHEET', options: {} },
  ],
  ground: '#0a0a0a',
  notes: [],
  hand: '拖曳樣張，或點一格把它放大',
  kind: 'video',
  gpu: { film: [538, 893], phone: [560, 560], load: 4 },
};
