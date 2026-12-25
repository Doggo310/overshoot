import type { Entry } from '../entry';
import { swarm } from '../../../src/pieces/swarm';

export const entry: Entry = {
  id: 'swarm',
  create: swarm,
  name: '鳥群',
  latin: 'Swarm',
  line: '九千隻椋鳥，一隻獵隼穿過去；合起來的時候是一個字。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'AS ONE', options: {} },
    {
      name: 'FOLLOW',
      options: {
        text: 'FOLLOW', font: '400 "OS Tall", "OS Sans TC", sans-serif', sky: '#0a0a0a', ink: '#f4f4f2', land: 'none',
        count: 10000, size: 0.9, loose: 1.8, fear: 0.7, wave: 1.5, haze: 0.85, near: 0,
      },
    },
    {
      name: 'STAY CLOSE',
      options: {
        text: 'STAY\nCLOSE', font: '800 "OS Wide", "OS Sans TC", sans-serif', sky: '#c9c9c6', land: 'trees',
        count: 3200, size: 1.25, loose: 0.15, fear: 1.6, wave: 0.4, haze: 0.2,
      },
    },
  ],
  ground: '#e6e5e2',
  notes: [
    '粗體、字數少最清楚。每個字分到一千隻以上，邊緣才會俐落；字太小時數量會自動減少。',
    '字停著的時候鳥還在飛：沿著筆畫走，一邊換位置，所以每一格都不一樣。',
    '「暗波」是真的傳過去的：一隻側身露出整片翅膀，旁邊看到才跟著側身。設 0 就只剩隊形。',
    '天空可以設成透明，鳥、地平線和獵隼會留著，疊在照片上用。',
    '鳥群是逐格模擬的，第一次直接跳到片尾要補算不到半秒，之後就有存檔。',
  ],
  hand: '手指就是獵隼：按住移動，鳥群會讓開；停住不動，牠們又飛回字裡',
  kind: 'video',
  gpu: { film: [880, 600], phone: [560, 448], load: 4 },
};
