import type { Entry } from '../entry';
import { spread } from '../../../src/pieces/spread';

export const entry: Entry = {
  id: 'spread',
  create: spread,
  name: '換版',
  latin: 'Spread',
  line: '版面的溝是會走的牆：紅塊先推，圖被門開關，字掛在牆上被拖到位。',
  options: {
    font: '600 "OS Grotesk", "OS Sans TC", sans-serif', small: '460 "OS Grotesk", "OS Sans TC", sans-serif',
    picture1: 'scene:photo-colonnade', picture2: 'scene:photo-spiral', picture3: 'scene:photo-fold', picture4: 'scene:photo-slab',
  },
  presets: [
    { name: 'Shade', options: {} },
    {
      name: 'Straight',
      options: {
        items: [
          'Straight | The Eyre Highway crosses the Nullarbor Plain for 147 kilometres without a bend. The advice to drivers is to stop every two hours, if only to turn their heads. | 147 km',
          'Slope | Wind lifts a grain, drops it, and the next one jumps. Dry sand piles up to about thirty-four degrees; one grain more, and the whole side slides. | 34°',
          'Silence | On Christmas Eve 1968 the crew of Apollo 8 went behind the Moon and lost the radio. For more than half an hour nobody could reach them. | 1968',
        ].join('\n'),
        font: '700 "OS Didone", "OS Serif TC", serif', small: '440 "OS Grotesk", "OS Sans TC", sans-serif',
        picture1: 'scene:photo-road', picture2: 'scene:photo-moon', picture3: 'scene:photo-still', picture4: 'scene:photo-dunes',
        paper: '#0a0a0a', stay: 2.1, weight: 0.95, gutter: 0,
      },
    },
    {
      name: 'FIRED',
      options: {
        items: [
          'FIRED | A cup leaves the kiln about a seventh smaller than it went in. Whoever throws it has to make it too big. | 1300°',
          'WOVEN | A tablecloth is two sets of threads at right angles, held by nothing but each other. | 90°',
          'STACKED | Six plates touch only at the foot ring. The rim is for the hand. | 6 plates',
          'STILL | A ball rests on a slope only if something holds it there. Look for the something. | 0 km/h',
        ].join('\n'),
        font: '400 "OS Tall", "OS Sans TC", sans-serif', small: '500 "OS Grotesk", "OS Sans TC", sans-serif',
        picture1: 'scene:photo-china', picture2: 'scene:photo-still', picture3: 'scene:photo-cloth', picture4: 'scene:photo-plates',
        paper: '#f0240a', hot: '#0a0a0a', stay: 1.1, weight: 0.25, gutter: 2.4,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [],
  hand: '抓住任何一條溝拖動，整頁重新分配；放手彈回原來的版',
  kind: 'video',
};
