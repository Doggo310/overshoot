import type { Entry } from '../entry';
import { stitch } from '../../../src/pieces/stitch';

export const entry: Entry = {
  id: 'stitch',
  create: stitch,
  name: '繡字',
  latin: 'Stitch',
  line: '一條線把字繡完，再抓住線頭把整個字拆掉。',
  options: { text: 'Slow', font: '800 "OS Grotesk", sans-serif', cloth: '#0d0d0d', yarn: '#f4f4f2', accents: ['#f0240a'], accentOn: 'outline', outline: 0 },
  presets: [
    { name: 'Slow', options: {} },
    { name: '疾風', options: { text: '疾風', font: '900 "OS Sans TC", sans-serif', cloth: '#16224a', yarn: '#e9e4d6', accents: ['#d9a441'], accentOn: 'outline', thread: 8, longest: 30, gloss: 1.6, rake: 20, outline: 0.07 } },
    { name: 'Slow down', options: { text: 'Slow\ndown', font: '800 "OS Archivo", sans-serif', cloth: '#b9a583', yarn: '#24406e', accents: ['#2f7f86', '#c4502f'], accentOn: 'dip', thread: 12, hand: 0.8, outline: 0.09, rake: 30, speed: 1.15 } },
  ],
  ground: '#0d0d0d',
  notes: [
    '針腳由字形算出：先找筆畫中線，再橫著筆畫走緞面繡，任何字體都能用。',
    '圓體和黑體最好看，粗明體適合筆畫少的字；字很多時自動換粗一點的線，總針數上限 14000。',
    '「由上往下染」依高度換色，同一行的字都在同樣的位置變色。',
    '移動滑鼠可以帶著燈走，按住拖曳會刷動毛氈的絨毛。',
    '換文字或字體要重新打版，約需 0.1–0.4 秒；換顏色和燈光則立即生效。',
  ],
  kind: 'video',
};
