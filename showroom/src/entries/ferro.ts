import type { Entry } from '../entry';
import { ferro } from '../../../src/pieces/ferro';

export const entry: Entry = {
  id: 'ferro',
  create: ferro,
  name: '磁流體',
  latin: 'Ferro',
  line: '磁鐵在白板底下走，黑色液體立起尖刺追過去，留下一個字。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'FIELD', options: {} },
    {
      name: 'NS',
      options: {
        text: 'NS', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', finish: 'chrome', liquid: '#d9dadc', ground: '#0a0a0a',
        rest: 0.8, height: 0.85, spacing: 1.45, thick: 0.05, swell: 1.05, light: 24,
      },
    },
    {
      name: 'SLOW DOWN',
      options: {
        text: 'SLOW\nDOWN', font: '900 "OS Wide", "OS Sans TC", sans-serif', finish: 'lacquer', liquid: '#f0240a', magnet: '#0a0a0a',
        field: 0.8, height: 0.55, spacing: 1.45, thick: 0.85, swell: 1.05, light: -30,
      },
    },
    {
      name: '環',
      options: { text: '', field: 1.25, rest: 1, height: 1.35, spacing: 0.95, thick: 0.2, light: 10 },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '筆畫夠粗的字才站得住兩排尖刺；細字會自動換成一排小的。',
    '「停留時的磁場」決定字停住時是一片平滑的液面，還是整個立著尖刺。',
    '底板可以設成透明，陰影和底下的磁鐵會留著，疊在別的畫面上用。',
    '液體是逐格模擬的，第一次跳到後段要補算不到一秒，之後就有存檔。',
  ],
  hand: '手指就是磁鐵：按住、拖著液體走，放手字會自己收回來',
  kind: 'video',
  gpu: { film: [880, 600], phone: [560, 448], load: 5 },
};
