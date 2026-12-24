import '../scenes';
import type { Entry } from '../entry';
import { halftone } from '../../../src/pieces/halftone';

export const entry: Entry = {
  id: 'halftone',
  create: halftone,
  name: '網點',
  latin: 'Halftone',
  line: '鏡頭衝進印刷品，穿過一顆墨點，再退出來已是另一張。',
  options: { from: 'scene:halftone-a', to: 'scene:halftone-b' },
  presets: [
    { name: '墨點', options: {} },
    {
      name: '粗網',
      options: { from: 'scene:whip-a', to: 'scene:tear-b', dots: 34, inks: 'black', angle: 15, x: 0.5, y: 0.5, twist: -120, gloss: 1, focus: 1 },
    },
    {
      name: '線網',
      options: { from: 'scene:burn-b', to: 'scene:miura-a', shape: 'line', dots: 58, angle: 90, inks: 'core', twist: 90, gloss: 0.3, focus: 0.35, x: 0.4, y: 0.55 },
    },
  ],
  ground: '#1b1b1b',
  notes: [
    '兩張圖停住時都是原圖，不加紙紋、不調色；只有移動的那段才是印刷品。',
    '落點選在主體上最有力，鏡頭會衝向那裡；手指按哪裡，就從哪裡進去。',
    '四色會照圖的顏色分版，黑白圖自動只用黑版。單色會把整張圖換成落點的顏色。',
    '網點越粗，途中越看得懂是印刷；50 以下接近海報，100 以上接近雜誌。',
    '回程不移動鏡頭，兩片網點互轉、對準後換回第一張；只要單程就關掉退場。',
  ],
  hand: '按住想進去的地方，拖曳控制深淺',
  kind: 'video',
  gpu: { film: [560, 930], phone: [560, 616], load: 4 },
};
