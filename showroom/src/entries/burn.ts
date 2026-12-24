import '../scenes';
import type { Entry } from '../entry';
import { burn } from '../../../src/pieces/burn';

const face = '900 "OS Grotesk", "OS Sans TC", sans-serif';

export const entry: Entry = {
  id: 'burn',
  create: burn,
  name: '燒片',
  latin: 'Burn',
  line: '放映機卡片，燈泡把畫面燒穿；膠卷一拖，下一張在片門裡對正。',
  options: { from: 'scene:burn-a', to: 'scene:burn-b', font: face },
  presets: [
    { name: 'CUT', options: {} },
    {
      name: 'FLASH POINT',
      options: {
        word: 'HOT', heat: 1.9, bubble: 0.12, x: 0.72, y: 0.78, slip: -1.1, scratches: 0.9,
        emulsion: '#e0701a', lamp: '#fff8ec', wait: 0.6, seed: 7,
      },
    },
    {
      name: 'SLOW BURN',
      options: {
        from: 'scene:burn-b', to: 'scene:burn-a',
        word: 'END', heat: 0.55, bubble: 1, x: 0.3, y: 0.3, slip: 0.2, scratches: 0.15,
        emulsion: '#c9741c', lamp: '#ffe2b4', leader: '#f4f4f2', seed: 3,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '畫面必須停得住：前一張燒的時候是靜止的，影片會繼續播。',
    '用在點擊換頁時把開始前停留設為 0，按下就卡片。到下一張對正約 2.5 秒，火勢調高會更快。',
    '停著的時候沒有任何調色或顆粒，看到的就是原圖。',
    '片頭文字只有換回前一張時讀得到，用兩到五個字母最清楚；清空就是素面色格。',
  ],
  hand: '按住畫面就是把燈對在那裡，拖著走會燒出一條路；放手後火自己燒完',
  kind: 'video',
  gpu: { film: [760, 570], phone: [560, 448], load: 4 },
};
