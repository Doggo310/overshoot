import type { Entry } from '../entry';
import { flap } from '../../../src/pieces/flap';

export const entry: Entry = {
  id: 'flap',
  create: flap,
  name: '翻牌',
  latin: 'Flap',
  line: '每格都照字母順序一片片翻過去，近的先到，最遠的讓全場等它。',
  options: { font: '700 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'FIRST / LAST', options: {} },
    {
      name: 'DEPARTURES',
      options: {
        value: 'OSLO  09:41\nBERN  10:07\nGENT  10:15\nPORTO 10:30', font: '500 "OS Grotesk", "OS Sans TC", sans-serif', cols: 11, rows: 4,
        mark: 'run', pace: 30, leaf: '#16181a',
      },
    },
    {
      name: 'DOORS OPEN',
      options: {
        value: 'DOORS\nOPEN\n20:00', font: '400 "OS Tall", "OS Sans TC", sans-serif', align: 'center', mark: 'row',
        ink: '#0a0a0a', leaf: '#e9e9e6', pace: 26,
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '用在會變的短句：時刻、狀態、倒數、頁首的一行字。值就是板上的整串文字，換列寫成 |。',
    '放進產品請固定列數和每列格數。12 格一列至少要 360 px 寬，再窄就減少格數。',
    '新的值馬上生效，畫面隨後翻到；字母表上隔得越遠翻得越久，最長約三秒。',
    '點一格就從那裡打字，會蓋掉原本的字。小寫會變大寫，字母表有小寫才會保留。',
    '中文有自己的一組牌，照部首筆畫排。整塊板子連影子都在一張畫布裡，格子多也不會變慢。',
  ],
  hand: '橫著撫過去，每格翻一圈再回來；也可以把一片往下撥',
  kind: 'video',
  gpu: { film: [1056, 420], phone: [560, 448], load: 5 },
};
