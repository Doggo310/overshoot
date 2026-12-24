import '../scenes';
import type { Entry } from '../entry';
import { leaf } from '../../../src/pieces/leaf';

export const entry: Entry = {
  id: 'leaf',
  create: leaf,
  name: '活頁',
  latin: 'Leaf',
  line: '前一張圖是書攤開的那頁；拇指一鬆，書頁連翻，翻到最後一頁就是後一張圖。',
  options: { from: 'scene:leaf-a', to: 'scene:leaf-b' },
  presets: [
    { name: 'RIFFLE', options: {} },
    {
      name: 'BOARD',
      options: { from: 'scene:whip-a', to: 'scene:whip-b', leaves: 12, binding: 'right', stiffness: 1, sheer: 0.1, gloss: 0.15, style: 'zoom', desk: '#c9c9c6', light: -50, camera: 1.2 },
    },
    {
      name: 'PAD',
      options: { from: 'scene:halftone-a', to: 'scene:halftone-b', leaves: 28, binding: 'top', stiffness: 0.1, sheer: 0.9, gloss: 0, style: 'dots', light: -20, camera: 0.75 },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '中間那些頁全部從前後兩張圖裁切、反相、過網而來，不必另外準備素材。',
    '張數只改疏密，不改時間；要更長，在時間軸把「放頁」拉開。',
    '回程不倒帶：一張厚紙從左邊翻回來，燈在背後，翻到一半會先看到透過來的圖。',
    '裝訂邊在上時要上下拖，手機上直向滑動會先捲動頁面；要給手指玩請用左或右。',
    '鏡頭後退設 0 就一直正對頁面，適合蓋滿整個版面的切換。',
  ],
  hand: '抓住書口往書脊拖，一頁一頁放；快甩就整疊翻過去',
  kind: 'video',
  gpu: { film: [640, 640], phone: [560, 448], load: 6 },
};
