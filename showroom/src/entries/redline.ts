import type { Entry } from '../entry';
import { redline } from '../../../src/pieces/redline';

export const entry: Entry = {
  id: 'redline',
  create: redline,
  name: '改稿',
  latin: 'Redline',
  line: '給原稿與定稿兩句話，紅筆當場改給你看，敲兩下，鉛字重排。',
  options: { font: '800 "OS Serif TC", serif', hand: '"OS Hand TC", cursive' },
  presets: [
    { name: 'Not the final draft', options: {} },
    {
      name: 'Very unique',
      options: {
        before: 'Very\nunique.', after: 'Unique.', slug: 'Style guide    p. 48    1st proof',
        font: '800 "OS Grotesk", "OS Sans TC", sans-serif', neat: 0.15, pressure: 0.9, view: 0.82, lamp: -40,
      },
    },
    {
      name: 'Simple is hard',
      options: {
        before: 'hard is\nsimple', after: 'simple is\nhard', slug: 'Poster    Reversed out    1st proof',
        font: '800 "OS Wide", "OS Sans TC", sans-serif', paper: '#1d1d1d', ink: '#f4f4f2', desk: '#8f8c88', neat: 0.75, view: 0.45, lamp: -160,
      },
    },
    {
      name: '這不是最終稿',
      options: { before: '這是最終最終稿', after: '這不是最終稿', slug: '頭版    標題    二校', font: '900 "OS Serif TC", serif', view: 0.2, lamp: -60 },
    },
  ],
  ground: '#dedad3',
  notes: [
    '校對符號由兩句的差異決定：插入、刪除、對調、大小寫。改動二到五處、全句 30 字以內最好看。',
    '英文逐詞比對，中文逐字比對；拼錯一兩個字母的詞只改那幾個字母。',
    '定稿以真的文字疊在畫面上，可以選取複製，報讀器只唸定稿一次。',
    '英文字母與數字是內建的編輯手寫；中文從手寫字體取骨架，任何楷體、硬筆體都可以換上。',
    '鉛筆自己找不擋住句子的握法，換字、換版面都一樣。',
    '打開「含退場」和循環：校樣抽走，下面是還沒改的那一張，正好接回開頭。',
  ],
  kind: 'video',
  gpu: { film: [760, 560], load: 6 },
};
