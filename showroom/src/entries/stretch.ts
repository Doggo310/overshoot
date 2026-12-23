import type { Entry } from '../entry';
import { stretch } from '../../../src/pieces/stretch';

export const entry: Entry = {
  id: 'stretch',
  create: stretch,
  name: '伸縮',
  latin: 'Stretch',
  line: '格線跟著拍子推擠，字被拉長壓扁，筆畫粗細不變。',
  options: { font: '400 "OS Lubrifont", sans-serif' },
  presets: [
    { name: '寸土必爭', options: {} },
    {
      name: '山不在高',
      options: { text: '山不在高\n有仙則名', font: '700 "OS Round TC", sans-serif', weight: 1, contrast: 0.55, gap: 0.6, bpm: 96, swing: 0, bounce: 0.75, seed: 2, paper: '#f3d9dc', ink: '#17324d', hot: '#f2b632' },
    },
    {
      name: 'MADE TO MOVE',
      options: { text: 'MADE\nTO\nMOVE', font: '800 "OS Archivo", sans-serif', weight: 1, contrast: 0.85, gap: 0.45, bpm: 148, swing: 0.6, bounce: 0.3, paper: '#101412', ink: '#e9efe2', hot: '#1f7a4d' },
    },
  ],
  ground: '#bfe6d3',
  notes: [
    '筆畫粗細均勻的字體效果最好，例如黑體、圓體；明體的襯線在極端長寬下會變形。',
    '橫豎為主的字最穩；十五畫以上又壓得很扁時，筆畫會自動變細。',
    '換行決定列數，每列一到五個字最有張力，直式畫面不必另外排版。',
    '純 Canvas 2D，任何尺寸都是銳利的向量邊緣。可以拖曳接縫或整格，放開會彈回。',
  ],
  kind: 'video',
};
