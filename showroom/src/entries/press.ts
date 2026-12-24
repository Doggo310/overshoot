import type { Entry } from '../entry';
import { press } from '../../../src/pieces/press';

export const entry: Entry = {
  id: 'press',
  create: press,
  name: '重壓',
  latin: 'Press',
  line: '壓板慢慢壓到底，泡棉字擠成一塊；一鬆開，全部彈回原形。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'HOLD', options: {} },
    {
      name: 'UNDER PRESSURE',
      options: {
        text: 'UNDER\nPRESSURE', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', ground: '#141414',
        softness: 0.7, bounce: 0.4, plump: 0.9, thickness: 0.5, light: 40, grain: 0.8,
      },
    },
    {
      name: 'GIVE',
      options: {
        text: 'GIVE', font: '900 "OS Wide", "OS Sans TC", sans-serif', letter: '#f0240a', slab: '#f4f4f2', ground: '#0a0a0a',
        pressure: 0.72, softness: 0.3, bounce: 0.9, plump: 0.4, grain: 0.15, light: -30,
      },
    },
  ],
  ground: '#b8b8b8',
  notes: [
    '兩到六個粗體大寫字最有份量；換行或直幅會疊成幾排，每排都撐滿模槽，上排直接站在下排上。',
    '拖壓板可以自己壓，壓到一半放手也會彈；直接拉字也行，拉歪了會自己站回原位。每次操作都會錄進時間軸。',
    '壓力調到 1 時字幾乎認不得，要保持可讀請留在 0.8 以下。孔隙設 0 是矽膠，設 1 是粗孔泡棉。',
    '開場和退場都是整面壓板的顏色，循環時會接起來，也可以當轉場用。',
    '背景設為透明時，輸出只有字、影子和壓板。',
  ],
  hand: '拖壓板往下壓，或直接拉一個字',
  kind: 'video',
  gpu: { film: [700, 800], load: 5 },
};
