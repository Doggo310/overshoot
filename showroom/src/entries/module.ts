import type { Entry } from '../entry';
import { module } from '../../../src/pieces/module';

export const entry: Entry = {
  id: 'module',
  create: module,
  name: '模組',
  latin: 'Module',
  line: '一張方格、幾種形狀，只靠轉、推、翻；拍子一到，全部歸位成字。',
  options: { font: '700 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'SORT', options: {} },
    {
      name: 'NO. 47',
      options: { text: 'NO. 47', set: 'cut', mix: 0.35, paper: '#f4f4f2', ink: '#0a0a0a', order: 'centre', bpm: 104, bounce: 0.15, cool: 0.36, cols: 44 },
    },
    {
      name: 'LOOP',
      options: { text: 'LOOP', set: 'round', mix: 0.7, paper: '#f0240a', ink: '#0a0a0a', hot: '#f4f4f2', order: 'across', bpm: 152, bounce: 0.85, cool: 0.1 },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '內建 A–Z、0–9 與常用標點，每個字母 3 到 5 格寬，5 到 9 格高；拉高時只加長直的部分。一到六個字最有份量。',
    '中文、表情符號和其他文字會把整張方格切細，再用同一套元素逐格拼出來，兩到四個字最清楚。',
    '沒有任何一格被偷換：每一橫列是一條長帶，前段是圖案，中段是實色，後段是那一列的字；退場改成直行，讀的是同一個字。',
    '純 Canvas 2D，格線對齊實際像素，放多大都銳利。開啟循環與退場，結尾就是開頭那一格。',
  ],
  hand: '抓住一列或一行推出去，會繞一圈再卡回格線；點一下，那一格轉 90°，轉動往外傳',
  kind: 'video',
};
