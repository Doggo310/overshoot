import type { Entry } from '../entry';
import { ambiform } from '../../../src/pieces/ambiform';

export const entry: Entry = {
  id: 'ambiform',
  create: ambiform,
  name: '雙面',
  latin: 'Ambiform',
  line: '同一排金屬塊，正面讀是一個詞，轉過去是另一個。',
  options: { font: '590 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'LESS / MORE', options: {} },
    { name: 'NO / GO', options: { front: 'NO', side: 'GO', metal: '#f0240a', cut: '#d9dadb', zoom: 1.55, finish: 0.45 } },
    { name: 'ON / OFF', options: { front: 'ON', side: 'OFF', metal: '#141414', ground: '#ececea', zoom: 1.15, finish: 0.3, floor: 0.45 } },
  ],
  ground: '#0a0a0a',
  notes: [
    '最多十個字；橫幅排成一行，直幅自動折成兩行以上，也可以指定橫排或直排。',
    '兩個詞長短不同時，缺字的位置是一片側立的薄板，轉過去才看到字。',
    '粗體、窄體最有份量；中文建議字重 700 以上。',
    '每個像素都做光線步進，手機上建議高度不超過 600 px。',
    '拖曳會轉動手下那一塊，旁邊的跟著轉；放開後停在讀得懂的一面。',
  ],
  kind: 'video',
};
