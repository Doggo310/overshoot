import '../scenes';
import type { Entry } from '../entry';
import { walk } from '../../../src/pieces/walk';

export const entry: Entry = {
  id: 'walk',
  create: walk,
  name: '展牆',
  latin: 'Walk',
  line: '沿著展牆走，一件一件停；轉過牆角站定，散在兩面牆和柱子上的筆畫才拼成一個字。',
  options: {
    display: '400 "OS Tall", "OS Sans TC", sans-serif', font: '400 "OS Grotesk", "OS Sans TC", sans-serif',
    items: 'Road | 1 hour | From eye level the horizon is 4.5 kilometres away, an hour on foot. When you get there it is 4.5 kilometres away.\nMoon | 9 years | 384,400 kilometres at five an hour, day and night, without sitting down once.',
    title: 'ON FOOT',
    picture1: 'scene:photo-road', picture2: 'scene:photo-moon', picture3: 'scene:photo-dunes', picture4: 'scene:photo-colonnade',
  },
  presets: [{ name: 'ON FOOT', options: {} }],
  ground: '#e6e6e3',
  notes: [],
  hand: '拖曳就是轉頭四處看，放手視線回到原處',
  kind: 'video',
  gpu: { film: [580, 540], phone: [560, 448], load: 4 },
};
