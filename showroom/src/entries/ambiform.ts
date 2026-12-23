import type { Entry } from '../entry';
import { ambiform } from '../../../src/pieces/ambiform';

export const entry: Entry = {
  id: 'ambiform',
  create: ambiform,
  name: '雙面',
  latin: 'Ambiform',
  line: '同一座立體字，正面讀是一個詞，轉過去是另一個。',
  options: { font: '900 "OS Sans TC", sans-serif' },
  presets: [
    { name: '光陰似箭', options: {} },
    { name: '開關', options: { front: '開', side: '關', paint: '#1f6f78', stone: '#ffe9c9', sunA: '#ffd08a', sunB: '#8fd3ff', sun: 11, soft: 0.6 } },
    { name: 'OVER / SHOT', options: { front: 'OVER', side: 'SHOT', font: '800 "OS Archivo", sans-serif', paint: '#d9a429', stone: '#f4f1ea', sunA: '#ffffff', sunB: '#c9b8ff', soft: 0.15, grain: 0.2, speed: 1.2 } },
  ],
  ground: '#d23548',
  notes: [
    '兩個詞都直排，一到四個字最好看；字數不同時短的會重複補滿。',
    '筆畫粗的字體影子才清楚，建議字重 700 以上。',
    '每個像素都做光線步進，手機上建議高度不超過 600 px。',
    '左右拖曳可以轉動，放開會對齊到最近的一面。',
  ],
  kind: 'video',
};
