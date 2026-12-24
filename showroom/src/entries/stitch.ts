import type { Entry } from '../entry';
import { stitch } from '../../../src/pieces/stitch';

export const entry: Entry = {
  id: 'stitch',
  create: stitch,
  name: '繡字',
  latin: 'Stitch',
  line: '一條線把字繡進帆布，再抓住線頭，一針一針整個抽掉，只留下針孔。',
  options: { font: '700 "OS Barlow Cond", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'UNDONE', options: {} },
    { name: 'HOLD ON', options: { text: 'HOLD\nON', cloth: '#141414', yarn: '#f4f4f2', angle: 0, crop: 0.92, weave: 1.7, gloss: 1.4, rake: 17, thread: 13 } },
    { name: 'mend', options: { text: 'mend', font: '800 "OS Wide", "OS Sans TC", sans-serif', cloth: '#f0240a', yarn: '#f4f4f2', live: '#0a0a0a', angle: -1.2, crop: 0.92, weave: 1, depth: 0.55 } },
  ],
  ground: '#dddbd6',
  notes: [
    '針腳由字形算出：先找筆畫中線，再橫著筆畫走緞面繡；筆畫相接處，一條壓著另一條收邊。任何字體都能用。粗的無襯線體最好看，中文建議字重 700 以上。',
    '紅色只給正在動的線：剛落下的幾針、被抽走的那一段、留在布上的線頭。',
    '取景 0.92 看得到整個字；超過 1 會從字的開頭切起，線頭永遠留在畫面裡。',
    '直幅會把長的英文字拆成上下兩三行。自己換行時，畫面高度有餘，短的那行會放大。',
    '字很多時自動換粗一點的線，總針數上限 14000。換文字、字體或線粗要重新打版，約需 0.1–0.5 秒；顏色、光和布紋立即生效。',
    '移動滑鼠可以帶著燈走；按住拖曳會撥動布紋和緞面的光澤。',
  ],
  kind: 'video',
  gpu: { film: [960, 720], load: 7 },
};
