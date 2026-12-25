import type { Entry } from '../entry';
import { digits } from '../../../src/pieces/digits';

export const entry: Entry = {
  id: 'digits',
  create: digits,
  name: '密碼輪',
  latin: 'Digits',
  line: '一根軸上的鋼輪就是驗證碼欄位；六輪排齊，插銷才穿得過去。',
  options: { font: '700 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: '驗證碼', options: {} },
    {
      name: '四位 PIN',
      options: {
        value: '2580', length: 4, label: 'PIN 碼', font: '800 "OS Wide", "OS Sans TC", sans-serif', metal: '#141414', ground: '#d9dad8',
        scale: 1.15, knurl: 0, click: 1, angle: 30, clear: true,
      },
    },
    {
      name: '取件碼',
      options: {
        value: '19470826', length: 8, label: '取件碼', font: '400 "OS Tall", "OS Sans TC", sans-serif', metal: '#f4f4f2', accent: '#0a0a0a', ground: '#f0240a',
        scale: 0.85, knurl: 12, click: 0.25, angle: -30, clear: false,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '用在簡訊驗證碼、PIN、取件碼。直接打、整段貼上、用手指撥都可以；值是目前排好的數字，沒填完就比較短。',
    '六位至少給 360×120，四位 300×100；更窄時字輪會跟著變小。',
    '填滿後由網頁檢查，再把 state 設成 right 或 wrong；使用者開始重打時設回 open。',
    '「錯誤後清空」打開時，字輪會自己轉回空白，值也變成空字串。',
  ],
  hand: '打數字，或上下撥字輪、甩出去讓它自己停',
  kind: 'video',
  gpu: { film: [900, 500], phone: [560, 404], load: 4 },
};
