import '../scenes';
import type { Entry } from '../entry';
import { accord } from '../../../src/pieces/accord';

export const entry: Entry = {
  id: 'accord',
  create: accord,
  name: '折頁',
  latin: 'Accord',
  line: '一長條厚紙一折一折拉開，每章停一次；最後整條轉身，跨過所有折線拼成一個字。',
  options: {
    font: '800 "OS Grotesk", "OS Sans TC", sans-serif',
    picture1: 'scene:photo-road', picture2: 'scene:photo-dunes', picture3: 'scene:photo-moon', picture4: 'scene:photo-colonnade',
  },
  presets: [
    { name: 'HORIZON', options: {} },
  ],
  ground: '#f0240a',
  notes: [],
  hand: '抓住一端往外拉，整條攤平；放手彈回折好的樣子',
  kind: 'video',
  gpu: { film: [800, 540], phone: [560, 448], load: 5 },
};
