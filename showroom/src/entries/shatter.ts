import '../scenes';
import type { Entry } from '../entry';
import { shatter } from '../../../src/pieces/shatter';

export const entry: Entry = {
  id: 'shatter',
  create: shatter,
  name: '碎裂',
  latin: 'Shatter',
  line: '畫面是一塊釉板：先裂一道，停一下，整片垮下來；回程時碎塊繞著落點吸回去，縫一道道合上。',
  options: { from: 'scene:shatter-a', to: 'scene:shatter-b' },
  presets: [
    { name: 'NO GIVE', options: {} },
    {
      name: 'PLATE GLASS',
      options: {
        from: 'scene:whip-a', to: 'scene:tear-b', material: 'glass', core: '#cfe6df', force: 1.7, chunks: 200, thickness: 0.024, slow: 1, dust: 0.15,
        hitX: 0.68, hitY: 0.36, light: 30,
      },
    },
    {
      name: 'DEAD WEIGHT',
      options: {
        from: 'scene:miura-a', to: 'scene:burn-b', core: '#0a0a0a', force: 0.25, chunks: 34, thickness: 0.08, slow: 0, gravity: 0.7, dust: 0.9,
        hitX: 0.3, hitY: 0.94, seed: 4,
      },
    },
  ],
  ground: '#202020',
  notes: [
    '開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。',
    '用在點擊換頁時把「開始前停留」設為 0，落點設成點擊的位置。',
    '按哪裡就從哪裡裂。按著不放會撐住，放開才垮，按得越久炸得越開；放開時手在移動，碎塊就往那個方向飛。',
    '碎塊落下時按住會慢下來，可以撥開；掉光之後再按一下，它們會繞著手指吸回來。',
    '兩張圖都很白或很黑時，靠斷面顏色和影子分開。手機上碎塊數量留在 120 以下。',
  ],
  hand: '按住畫面撐著，放開就碎；落下時還能撥',
  kind: 'video',
  gpu: { film: [880, 476], phone: [560, 504], load: 7 },
};
