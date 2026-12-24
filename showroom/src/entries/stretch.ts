import type { Entry } from '../entry';
import { stretch } from '../../../src/pieces/stretch';

export const entry: Entry = {
  id: 'stretch',
  create: stretch,
  name: '伸縮',
  latin: 'Stretch',
  line: '一個字要空間，其他字就得讓；壓到只剩一條縫，筆畫還是完整的。',
  options: { font: '900 "OS Grotesk", "OS Sans TC", sans-serif', paper: '#f1f1ef' },
  presets: [
    { name: 'MAKE ROOM', options: {} },
    {
      name: 'SQUEEZE',
      options: { text: 'SQUEEZE', perRow: 10, paper: '#0a0a0a', ink: '#f4f4f2', square: 0.75, weight: 1.1, bpm: 112, bounce: 0.25 },
    },
    {
      name: '80 / 20',
      options: { text: '80\n20', weight: 0.34, square: 0, lock: 0.45, contrast: 0.95, gap: 0.5, bpm: 96, bounce: 0.15, seed: 2 },
    },
  ],
  ground: '#f1f1ef',
  notes: [
    'A–Z、0–9 和 ! ? / - + 是專為伸縮畫的字，任何長寬比都成立，粗細和方圓都能調。小寫會排成大寫。',
    '中文和其他符號讀自指定字體，拆成筆畫後再拉開；門、日、山這類橫豎為主的字伸得最遠，筆畫密的字範圍會自動縮小。',
    '第一格和最後一格是同一個畫面，開啟循環與退場就能無縫接起來；循環間隔設 0 最緊湊。',
    '純 Canvas 2D 向量，放多大邊緣都銳利。接縫和整格都可以拖，放開會彈回。',
  ],
  kind: 'video',
};
