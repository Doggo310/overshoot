import type { Entry } from '../entry';
import { mochi } from '../../../src/pieces/mochi';

export const entry: Entry = {
  id: 'mochi',
  create: mochi,
  name: '麻糬',
  latin: 'Mochi',
  line: '每個字都是真的會壓扁、黏住、彈回來的麻糬，可以捏著拉長再丟出去。',
  options: { text: 'SOFT', font: '900 "OS Grotesk", sans-serif', palette: ['#111111', '#111111', '#f0240a', '#111111'], ground: '#e8e8e6', flour: 0, sheen: 1.4 },
  presets: [
    { name: 'SOFT', options: {} },
    {
      name: 'BOING BOING',
      options: {
        text: 'BOING\nBOING', palette: ['#e8492f', '#fff3dc', '#f6b8c4'], ground: '#f7c9a8',
        softness: 0.75, bounce: 0.85, gravity: 15, inflate: 1.25, sheen: 1.1, flour: 0.25,
      },
    },
    {
      name: 'CHOCO',
      options: {
        text: 'CHOCO', palette: ['#4a2a20', '#7b4a32', '#c98d5c', '#f1dcc0'], ground: '#e9c9c4',
        softness: 0.25, bounce: 0.3, gravity: 32, stickiness: 0.85, inflate: 1.35, sheen: 1.3, flour: 0, speed: 1.1,
      },
    },
  ],
  ground: '#e8e8e6',
  notes: [
    '兩到六個字最好看；換行會一排疊在一排上面，下排先落地。',
    '粗圓體最像麻糬，細字體會變成麵條，建議字重 700 以上。',
    '抓、拉、丟都會錄進時間軸，可以倒帶重看；手機上先橫向起手再拉，直向滑動留給頁面捲動。',
    '點字腳下的地板會震一下，站著的字會跟著跳；丟遠的字會自己跳回原位。',
  ],
  kind: 'video',
};
