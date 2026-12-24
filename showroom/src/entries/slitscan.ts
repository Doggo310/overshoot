import type { Entry } from '../entry';
import { slitscan } from '../../../src/pieces/slitscan';

export const entry: Entry = {
  id: 'slitscan',
  create: slitscan,
  name: '時差',
  latin: 'Slitscan',
  line: '畫面每一列看到的是不同時刻的同一塊字，轉動時成了彩帶。',
  options: { font: '900 "OS Didone", "OS Serif TC", serif' },
  presets: [
    { name: 'LATER / NOW', options: {} },
    { name: 'AM / PM', options: { front: 'AM', back: 'PM', font: '900 "OS Wide", "OS Sans TC", sans-serif', ground: '#f4f4f2', ink: '#0a0a0a', reverse: '#0a0a0a', inkBack: '#f4f4f2', map: 'ring', lag: 0.9, depth: 0.3, tall: 1.2, heft: 0, size: 1.1, lens: 0.7 } },
    { name: 'TOO SOON / TOO LATE', options: { front: 'TOO\nSOON', back: 'TOO\nLATE', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', ground: '#0a0a0a', ink: '#f4f4f2', reverse: '#0a0a0a', inkBack: '#f4f4f2', map: 'slant', steps: 22, lag: 1, depth: 0.5, tall: 1.5, heft: 0 } },
  ],
  ground: '#0a0a0a',
  notes: [
    '兩面各放一個短字最好看；停下時一定回到端正、可讀的字，紅色只在轉動時出現。',
    '「拉高」讓字長到填滿畫面；細襯線字體請保留一點「細線加粗」，縮小後才不會斷。',
    '直幅時，拉丁字會整個轉九十度往上走；中文與較長的句子改成分行。',
    '要更長的彩帶就加大「時間差」；「分段」會把彩帶切成錯開的塊。',
    '打開「含退場」和循環：結尾鑽進筆畫，正好接上開頭。兩個底色設為透明可疊在影片上。',
  ],
  kind: 'video',
  gpu: { film: [640, 560], load: 4 },
};
