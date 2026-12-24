import '../scenes';
import type { Entry } from '../entry';
import { yank } from '../../../src/pieces/yank';

export const entry: Entry = {
  id: 'yank',
  create: yank,
  name: '抽布',
  latin: 'Yank',
  line: '前一張印在緞面上，捏起、收緊、一把抽走；底下那張一動也不動。',
  options: { from: 'scene:yank-a', to: 'scene:yank-b' },
  presets: [
    { name: 'STAY PUT', options: {} },
    {
      name: 'THIN SILK',
      options: {
        from: 'scene:halftone-a', to: 'scene:halftone-b', angle: 118, pinch: -0.45, offset: -0.35, force: 0.6, weight: 0, stiff: 0.05, sheen: 1.3, lining: '#f4f4f2', shutter: 260,
      },
    },
    {
      name: 'CANVAS',
      options: {
        from: 'scene:whip-a', to: 'scene:whip-b', angle: 180, pinch: 0.92, offset: 0.35, force: 1.4, weight: 1, stiff: 0.85, sheen: 0.1, lining: '#0a0a0a', shadow: 1,
      },
    },
  ],
  ground: '#b4b4b2',
  notes: [
    '開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。',
    '用在點擊換頁時把「開始前停留」設為 0，第一格就會捏起來。',
    '自己抽：抓住布的任何一處甩出去，布帶著手的速度離場；放慢再鬆手，布會躺平，稍後照原定時間表抽走。',
    '布是逐格模擬的，會摺、會疊、會翻面。跳到還沒算過的時間點要先補算，約需 0.1–0.5 秒，之後就有存檔。',
    '捏遠端會翻出裡布，裡布顏色這時最明顯；捏近端則整塊滑出去。',
  ],
  hand: '抓住布的任何一處，拖開或甩出去',
  kind: 'video',
  gpu: { film: [800, 564], phone: [560, 448], load: 6 },
};
