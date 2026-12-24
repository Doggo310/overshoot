import type { Entry } from '../entry';
import { caustic } from '../../../src/pieces/caustic';

export const entry: Entry = {
  id: 'caustic',
  create: caustic,
  name: '焦散',
  latin: 'Caustic',
  line: '字磨在壓克力的起伏裡，只有掛到一個位置，折射的光才聚成字。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'LIGHT', options: {} },
    {
      name: 'NOON',
      options: {
        text: 'noon', font: '800 "OS Wide", "OS Sans TC", sans-serif', light: '#ffd9ae', focus: 1.2, turn: -26, lampSize: 0.6, thickness: 1.7, threads: 1.4, exposure: 0.95,
      },
    },
    {
      name: 'SLOW BURN',
      options: {
        text: 'SLOW\nBURN', font: '400 "OS Tall", "OS Sans TC", sans-serif', ground: '#f0240a', edge: '#ffffff', focus: 1, turn: 24, lampSize: 0.1, thickness: 0.6, threads: 0.7, exposure: 1.25, shutter: 300,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '字沒有畫在地上：先算出光該落在哪裡，再反推壓克力表面的起伏，每一格光照折射定律走。',
    '拖壓克力會扭轉和擺動，拖地上的光等於移動燈；接近對的位置會自己吸進焦點，放手會晃幾下再停好。',
    '字裡的亮紋不是貼圖，是表面再磨出的緩波；平光要乾淨的字，把光絲調到 0。',
    '粗體、字少最清楚；細的橫線和超過二十個字會糊在光裡。',
    '焦距加大，光紋散得更開；燈的大小設 0 最銳利，設 1 像陰天的窗。',
    '換文字要重算一次表面，約 0.2 秒；換顏色、曝光、燈的大小不用重算。',
  ],
  hand: '拖壓克力讓它擺動，或拖地上的光移動燈',
  kind: 'video',
  gpu: { film: [560, 930], phone: [560, 560], load: 6 },
};
