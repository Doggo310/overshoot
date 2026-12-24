import '../scenes';
import type { Entry } from '../entry';
import { tear } from '../../../src/pieces/tear';

export const entry: Entry = {
  id: 'tear',
  create: tear,
  name: '撕開',
  latin: 'Tear',
  line: '海報從邊緣一頓一頓撕成兩半，捲起來被抽走；回程時一張新的拍回桌上。',
  options: { from: 'scene:tear-a', to: 'scene:tear-b' },
  presets: [
    { name: 'RIP', options: {} },
    {
      name: 'HEAVY STOCK',
      options: {
        from: 'scene:burn-a', to: 'scene:burn-b', direction: -62, weight: 1, curl: 0.3, rough: 0.25, lip: 6.5, core: '#f4f4f2', back: '#161616', gloss: 0.2, light: 40, shadow: 1,
      },
    },
    {
      name: 'NEWSPRINT',
      options: {
        from: 'scene:leaf-a', to: 'scene:leaf-b', direction: 96, weight: 0, curl: 1, rough: 1, lip: 2.2, core: '#f0240a', back: '#d9d9d6', gloss: 0, light: -80, shutter: 260, seed: 7,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。',
    '用在點擊換頁時把「開始前停留」設為 0，第一格就會裂開。',
    '拖一下就能自己撕：從手後方最近的邊裂進來，跟著手走。撕不遠就放手，紙會躺回去；甩出去，剩下的自己裂完。撕掉後下面那張也能再撕。',
    '兩張圖都很白或很黑時，靠紙芯顏色、紙背和陰影分開；紙芯寬度設 0 就只剩裂縫。',
  ],
  hand: '按住畫面往任何方向撕',
  kind: 'video',
  gpu: { film: [620, 690], phone: [560, 560], load: 6 },
};
