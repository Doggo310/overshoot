import '../scenes';
import type { Entry } from '../entry';
import { whip } from '../../../src/pieces/whip';

export const entry: Entry = {
  id: 'whip',
  create: whip,
  name: '甩鏡',
  latin: 'Whip',
  line: '兩張圖掛在同一個展場，鏡頭從一張甩到另一張；回程拉開看見全場，再急推回去。',
  options: { from: 'scene:whip-a', to: 'scene:whip-b' },
  presets: [
    { name: 'SHOULDER', options: {} },
    {
      name: 'CRANE',
      options: {
        from: 'scene:burn-a', to: 'scene:burn-b', way: 'left', gap: 3.6, weight: 1, over: 0.055, roll: 1.8, shutter: 300, rolling: 6, focus: 1, lights: 0.6, lamp: '#fff1e0',
      },
    },
    {
      name: 'NEWSREEL',
      options: {
        from: 'scene:miura-a', to: 'scene:miura-b', gap: 1.6, weight: 0, over: 0.08, roll: 0.35, shutter: 90, rolling: 28, focus: 0.25, lights: 1.5, lamp: '#edf3fa', red: '#f4f4f2',
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '開頭是「前」、停格是「後」，都和原圖逐像素相同；中間才有展場、鏡頭變形和暗角。',
    '用在點擊換頁時把「開始前停留」設為 0，第一格就會往反方向蓄力。',
    '兩張圖的距離、雲台重量和快門角度一起決定拖影：距離 3 以上加快門 300°，中段幾乎只剩拖影。',
    '拖曳就是掌鏡：慢慢拉可以看展場，甩出去會停在下一張，兩個方向都能一直甩下去。',
    '展場是清水混凝土和天光，只有一根上漆的鋼柱；鋼柱顏色換成品牌色，甩過去的那道顏色就是它。',
  ],
  hand: '按住畫面往旁邊甩',
  kind: 'video',
  gpu: { film: [1056, 440], phone: [560, 404], load: 5 },
};
