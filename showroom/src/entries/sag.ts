import type { Entry } from '../entry';
import { sag } from '../../../src/pieces/sag';

export const entry: Entry = {
  id: 'sag',
  create: sag,
  name: '下墜',
  latin: 'Sag',
  line: '鑄鐵字一個個掉在橡皮筋上；最後落下一顆小白球，全部再沉一公分。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'HEAVY', options: {} },
    {
      name: 'WEIGHT',
      options: {
        text: 'WEIGHT', font: '800 "OS Wide", "OS Sans TC", sans-serif', last: 'letter', ground: '#f0240a', rubber: '#f4f4f2', iron: '#0a0a0a',
        gravity: 0.6, sag: 0.8, bounce: 0.75, depth: 0.7, light: 34,
      },
    },
    {
      name: 'LOAD',
      options: {
        text: 'LOAD', font: '400 "OS Tall", "OS Sans TC", sans-serif', order: 'middle', ground: '#0a0a0a', iron: '#a9aaac',
        gravity: 1.5, sag: 1.1, bounce: 0.9, depth: 1.5, light: -58,
      },
    },
    {
      name: 'TOO MUCH',
      options: {
        text: 'TOO\nMUCH', font: '900 "OS Archivo", "OS Sans TC", sans-serif', last: 'none', order: 'right', ground: '#c4c6c7', rubber: '#0a0a0a', iron: '#0a0a0a',
        gravity: 1.8, sag: 0.45, bounce: 0.1, depth: 0.5, light: 50,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '四到六個粗體字最好看。字會照面積分重量，直幅時短字會自動拆成兩行，每行一條橡皮筋。',
    '怎麼掉都會排回原本的字序；換隨機種子，落下的節奏和角度會不同。',
    '「最後落下的」選白色細體時，最後一個字會變細、變輕，最後才掉下來。',
    '牆面可以設成透明，影子會留著，疊在別的畫面上用。',
  ],
  hand: '把橡皮筋往下拉再放手，或抓起一個字丟出去',
  kind: 'video',
  gpu: { film: [920, 410], phone: [560, 404], load: 3 },
};
