import type { Entry } from '../entry';
import { deck } from '../../../src/pieces/deck';

export const entry: Entry = {
  id: 'deck',
  create: deck,
  name: '唱盤',
  latin: 'Deck',
  line: '唱針的位置就是播放進度，溝紋就是波形；按住唱片會停，轉動就前進或倒退。',
  options: { font: '800 "OS Grotesk", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'SECOND HAND', options: {} },
    {
      name: 'ROOM TONE',
      options: {
        title: 'Room Tone', artist: 'Episode 12', font: '600 "OS Grotesk", "OS Sans TC", sans-serif',
        value: 1275, duration: 2592, chapters: '4:10, 13:25, 21:40, 34:05', gear: 30, rpm: 16, weight: 1.6,
        ground: '#f4f4f2', paper: '#0a0a0a', head: '#f0240a',
      },
    },
    {
      name: 'FLIP SIDE',
      options: {
        title: 'FLIP\nSIDE', artist: 'B 45', font: '900 "OS Wide", "OS Sans TC", sans-serif',
        value: 97, duration: 198, chapters: '', gear: 8, rpm: 45, weight: 0.6, seed: 7,
        ground: '#141414', paper: '#f0240a', head: '#f4f4f2',
      },
    },
  ],
  ground: '#f0240a',
  notes: [
    '用在音樂、Podcast 或錄音的播放頁。最小約 360×360，或 420×140 的長條；長條會裁掉唱片，時間放在右邊。',
    '值是秒數。播放中元件自己計時，每秒觸發一次 value；接上真的聲音時，以聲音的時間為準，寫法在程式開頭。',
    '拿唱頭移動是粗調，轉唱片是細調；「手轉一圈」決定轉一圈等於幾秒。',
    '曲目起點會在盤面留下空白圈。用 peaks 填入音量，溝紋就是那段聲音的波形。',
    '播放與暫停由頁面設定 playing；元件本身沒有播放鍵。',
  ],
  hand: '按住唱片轉動，或拿起唱頭放到別的位置',
  kind: 'video',
  gpu: { film: [760, 648], phone: [560, 448], load: 5 },
};
