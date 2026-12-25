import '../scenes';
import type { Entry } from '../entry';
import { split } from '../../../src/pieces/split';

export const entry: Entry = {
  id: 'split',
  create: split,
  name: '分割',
  latin: 'Split',
  line: '一張圖切成幾格，各自從不同距離看；格子互相推擠，又拼成另一張。',
  options: {
    font: '900 "OS Archivo", "OS Sans TC", sans-serif',
    picture1: 'scene:photo-road', picture2: 'scene:photo-slab', picture3: 'scene:photo-dunes',
    picture4: 'scene:photo-still', picture5: 'scene:photo-spiral', picture6: 'scene:photo-moon',
    focus: '50 60 20\n46 58 40\n28 48 40\n45 52 32\n50.5 42 51\n44 48 97',
  },
  presets: [{ name: 'SUN', options: {} }],
  ground: '#0a0a0a',
  notes: [],
  hand: '',
  kind: 'video',
};
