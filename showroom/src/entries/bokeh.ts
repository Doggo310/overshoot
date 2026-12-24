import type { Entry } from '../entry';
import { bokeh } from '../../../src/pieces/bokeh';

export const entry: Entry = {
  id: 'bokeh',
  create: bokeh,
  name: '散景',
  latin: 'Bokeh',
  line: '長鏡頭裡的夜城，燈一直都在，只有對焦在移動。',
  options: { font: '700 "OS Sans TC", sans-serif' },
  presets: [
    { name: '深夜', options: {} },
    {
      name: 'LATE SHOW',
      options: {
        text: 'LATE SHOW', font: '800 "OS Archivo", sans-serif', lay: 'edge', pitch: 0.056, bulb: '#ffe3b8', tin: '#3f9388', street: '#ffab5c', night: '#0f1210',
        aperture: 1.4, blades: '7', focal: 150, rain: 0, seed: 7, speed: 1.15,
      },
    },
    {
      name: 'TOKYO',
      options: {
        text: 'TOKYO', font: '700 "OS Barlow Cond", sans-serif', lay: 'edge', pitch: 0.05, bulb: '#ff7a3a', tin: '#2a120c', street: '#ff6a24', night: '#170806',
        aperture: 2.8, focal: 100, traffic: 1, rain: 1, seed: 23, speed: 0.85,
      },
    },
  ],
  ground: '#120a06',
  notes: [
    '畫面是一整個場景，沒有透明底；要疊在影片上，用「濾色」混合。',
    '一到四個字最好看。燈泡排不下時會自動減少，筆畫多的字建議調大舞台。',
    '左右拖曳可以自己轉對焦環：左邊近、中間是招牌、右邊遠。放開後會回到招牌。',
    '開啟「含退場」與「循環」時，車流與手震會剛好接回第一格。',
  ],
  kind: 'video',
};
