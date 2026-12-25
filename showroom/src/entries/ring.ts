import type { Entry } from '../entry';
import { ring } from '../../../src/pieces/ring';

export const entry: Entry = {
  id: 'ring',
  create: ring,
  name: '同心',
  latin: 'Ring',
  line: '一個大字切成同心圓環，像轉保險箱一樣一環一環轉回原位，最後全部轉成一面靶。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'R', options: {} },
    {
      name: 'ON',
      options: {
        text: 'ON', font: '400 "OS Tall", "OS Sans TC", sans-serif', ink: '#f4f4f2', paper: '#0a0a0a',
        rings: 6, uneven: 1.1, cx: 0.1, cy: -0.9, mass: 1, kick: 0.3, shutter: 300, seed: 5,
      },
    },
    {
      name: 'A & Z',
      options: {
        text: 'A & Z', font: '900 "OS Wide", "OS Sans TC", sans-serif', paper: '#f0240a', accent: '#f4f4f2',
        rings: 10, uneven: 0.6, cx: -0.35, cy: 0, mass: 0.1, kick: 1, speed: 1.3, seed: 2,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '一個字或兩個字母最有份量，撐滿畫面；用空格分開的詞（最多四個）會一個接一個上場。',
    '打散的角度是算出來的：每一環都轉到筆畫還留在畫面裡、又跟隔壁接不起來的位置。不喜歡就換一個隨機種子。',
    '全部歸位時就是一個完整的字，環和環之間沒有接縫，放多大都一樣。',
    '退場時每一環按簡單的倍數一起轉，墨跡沿著環拉滿，字變成同心的靶；多個詞就在這一刻換字。',
    '圓心放在字的角落，弧線會變大；放在正中間就像靶心。',
    '轉得快的環糊成一整片灰，是照每一點經過多少筆畫算的，不是疊影。',
  ],
  hand: '抓住任何一環轉或甩出去，靠近原位會自己卡進去；放著不管，它會自己解開',
  kind: 'video',
  gpu: { film: [600, 676], phone: [560, 560], load: 2 },
};
