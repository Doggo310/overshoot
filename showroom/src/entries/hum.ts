import type { Entry } from '../entry';
import { hum } from '../../../src/pieces/hum';

export const entry: Entry = {
  id: 'hum',
  create: hum,
  name: '沙紋',
  latin: 'Hum',
  line: '拉弓讓鋼板振動，四萬五千粒沙跳到不動的地方；最後一個音，不動的地方是字。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'HOLD STILL', options: {} },
    {
      name: 'HUM',
      options: {
        text: 'HUM', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', shape: 'round', sand: '#0a0a0a', plate: '#f4f4f2', ground: '#f4f4f2',
        grains: 42000, power: 0.8, tidy: 0.9, light: 20,
      },
    },
    {
      name: 'TURN IT UP',
      options: {
        text: 'TURN\nIT UP', font: '900 "OS Wide", "OS Sans TC", sans-serif', sand: '#f0240a', bow: '#f4f4f2', high: 3,
        grains: 36000, coarse: 1.35, power: 1.8, tidy: 0.25, light: -40,
      },
    },
    { name: '純圖形', options: { text: '', shape: 'round', high: 4, grains: 60000, power: 1.4, tidy: 1 } },
  ],
  ground: '#0a0a0a',
  notes: [
    '圖形是方板與圓板的真實振型，字是一個不存在的振型：筆畫裡不動，越往外振得越大。',
    '筆畫粗的字沙才堆得厚；一到兩行、每行三到六個字母最飽滿，中文以一到四個字為宜。',
    '沙是逐粒模擬的，沙量越多越細，也越吃效能；手機上三萬粒就夠。',
    '板子和背景都設成淺色、沙設成黑色，就是白底黑字的版本。',
  ],
  hand: '按住板子，那一點就不再振動，整個圖形跟著手指改；放手會重拉最後一個音',
  kind: 'video',
  gpu: { film: [700, 656], phone: [560, 448], load: 7 },
};
