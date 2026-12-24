import type { Entry } from '../entry';
import { bokeh } from '../../../src/pieces/bokeh';

export const entry: Entry = {
  id: 'bokeh',
  create: bokeh,
  name: '散景',
  latin: 'Bokeh',
  line: '兩塊燈泡招牌一前一後，什麼都沒動，只有焦點走過去。',
  options: { near: 'NEAR', far: 'FAR', font: '900 "OS Grotesk", sans-serif', seed: 3 },
  presets: [
    { name: 'NEAR / FAR', options: {} },
    {
      name: 'IN / OUT',
      options: { near: 'IN', far: 'OUT', bulb: '#ff2a12', mark: 'transparent', ground: '#040101', aperture: 2.2, gap: 2.4, air: 4, floor: 0.4, seed: 2, speed: 0.9 },
    },
    {
      name: 'HERE / THERE',
      options: { near: 'HERE', far: 'THERE', font: '800 "OS Wide", sans-serif', bulb: '#e6eeff', mark: 'transparent', ground: '#050505', aperture: 2.4, blades: '7', gap: 1.1, air: 6, floor: 0.8, drift: 1, seed: 12, speed: 1.1 },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '一到五個字母、一到兩個中文字最有份量，太長會自動換行。直式畫面裡，前面的字在下，後面的字在上。',
    '每顆燈泡從頭到尾都在，失焦時光量不變，只是攤開；紅燈在兩個字的正中間，焦點走到一半時最清楚。',
    '不含退場時停在後面的字；含退場時縮小光圈，兩個字一起清楚，再回到前面的字。',
    '畫面是一整個暗房間，沒有透明底；要疊在影片上，用「濾色」混合。',
    '光斑大小由光圈與前後距離決定；燈距越小燈泡越多，太密時會自動放寬。',
  ],
  hand: '左右拖曳：自己轉對焦環',
  kind: 'video',
  gpu: { film: [1040, 760], load: 3 },
};
