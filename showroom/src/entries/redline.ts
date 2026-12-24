import type { Entry } from '../entry';
import { redline } from '../../../src/pieces/redline';

export const entry: Entry = {
  id: 'redline',
  create: redline,
  name: '改稿',
  latin: 'Redline',
  line: '給原稿與定稿兩句話，紅筆當場改給你看，鉛字再重排。',
  options: { before: 'Good design\nis quick, cheap.', after: 'Good design\nis never cheap.', note: 'says who?', slug: 'Headline_v3   2nd proof', font: '500 "OS Didone", serif', hand: '"OS Hand TC", cursive', paper: '#f4f4f2', ink: '#0a0a0a', pencil: '#f0240a', blue: '#0a0a0a' },
  presets: [
    { name: 'Never cheap', options: {} },
    {
      name: '說人話',
      options: {
        before: '本公司致力於提供最優質的服務，懇請您耐心等候。', after: '我們很慢，但值得等。',
        note: '像人話一點', slug: '關於我們_文案_客戶版_v12　初校', neat: 0.12, pressure: 0.85, seed: 4, paper: '#f3f2ee', ink: '#1b1a1d', pencil: '#d8261c',
      },
    },
    {
      name: 'Never quick',
      options: {
        before: 'Good design\nis quick, cheap.', after: 'Good design\nis never cheap.',
        note: 'who approved this?', slug: 'tagline_FINAL_final_v7   3rd proof', font: '800 "OS Archivo", sans-serif', neat: 0.8, paper: '#dfe5ea', pencil: '#e0431f', ink: '#0f1c2e',
      },
    },
    {
      name: '夜班藍圖',
      options: {
        before: '先交稿，再改稿。', after: '先改稿，再交稿。',
        note: '每次都這樣', slug: '工作守則_內部傳閱', font: '700 "OS Serif TC", serif', paper: '#16324a', ink: '#eaf1f4', pencil: '#ffb547', blue: '#8fc7ee', align: 'center', neat: 0.7,
      },
    },
  ],
  ground: '#f4f4f2',
  notes: [
    '標題是真的 DOM 文字，選取複製得到定稿；報讀器只會唸一次定稿。',
    '改動三到五處、全句 30 字以內最好看；差異太大時會整行劃掉重寫。',
    '手寫字體只用來取骨架，任何楷體、硬筆體都可以換上。',
    '紙色設為透明，就能疊在自己的版面上。',
  ],
  kind: 'dom',
};
