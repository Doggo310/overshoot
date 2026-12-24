import type { Entry } from '../entry';
import { ambiform } from '../../../src/pieces/ambiform';

export const entry: Entry = {
  id: 'ambiform',
  create: ambiform,
  name: '雙面',
  latin: 'Ambiform',
  line: '四片薄板，影子先寫出一個詞；轉過去，長成另一個。',
  options: { font: '590 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'LESS / MORE', options: {} },
    { name: 'NO / GO', options: { front: 'NO', side: 'GO', metal: '#f0240a', cut: '#f0240a', ground: '#f0240a', zoom: 1.35, finish: 0.6 } },
    { name: 'GONE / HERE', options: { front: 'GONE', side: 'HERE', font: '800 "OS Wide", "OS Sans TC", sans-serif', metal: '#f1f1ef', cut: '#0a0a0a', key: 0.6, shade: 1.1, height: 2.4, zoom: 0.82 } },
  ],
  ground: '#f1f1ef',
  notes: [
    '最多十個字；橫幅排成一行，直幅自動折成兩行以上，也可以指定橫排或直排。',
    '背景和網頁同色時看不到邊界；設為透明時只輸出字和影子，可以疊在任何底色上。',
    '取景 1 會讓字切出畫面，要看到完整的詞請調到 0.8 以下。',
    '兩個詞長短不同時，缺字的位置是一片側立的薄板。粗體、窄體最有份量，中文建議字重 700 以上。',
    '每個像素都做光線步進，手機上建議高度不超過 600 px。',
    '拖曳會轉動手下那一塊，旁邊的跟著轉；放開後停在讀得懂的一面。',
  ],
  kind: 'video',
  gpu: { film: [1200, 520], load: 9 },
};
