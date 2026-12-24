import type { Entry } from '../entry';
import { carry } from '../../../src/pieces/carry';

const FONT = '750 "OS Grotesk", "OS Sans TC", sans-serif';

export const entry: Entry = {
  id: 'carry',
  create: carry,
  name: '進位',
  latin: 'Carry',
  line: '只驅動紅色那一輪，其餘字輪由小齒輪從 9 帶到 0，一輪接一輪進位。',
  options: { font: FONT },
  presets: [
    { name: '10,000', options: {} },
    { name: '跨年', options: { from: 1990, to: 2000, digits: 4, group: false, drum: '#f4f4f2', ground: '#f4f4f2', angle: -28 } },
    { name: '倒數', options: { from: 10, to: 0, digits: 2, angle: 22, crop: 1.15, detent: 1 } },
  ],
  ground: '#0a0a0a',
  notes: [
    '目標值選 1000、10000 這類整數，最後一步會帶動整排字輪，效果最重。',
    '每一輪比前一輪晚多少起動，由「計數」軌的間隔決定；設成 0 就整排同時翻過去。',
    '停下後要換數字：set({ to: 12500 }) 再 replay()，會從眼前的數字接著數；想從頭數就加上 resume: false（循環或含退場時也一律從頭）。',
    '位數會變多時，先把 digits 留夠，構圖才不會中途改變。整數最多 12 位，連小數共 13 輪，超過會停在上限並在主控台警告。',
    '直式畫面會把軸立起來，數字由上往下讀；紅色那一輪橫式上下拖、直式左右拖就能手搖，其他地方照常捲動頁面。',
    '數字顏色依字輪明暗自動取黑或白。背景越亮，攝影棚跟著越亮；設為 transparent 時字輪以外都是透明的。',
  ],
  kind: 'video',
  gpu: { film: [880, 620], load: 8 },
};
