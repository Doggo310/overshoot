import type { Entry } from '../entry';
import { carry } from '../../../src/pieces/carry';

const FONT = '600 "OS Barlow Cond", "OS Sans TC", sans-serif';

export const entry: Entry = {
  id: 'carry',
  create: carry,
  name: '進位',
  latin: 'Carry',
  line: '只轉最低一輪，其餘由齒輪從 9 帶到 0，一格一格進位。',
  options: { font: FONT },
  presets: [
    { name: '里程', options: {} },
    {
      name: '倒數',
      options: {
        from: 100, to: 0, decimals: 0, digits: 3, prefix: '', suffix: '天', font: '700 "OS B612 Mono", "OS Sans TC", sans-serif',
        shell: '#2f3a36', drum: '#17191a', accent: '#d8a62c', ground: '#c9c3b4', detent: 1,
      },
    },
    {
      name: '募資金額',
      options: {
        from: 0, to: 2680000, decimals: 0, digits: 7, prefix: 'NT$', suffix: '元', font: '700 "OS Archivo", "OS Sans TC", sans-serif',
        shell: '#e9e2d3', drum: '#fbf7ee', accent: '#1d3f8f', ground: '#1f3a5f', shutter: 260, detent: 0.4, speed: 1.1,
      },
    },
  ],
  ground: '#d3a59a',
  notes: [
    '目標值以 0 結尾時，最後一步會帶動整排字輪，效果最重。',
    '停下後要換數字：set({ from: 目前值, to: 新值 }) 再 replay()。',
    '上下拖曳最右邊的字輪可以手搖；只有這塊攔住觸控，其他地方照常捲動頁面。',
    '背景設為 transparent 會保留影子，可以疊在任何底色上。',
  ],
  kind: 'video',
};
