import type { Entry } from '../entry';
import { rope } from '../../../src/pieces/rope';

export const entry: Entry = {
  id: 'rope',
  create: rope,
  name: '繩',
  latin: 'Rope',
  line: '一條繩鬆鬆繞在地上的釘子間，兩頭一拉，繃緊就是字。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'hold', options: {} },
    {
      name: 'NO SLACK',
      options: {
        text: 'NO\nSLACK', rope: '#e9e8e3', mark: '#f0240a', ground: '#191918', peg: '#8d8f90',
        thick: 0.75, slack: 1.55, pull: 0.85, braid: 1.5, grit: 0.15, light: 48,
      },
    },
    {
      name: 'loop',
      options: {
        text: 'loop', rope: '#0d0d0d', mark: '#f0240a', ground: '#e4e3df', peg: '#f0240a',
        thick: 1.2, slack: 1.3, pull: 1.6, braid: 1.35, grit: 1, light: -30,
      },
    },
  ],
  ground: '#8b8b88',
  notes: [
    '字是拉出來的：繩子繞過每根釘子最短的走法，剛好就是這個字。',
    '英文小寫是連筆草寫，大寫和數字是印刷體，都是專門畫的一筆字，三到六個字母最好認；中文沿筆畫中線走，六畫以內的字比較清楚。',
    '繩子逐格模擬，直接跳到後段要補算一下，之後就有存檔。',
    '地面可以設成透明，只留繩子、釘子和影子，疊在別的畫面上。',
  ],
  hand: '抓住繩子拉：輕拉會彈回去，用力拉會脫鉤，放手再甩回來',
  kind: 'video',
  gpu: { film: [760, 648], phone: [560, 448], load: 5 },
};
