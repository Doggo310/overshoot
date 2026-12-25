import type { Entry } from '../entry';
import { barrier } from '../../../src/pieces/barrier';

export const entry: Entry = {
  id: 'barrier',
  create: barrier,
  name: '光柵',
  latin: 'Barrier',
  line: '紙上的圖從頭到尾沒動；黑柵片滑過去字才翻面，第二張片補上被遮住的另一半，字就完整。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'MOVE / STOP', options: {} },
    {
      name: 'OPEN / SHUT',
      options: {
        text: 'OPEN\nSHUT', font: '900 "OS Wide", "OS Sans TC", sans-serif', tone: 'back',
        way: 'down', lines: 13, stand: 0.9, slack: 0, crawl: 0.9,
      },
    },
    {
      name: 'NOW YOU SEE IT',
      options: {
        text: 'NOW YOU SEE IT\nNOW YOU DON’T', font: '800 "OS Grotesk", "OS Sans TC", sans-serif', paper: '#f0240a', grip: '#f4f4f2',
        tone: 'back', way: 'left', lines: 80, stand: 0.8, slack: 2.4, crawl: 1,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '每行文字是一張畫面，最多四行；最後一行是停下來的那個字。只寫一行時，它和自己的反相輪流出現。',
    '兩張畫面切條交錯印在同一張紙上，柵條一次放行一張。片歪一格，翻面就從上到下捲過整個字；擺正，字就站住。',
    '柵條再怎麼開也只透得過一半的光，所以有第二張片：它帶著被柵條遮住的那些條，疊準了就補成實心字。關掉「第二張片」會停在條紋。',
    '兩張畫面之間的細線印的是最後那個字的反相，片停住時永遠看不到；它讓光溜溜的紙不會先洩漏答案。',
    '行數越多，每張分到的光越少，兩行最有力。兩行字共用的部分在紙上會先看得出來。',
  ],
  hand: '抓住柵片拖，快慢正反都由你；放手它會自己回家，第二張片再疊上來',
  kind: 'video',
  gpu: { film: [900, 500], phone: [560, 404], load: 2 },
};
