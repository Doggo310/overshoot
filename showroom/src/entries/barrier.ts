import type { Entry } from '../entry';
import { barrier } from '../../../src/pieces/barrier';

export const entry: Entry = {
  id: 'barrier',
  create: barrier,
  name: '光柵',
  latin: 'Barrier',
  line: '紙上的圖從頭到尾沒動；黑柵片滑過去字才翻，片一停，字就停。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'MOVE / STOP', options: {} },
    {
      name: 'TURN / BACK',
      options: {
        text: 'TURN\nBACK', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', print: 'dark',
        act: 'turn', depth: 0.9, lines: 42, crawl: 0.9, moire: 5,
      },
    },
    {
      name: 'ON / NO',
      options: {
        text: 'ON\nNO', font: '900 "OS Wide", "OS Sans TC", sans-serif', paper: '#f0240a', grip: '#f4f4f2',
        act: 'pass', lines: 24, stand: 0.84, crawl: 0.7, moire: 14,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '每行文字是一個面，最多排到格數的一半；最後一行是停下來的那個字。各行字數相同時逐字翻，不同時整排一起翻。',
    '畫面沒有藏別的圖：八格畫面切條交錯印在同一張紙上，柵條只負責遮。片快就翻得快，倒著推就倒著翻，停就停。',
    '粗的字體最好讀。中文筆畫多，柵條會自動加密，一到三個字、舞台寬 800 以上比較清楚。',
    '退場的第二張片柵距差 8%，兩排柵條時而對齊時而錯開，那幾道黑浪就是差距放大出來的。',
  ],
  hand: '抓住柵片左右拖，快慢都由你；丟出去會自己滑到對齊',
  kind: 'video',
  gpu: { film: [900, 500], phone: [560, 404], load: 1 },
};
