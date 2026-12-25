import type { Entry } from '../entry';
import { ink } from '../../../src/pieces/ink';

export const entry: Entry = {
  id: 'ink',
  create: ink,
  name: '墨',
  latin: 'Ink',
  line: '一滴墨在清水裡開花，聚成一個字，再從字底一指一指落下去。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'SINK', options: {} },
    {
      name: 'dilute',
      options: {
        text: 'dilute', font: '800 "OS Wide", "OS Sans TC", sans-serif', ink: '#f0240a', tint: '#0a0a0a',
        heavy: 0.5, roll: 1.5, fine: 0.8, drop: 0.8, dense: 0.55, veil: 1.5, current: -0.7,
      },
    },
    {
      name: 'SLOW',
      options: {
        text: 'SLOW', font: '900 "OS Didone", "OS Sans TC", serif', ink: '#f4f4f2', tint: '#f0240a', ground: '#0a0a0a',
        heavy: 1.6, roll: 0.35, fine: 0, dense: 0.85, veil: 0.8, current: 0, surface: false, speed: 0.75,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '水是逐格解出來的：不可壓縮，墨比水重。墨沒有存成圖，存的是每一處的水從哪裡來，所以放再大，邊都是利的。',
    '字是反過來算的：先讓字在水裡散開，再倒著放，接上墨滴開花的那一段，所以停住時一定完整。',
    '換文字、換尺寸要重算整段水流，大約半秒；換顏色和濃度不用。',
    '粗體、一到兩行最好；筆畫越細，散開得越快。',
  ],
  hand: '按下去放一滴墨，拖著走會攪動水；放手後字會自己流回來',
  kind: 'video',
  gpu: { film: [900, 500], phone: [560, 404], load: 6 },
};
