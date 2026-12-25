import type { Entry } from '../entry';
import { runaround } from '../../../src/pieces/runaround';

export const entry: Entry = {
  id: 'runaround',
  create: runaround,
  name: '繞排',
  latin: 'Runaround',
  line: '石頭掉進一頁文字，每一行都即時重排讓路；滾到最後磨圓了，成為標題的句點。',
  options: { font: '800 "OS Grotesk", "OS Sans TC", sans-serif', face: '450 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'No moss', options: {} },
  ],
  ground: '#f4f4f2',
  notes: [],
  hand: '抓住石頭往文字裡拖，可以丟',
  kind: 'video',
};
