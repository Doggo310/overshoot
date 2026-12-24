import type { Entry } from '../entry';
import { polar } from '../../../src/pieces/polar';

export const entry: Entry = {
  id: 'polar',
  create: polar,
  name: '偏光',
  latin: 'Polar',
  line: '兩張透光的濾片一轉就全黑，只有夾在中間的字還亮著。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'CROSS OUT', options: {} },
    {
      name: 'NEW MOON',
      options: {
        text: 'NEW\nMOON', font: '400 "OS Tall", "OS Sans TC", sans-serif',
        size: 0.98, apart: 0.1, weight: 0.95, thick: 0.85, pane: 1.7, exposure: 0.66,
      },
    },
    {
      name: 'EITHER WAY',
      options: {
        text: 'EITHER\nWAY', font: '800 "OS Wide", "OS Sans TC", sans-serif',
        lamp: '#f0240a', tape: '#ffffff', waves: 0.3, size: 1.7, apart: 0, weight: 0.05, thick: 0.2, pane: 0.7, exposure: 0.9,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '一到三個短的粗體字最有份量；換行會疊成幾排，每排撐到一樣寬，整個詞都留在兩張濾片重疊的地方。',
    '明暗都是算出來的：光穿過每一張片，偏振方向怎麼變、剩下多少，一層一層往上乘。字片差半個波長，剛好把方向轉 90°。',
    '退場那張第三片是真的現象：在全黑的兩片中間再塞一片，反而有光。',
    '相位差調到 0.25 時，字不管怎麼轉都一樣亮，只有背景會變；EITHER WAY 用的是 0.3。',
    '循環時，推進來的那張就是下一輪轉動的那張，接點看不出來。',
  ],
  hand: '拖圓片的邊會轉，拖中間會滑；上下兩張都拿得起來',
  kind: 'video',
  gpu: { film: [600, 676], phone: [560, 560], load: 2 },
};
