import type { Entry } from '../entry';
import { bokeh } from '../../../src/pieces/bokeh';

export const entry: Entry = {
  id: 'bokeh',
  create: bokeh,
  name: '散景',
  latin: 'Bokeh',
  line: '兩個字掛在一前一後，燈都沒動，只有焦點走過去。',
  options: { near: 'NEAR', far: 'FAR', font: '900 "OS Grotesk", sans-serif', seed: 2 },
  presets: [
    { name: 'NEAR / FAR', options: {} },
    {
      name: 'IN / OUT',
      options: { near: 'IN', far: 'OUT', bulb: '#ff2a12', mark: 'transparent', ground: '#040101', aperture: 1.3, pitch: 2.2, loose: 0, gap: 2.4, seed: 5, speed: 0.9 },
    },
    {
      name: 'HERE / THERE',
      options: { near: 'HERE', far: 'THERE', font: '700 "OS Wide", sans-serif', bulb: '#f3f6ff', mark: 'transparent', ground: '#050505', aperture: 2, blades: '7', pitch: 1.5, loose: 0.3, gap: 1.1, drift: 1, seed: 12, speed: 1.1 },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '兩個字長短不必相同。一到五個字母、一到兩個中文字最有份量，太長會自動換行。',
    '不含退場時停在後面的字；含退場時縮小光圈，兩個字一起清楚，再回到前面的字。',
    '畫面是一整個暗房間，沒有透明底；要疊在影片上，用「濾色」混合。',
    '光斑大小由光圈與前後距離決定；燈距越小燈越多，太密時會自動放寬。',
  ],
  hand: '左右拖曳：自己轉對焦環',
  kind: 'video',
};
