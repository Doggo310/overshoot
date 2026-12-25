import type { Entry } from '../entry';
import { plot } from '../../../src/pieces/plot';

export const entry: Entry = {
  id: 'plot',
  create: plot,
  name: '繪圖臂',
  latin: 'Plot',
  line: '一支筆一直繞圈，從頭到尾沒離開紙；鏡頭一拉開，原來是在寫字。',
  options: { font: '400 "OS Tall", "OS Sans TC", sans-serif' },
  presets: [
    { name: 'ONE LINE', options: {} },
    {
      name: 'FIG. 8',
      options: {
        text: '8', font: '900 "OS Grotesk", "OS Sans TC", sans-serif', paper: '#f0240a', ink: '#0a0a0a', hot: '#f4f4f2',
        pitch: 1.3, line: 1.05, near: 2.6, wait: 3.2, heavy: 1.35, pool: 0.9,
      },
    },
    {
      name: 'KEEP GOING',
      options: {
        text: 'KEEP\nGOING', font: '800 "OS Wide", "OS Sans TC", sans-serif', paper: '#0a0a0a', ink: '#f4f4f2', hot: '#f0240a',
        side: 'top', near: 1, wait: 1, pitch: 0.65, line: 1.4, heavy: 0.85, pool: 0,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '字是一圈一圈圓填出來的：每一圈都是筆畫裡放得下的最大圓，所以沒有描邊，邊緣還是準的。',
    '粗體、一到三行最好看；細字的圈很小，看起來會接近實線。字、數字、符號都能寫，彩色 emoji 只取外形。',
    '兩個圓盤、兩根曲柄、兩支長臂長度固定，筆的位置由它們決定。圓盤轉幾圈，線就走多遠。',
    '「特寫倍率」設 1 就沒有切鏡頭，適合背景或小尺寸。',
    '整條線只算一次，之後跳到哪個時間都只補一小段，拖時間軸也很省。',
  ],
  hand: '轉圓盤，線跟著畫出來或收回去；用力一撥會自己滑。特寫時直接拿筆畫圈',
  kind: 'video',
  gpu: { film: [560, 930], phone: [560, 560], load: 2 },
};
