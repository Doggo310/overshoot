import type { Entry } from '../entry';
import { lever } from '../../../src/pieces/lever';

export const entry: Entry = {
  id: 'lever',
  create: lever,
  name: '撥桿',
  latin: 'Lever',
  line: '過了中點就自己倒向另一邊的開關；開和關，由它上方那盞燈照出來。',
  options: { font: '800 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'ON / OFF', options: {} },
    {
      name: 'LIVE / MUTE',
      options: {
        on: 'LIVE', off: 'MUTE', label: 'Mic 1', font: '700 "OS Wide", "OS Sans TC", sans-serif', plate: '#0a0a0a', steel: '#e4e5e6',
        size: 1.25, throw: 18, force: 1.7,
      },
    },
    {
      name: 'GO / STOP',
      options: {
        on: 'GO', off: 'STOP', label: 'Pump', font: '400 "OS Tall", "OS Sans TC", sans-serif', plate: '#f0240a', steel: '#3a3b3d', mark: '#f4f4f2',
        size: 0.8, throw: 34, force: 0.5,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '給「馬上生效」的設定用：燈、麥克風、通知。要按「儲存」才算數的，用核取方塊。',
    '最小 120×72 px。寬高比超過 2.6 時，左邊會多印一塊「名稱」。',
    '值是 true 或 false。拖過中點、輕點、空白鍵，或 set({ value }) 都走同一根彈簧；沒推過中點就放手，會彈回去。',
  ],
  hand: '輕點就翻過去；或抓著桿子慢慢推，推過中間會自己倒下',
  kind: 'video',
  gpu: { film: [600, 676], phone: [560, 560], load: 4 },
};
