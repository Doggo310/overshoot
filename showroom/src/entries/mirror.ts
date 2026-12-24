import type { Entry } from '../entry';
import { mirror } from '../../../src/pieces/mirror';

export const entry: Entry = {
  id: 'mirror',
  create: mirror,
  name: '柱鏡',
  latin: 'Mirror',
  line: '紙上是一片拖開的色塊，只有一個位置能在鋼柱裡讀到字。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'ONLY HERE', options: {} },
    {
      name: 'COME ROUND',
      options: {
        text: 'COME ROUND', font: '800 "OS Didone", "OS Serif TC", serif', first: '#f4f4f2', second: '#f0240a', split: 'last', paper: '#101010',
        angle: 32, spread: 0.92, way: 'left', sway: 3, brush: 0.06, lamp: 120, speed: 0.85,
      },
    },
    {
      name: 'DEAD STRAIGHT',
      options: {
        text: 'DEAD STRAIGHT', font: '900 "OS Wide", "OS Sans TC", sans-serif', first: '#f4f4f2', split: 'none', paper: '#f0240a',
        angle: 24, spread: 0.93, sway: 0.8, brush: 0.3, lamp: -75, speed: 1.15,
      },
    },
  ],
  ground: '#d8d8d6',
  notes: [
    '兩到三個短詞、粗體大寫最好；太長會分行，字就小了。直式畫面會改用較高的鋼柱。',
    '紙上的圖是逐點反算出來的：從閱讀位置看，經過圓柱反射，剛好落回原本的字。鏡頭以外沒有任何東西在變形。',
    '不含退場時停在對準的那一刻，鏡頭仍會微微飄移；含退場時鋼柱被抽走，繞滿一圈接回開頭。',
    '深色紙配淺色字也成立，把「紙色」和「第一色」對調即可。',
    '桌面與光影是同一個場景，沒有透明底。',
  ],
  hand: '拖鋼柱，字會散開；拖其他地方，繞著它看',
  kind: 'video',
  gpu: { film: [760, 648], phone: [560, 448], load: 4 },
};
