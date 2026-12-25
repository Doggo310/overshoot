import type { Entry } from '../entry';
import { nest } from '../../../src/pieces/nest';

export const entry: Entry = {
  id: 'nest',
  create: nest,
  name: '套疊',
  latin: 'Nest',
  line: '每張海報的某個字裡，都藏著完整的下一張；最後一張裡是第一張。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'WIDE SHUT OPEN', options: {} },
    {
      name: 'and so on.',
      options: { text: 'and so on.', font: '900 "OS Didone", "OS Serif TC", serif', way: 'dot', turn: -60, small: 0.62, fill: 0, stay: 1.6, dive: 0.78, over: 0.2, shutter: 240 },
    },
    {
      name: 'IN AND IN',
      options: { text: 'IN, AND, IN', font: '900 "OS Wide", "OS Sans TC", sans-serif', way: 'stroke', small: 0.5, stay: 1.2, dive: 0.42, over: 0.8 },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '入口由字形決定：量出字谷、圓點或筆畫裡最大的一塊空位，下一張就放在那裡，換字、換字體、直橫版都會重算。',
    '三到五個粗體短詞最好；只給一個詞時套在自己裡面，寫了句點可以選「句點、圓點」。',
    '開啟循環與退場、循環間隔設 0，就是沒有盡頭的放大。',
    '「撐滿」撐開的是字谷，筆畫粗細不變，所以橫幅、直幅都貼齊邊距；襯線體或想保留原字形就設 0。',
    '每張海報有自己的座標，拖到多深都不會抖，邊緣一直銳利。',
  ],
  hand: '往下拖鑽進去，往上拖退出來；手機橫著起手',
  kind: 'video',
  gpu: { film: [920, 410], phone: [560, 404], load: 2 },
};
