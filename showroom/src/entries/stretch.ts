import type { Entry } from '../entry';
import { stretch } from '../../../src/pieces/stretch';

export const entry: Entry = {
  id: 'stretch',
  create: stretch,
  name: '伸縮',
  latin: 'Stretch',
  line: '格線跟著拍子推擠，字被拉長壓扁，筆畫粗細不變。',
  options: { font: '700 "OS Sans TC", sans-serif' },
  presets: [
    { name: '開門見山', options: {} },
    {
      name: '日日是好日',
      options: { text: '日日是\n好日', font: '800 "OS Round TC", sans-serif', weight: 1.1, contrast: 0.6, gap: 0.7, bpm: 92, bounce: 0.75, seed: 2, paper: '#f3d9dc', ink: '#17324d', hot: '#f2b632' },
    },
    {
      name: 'MADE TO MOVE',
      options: { text: 'MADE\nTO\nMOVE', font: '800 "OS Archivo", sans-serif', weight: 1.1, contrast: 0.9, gap: 0.4, bpm: 138, swing: 0.6, bounce: 0.25, paper: '#101412', ink: '#e9efe2', hot: '#1f7a4d' },
    },
  ],
  ground: '#bfe6d3',
  notes: [
    '橫豎為主的字拉得最開，例如門、日、山、E、T；斜筆多或筆畫很密的字，可用的長寬範圍會自動縮小。',
    '筆畫粗細均勻的黑體、圓體效果最好；讀不出筆畫的字體只會整個字小幅縮放，不會破掉。',
    '換行決定列數，每列一到四個字最有張力，直式畫面不必另外排版。',
    '純 Canvas 2D，任何尺寸都是銳利的向量邊緣。可以拖曳接縫或整格，放開會彈回。',
  ],
  kind: 'video',
};
