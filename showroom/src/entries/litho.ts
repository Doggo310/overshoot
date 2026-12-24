import '../scenes';
import type { Entry } from '../entry';
import { litho } from '../../../src/pieces/litho';
import { provide } from '../../../src/core/media';
import { photo, shot } from '../scenes/photo';

/* The photographs of the set without their words: a plate has nothing to read until it is lit. */
const bare = (name: string, picture: string, crop: Parameters<typeof photo>[6]) =>
  provide(`scene:litho-${name}`, (c, w, h) => { photo(c, picture, 0, 0, w, h, crop); }, () => shot(picture));
bare('hall', 'colonnade', { ground: '#161616', fx: 0.45, fy: 0.9 });
bare('china', 'china', { ground: '#121212', fx: 0.62, fy: 0.7 });
// The limb of the moon is the rim of the plate.
provide('scene:litho-moon', (c, w, h) => {
  const s = Math.min(w, h) * 1.352;
  c.fillStyle = '#080808';
  c.fillRect(0, 0, w, h);
  photo(c, 'moon', w / 2 - s * 0.493, h / 2 - s * 0.494, s, s, { ground: '#080808' });
}, () => shot('moon'));

export const entry: Entry = {
  id: 'litho',
  create: litho,
  name: '瓷影',
  latin: 'Litho',
  line: '照片只存在瓷片的厚薄裡：正面是一片白色起伏，燈移到背後才透出影像。',
  options: { picture: 'scene:litho-hall' },
  presets: [
    { name: 'COLONNADE', options: {} },
    { name: 'BROKEN CHINA', options: {
        picture: 'scene:litho-china', pieces: 7, seed: 4, turn: -21, side: 64, rake: 9, kelvin: 2700, spot: 0.2, hunt: 2.9, depth: 0.62, soft: 0.2,
      } },
    { name: 'MOON', options: {
        picture: 'scene:litho-moon', shape: 'disc', turn: 10, side: -104, rake: 16, kelvin: 3700, spot: 0.5, hunt: 1.5, depth: 0.38, soft: 0.45, grain: 0.85,
      } },
  ],
  ground: '#0a0a0a',
  notes: [
    '瓷的厚度由明暗取對數算出，光穿過去再照同一條規則減弱，所以正面的起伏和背後的影像是同一個模型。',
    '反差大、主體清楚的照片最好看；整片很暗的圖正面會幾乎全平。圖上的字也會變成浮雕，從正面就讀得到。',
    '圓盤取圖片正中央的正方形；方板保留整張圖，比例跟著畫面走。',
    '拖曳就是拿著燈：靠近時只照亮一小塊，放手後燈退開、整片亮起。影片也能當圖片用，每格重算一次厚薄，比較吃效能。',
  ],
  hand: '按住畫面，拖動瓷片後面的燈',
  kind: 'video',
  gpu: { film: [700, 656], phone: [560, 448], load: 3 },
};
