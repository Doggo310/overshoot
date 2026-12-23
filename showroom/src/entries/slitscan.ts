import type { Entry } from '../entry';
import { slitscan } from '../../../src/pieces/slitscan';

export const entry: Entry = {
  id: 'slitscan',
  create: slitscan,
  name: '時差',
  latin: 'Slitscan',
  line: '畫面每一列看到的是不同時刻的同一塊字，轉動時成了彩帶。',
  options: { font: '900 "OS Sans TC", sans-serif' },
  presets: [
    { name: '過去／現在', options: {} },
    { name: '漩渦', options: { front: '快', back: '慢', font: '400 "OS Lubrifont", sans-serif', ground: '#ece4d4', ink: '#16130f', edge: '#e2341d', map: 'ring', lag: 0.9, depth: 0.26, lens: 0.3 } },
    { name: '切片', options: { front: 'SLIT', back: 'SCAN', font: '900 "OS Archivo", sans-serif', ground: '#0b4b38', ink: '#ffb7cd', edge: '#f4efe3', map: 'slant', steps: 22, lag: 0.55, depth: 0.5, lens: 0.7, speed: 1.15 } },
  ],
  ground: '#1733d6',
  notes: [
    '兩面各放二到四個字、字重 700 以上最好看；停下時一定回到端正的字。',
    '要更長的彩帶就加大「時間差」，要更密就把「轉身」的關鍵影格改快。',
    '循環時請打開「含退場」：結尾鑽進筆畫，正好接上開頭。',
    '底色可設為透明，疊在影片或照片上。',
  ],
  kind: 'video',
};
