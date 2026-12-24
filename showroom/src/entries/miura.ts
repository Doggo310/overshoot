import '../scenes';
import type { Entry } from '../entry';
import { miura } from '../../../src/pieces/miura';

export const entry: Entry = {
  id: 'miura',
  create: miura,
  name: '三浦摺',
  latin: 'Miura',
  line: '推兩個角，整張畫面沿同一組摺線收成一塊，翻身落地，再一口氣拉開成下一張。',
  options: { from: 'scene:miura-a', to: 'scene:miura-b' },
  presets: [
    { name: 'MAP / TERRITORY', options: {} },
    {
      name: 'HEAVY BOARD',
      options: {
        from: 'scene:tear-a', to: 'scene:tear-b', cols: 6, rows: 3, slant: 14, travel: 0.2, ripple: 0.12, sheen: 0.1, tilt: 58, ground: '#8f8f8d', light: -150,
        speed: 0.85,
      },
    },
    {
      name: 'FOIL',
      options: {
        from: 'scene:whip-a', to: 'scene:whip-b', cols: 20, rows: 11, slant: 34, travel: 1, ripple: 1, sheen: 1, tilt: 30, ground: '#0a0a0a', light: -70,
      },
    },
  ],
  ground: '#c4c4c2',
  notes: [
    '停下時摺線完全消失，前後兩張都是原圖。圖片、影片、截圖都能用；深色圖片請配淺桌面，紙塊才看得清楚。',
    '長邊永遠是收得最緊的方向，直幅會自動改成上下收。',
    '格數少、餘波小像厚紙板；格數多、先後差大像薄箔。桌面只在摺起來時露出。',
    '開始前停留設 0 可以直接接在點擊上。',
  ],
  hand: '抓住任何一處往中間推，收過三分之一或用甩的就會摺完，不然會彈回',
  kind: 'video',
  gpu: { film: [880, 400], phone: [560, 448], load: 5 },
};
