import type { Entry } from '../entry';
import { slitscan } from '../../../src/pieces/slitscan';

export const entry: Entry = {
  id: 'slitscan',
  create: slitscan,
  name: '時差',
  latin: 'Slitscan',
  line: '畫面每一列看到的是不同時刻的同一塊字，轉動時成了彩帶。',
  options: { front: 'LATER', back: 'NOW', font: '900 "OS Didone", serif', ground: '#0a0a0a', reverse: '#f0240a', ink: '#f4f4f2', edge: '#f0240a' },
  presets: [
    { name: 'LATER / NOW', options: {} },
    { name: '快轉／慢放', options: { front: '快轉', back: '慢放', font: '400 "OS Lubrifont", sans-serif', ground: '#f5b81c', reverse: '#dfe3e6', ink: '#1b1613', edge: '#d8371d', map: 'ring', lag: 0.9, depth: 0.26, lens: 0.3 } },
    { name: 'HURRY UP', options: { front: 'HURRY UP', back: 'NO RUSH', font: '700 "OS Barlow Cond", sans-serif', ground: '#f3a7bd', reverse: '#0d4a38', ink: '#fbf1df', edge: '#e4572e', map: 'core', lag: 0.75, depth: 0.42, lens: 0.65, speed: 1.1 } },
  ],
  ground: '#0a0a0a',
  notes: [
    '兩面各放二到四個字、字重 700 以上最好看；停下時一定回到端正的字。放不滿時會自己分行，也可以自己換行。',
    '要更長的彩帶就加大「時間差」，要更密就把「轉身」的關鍵影格改快。',
    '循環時請打開「含退場」：結尾鑽進筆畫，正好接上開頭。',
    '兩個底色都設為透明，就能疊在影片或照片上。',
  ],
  kind: 'video',
};
