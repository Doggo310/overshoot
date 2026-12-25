import '../scenes';
import type { Entry } from '../entry';
import { masthead } from '../../../src/pieces/masthead';

export const entry: Entry = {
  id: 'masthead',
  create: masthead,
  name: '報頭',
  latin: 'Masthead',
  line: '下一頁把封面大標壓扁成頁首，目錄一行行收上去，變成導覽。',
  options: { font: '900 "OS Archivo", "OS Sans TC", sans-serif', small: '450 "OS Grotesk", "OS Sans TC", sans-serif', picture1: 'scene:photo-plates' },
  presets: [
    { name: 'OFFCUT', options: {} },
    {
      name: 'LOW TIDE',
      options: {
        text: 'LOW\nTIDE', font: '400 "OS Tall", "OS Sans TC", sans-serif', small: '500 "OS Grotesk", "OS Sans TC", sans-serif', picture1: 'scene:photo-moon',
        ground: '#f0240a', red: '#0a0a0a', give: 0.9, here: 2,
        meta: 'Twelfth year | 3 to 6 September | Four nights on the sand',
        items: 'Thursday | 21:40\nFriday | 22:30\nSaturday | 23:20\nSunday | 00:10',
        body: 'Low water comes about fifty minutes later every day, and so does the music. The stage is a raft that sits on the sand for four hours and floats for the other eight. Whoever is still playing when it lifts finishes the set from the dyke.\nBring boots. Leave the car in the village: the road to the beach is under water twice a day, and the tow truck will not go in.',
      },
    },
    {
      name: 'LINTEL',
      options: {
        text: 'Lintel', font: '500 "OS Grotesk", "OS Sans TC", sans-serif', small: '450 "OS Grotesk", "OS Sans TC", sans-serif', picture1: 'scene:photo-slab',
        ground: '#f4f4f2', give: 0.15, stay: 1.2, here: 3,
        meta: 'Architects | Four people and a workshop | Built work',
        items: 'House on a slope | 2025\nBoat shed | 2023\nReading room | 2020\nTwo stairs | 2017',
        body: 'A lintel is the beam over an opening. Stone carries weight well and bends badly, which is why the columns of a Greek temple stand so close together. Everything since has been an attempt to move them apart.\nThe reading room has one opening, eleven metres wide, and no column in it. The beam above is a metre deep. We put the books inside it.',
      },
    },
    {
      name: 'SECONDS',
      options: {
        text: 'Seconds', font: '700 "OS Didone", "OS Serif TC", serif', small: '400 "OS Grotesk", "OS Sans TC", sans-serif', picture1: 'scene:photo-china', give: 0.35, stay: 1.1,
        meta: 'Tableware that failed inspection | In the shop today',
        items: 'Plates | 14\nCups | 9\nBowls | 6\nJug | 1',
        body: 'A second is a plate that did not pass. There is a pinhole in the glaze, or the rim is a millimetre out of round. It holds soup exactly as well as a first.\nWe buy them by the crate and write on the back what is wrong with each. When they are gone, the shop is shut until the next firing.',
      },
    },
  ],
  ground: '#0a0a0a',
  notes: [
    '用在網站首頁最上面：封面、導覽和第一段文字是同一個畫面，捲完後頁首已經就位。捲動長度 4 到 5 個視窗高最剛好。',
    '刊名一到三行，每行都撐滿寬度；八個字母以內最有份量，中文二到五個字。任何字體都能壓扁，筆畫粗細會跟著校正。',
    '目錄四到六項、每項一兩個字，收上去才排得進一行；放不下的項目會收掉，紅色那一項一定留著。',
    '內文 60 到 110 個英文字，或 120 到 220 個中文字。寫成兩段，寬版面就是一段一欄。',
    '照片要經得起裁切：封面是橫條，中間滿版，最後剩上方一帶，主體放中間偏下。',
  ],
  hand: '抓住頁首往下拉，封面會跟著回來；放手就彈回去',
  kind: 'video',
};
