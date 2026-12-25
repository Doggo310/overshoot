# Overshoot

一套可以拆開來用的動效作品，加上一個用來看、調、複製它們的展示台。每件作品都是「時間的純函式」：給同一個秒數，一定畫出同一格，所以能暫停、倒帶、逐格輸出影片，也能把每一條曲線拿出來改。作品之間互不依賴，沒有任何執行期相依套件；每一件都可以打包成一個檔案帶走。

- [作品](#作品)　[在本機執行](#在本機執行)　[資料夾](#資料夾)
- [拿一件去用](#拿一件去用)：[整頁 HTML](#1-整頁-html)、[原生 JS](#2-原生-js)、[React](#3-react)、[帶走原始碼資料夾](#4-帶走原始碼資料夾)
- [改節奏](#改節奏score)　[輸出影片](#輸出影片)　[做一件新作品](#做一件新作品)
- [測試](#測試)　[建置與部署](#建置與部署)　[瀏覽器支援與限制](#瀏覽器支援與限制)　[授權](#授權)

## 作品

規劃七個分類，做好五個，共四十件：

| 分類 | 狀態 | 在哪個分支 |
| --- | --- | --- |
| 文字動態、轉場、光與材質、粒子與物理、圖形動態 | 完成，各八件 | `main` |
| UI 組件：翻牌、撥桿、捲尺、索引、碎紙、密碼輪、唱盤、收據 | 初版做完，修到一半 | `next` |
| 版面與滾動敘事：報頭、繞排、換版、分割、印樣、折頁、展牆、滾印 | 草稿 | `next` |

沒做完的兩類在展示台上點了只會顯示「製作中」。`next` 接在 `main` 後面，十六件的原始碼都在上面，但不保證能通過檢查，也還沒掛進展示台；接手的方法寫在那個分支的 `docs/NEXT.md`。

| 文字動態 | id | 看到什麼 | WebGL2 |
| --- | --- | --- | --- |
| 雙面 | `ambiform` | 四片薄板的影子先寫出一個詞，轉過去長成另一個 | 需要 |
| 散景 | `bokeh` | 兩個字掛在一前一後，燈都沒動，只有焦點走過去 | 需要 |
| 繡字 | `stitch` | 一條線把字繡進帆布，再抓住線頭整個抽掉，只留下針孔 | 需要 |
| 伸縮 | `stretch` | 一個字要空間，其他字就得讓，筆畫粗細不變 | 不需要 |
| 時差 | `slitscan` | 畫面每一列看到的是不同時刻的同一塊字，轉動時成了彩帶 | 需要 |
| 重壓 | `press` | 壓板把泡棉字擠成一塊，一鬆開全部彈回原形 | 需要 |
| 進位 | `carry` | 只驅動最低一輪，其餘由小齒輪從 9 帶到 0，一輪接一輪 | 需要 |
| 改稿 | `redline` | 給原稿與定稿兩句話，紅筆當場改給你看，鉛字重排 | 需要 |

| 轉場 | id | 看到什麼 | WebGL2 |
| --- | --- | --- | --- |
| 甩鏡 | `whip` | 兩張圖掛在同一個展場，鏡頭從一張甩到另一張；回程拉開看見全場，再急推回去 | 需要 |
| 燒片 | `burn` | 放映機卡片，燈泡把畫面燒穿；膠卷一拖，下一張在片門裡對正 | 需要 |
| 撕開 | `tear` | 海報從邊緣一頓一頓撕成兩半，捲起來被抽走；回程時一張新的拍回桌上 | 需要 |
| 活頁 | `leaf` | 前一張圖是書攤開的那頁；拇指一鬆，書頁連翻，翻到最後一頁就是後一張圖 | 需要 |
| 抽布 | `yank` | 前一張印在緞面上，捏起、收緊、一把抽走；底下那張一動也不動 | 需要 |
| 碎裂 | `shatter` | 畫面是一塊釉板：先裂一道，停一下，整片垮下來；回程時碎塊繞著落點吸回去，縫一道道合上 | 需要 |
| 網點 | `halftone` | 鏡頭衝進印刷品，穿過一顆墨點，再退出來已是另一張 | 需要 |
| 三浦摺 | `miura` | 推兩個角，整張畫面沿同一組摺線收成一塊，翻身落地，再一口氣拉開成下一張 | 需要 |

轉場吃兩份畫面，`from` 和 `to`。各自可以是圖片或影片網址、`<img>`、`<video>`、`<canvas>` 或 `ImageBitmap`；用資料夾裡的原始碼時，也能以 `src/core/media` 的 `provide(名稱, 函式)` 自己畫，直式橫式各自構圖。沒給就用內建的 A、B 兩張卡。開頭、停住和結尾三處都是原圖，一個像素都不改，所以可以直接接在真的內容上。

```js
import { tear } from './overshoot/tear.js';

const cut = tear('#stage', { from: './before.jpg', to: './after.jpg', wait: 0, trigger: 'manual' });
next.onclick = () => cut.replay();   // 從 A 到 B；加 exit: true 會再回到 A
```

影片以網址結尾加 `#video` 辨認（副檔名是 mp4、webm、mov 時不用加）。圖片在別的網域時，對方必須允許跨來源讀取。

| 光與材質 | id | 看到什麼 | WebGL2 |
| --- | --- | --- | --- |
| 亮片 | `sequin` | 兩千多片雙面圓片，一撫全部翻亮，再撫回去，只有字留在亮面 | 需要 |
| 柱鏡 | `mirror` | 紙上是一片拖開的色塊，只有一個位置能在鋼柱裡讀到字 | 需要 |
| 偏光 | `polar` | 兩張透光的濾片一轉就全黑，只有夾在中間的字還亮著 | 需要 |
| 磁流體 | `ferro` | 磁鐵在白板底下走，黑色液體立起尖刺追過去，留下一個字 | 需要 |
| 瓷影 | `litho` | 照片只存在瓷片的厚薄裡：正面是一片白色起伏，燈移到背後才透出影像 | 需要 |
| 真空 | `vacuum` | 一口氣把空氣抽光，紅色乳膠貼死底下的字；放氣就鼓回來 | 需要 |
| 刷紋 | `grain` | 整塊鋁板沒有印刷也沒有刻字，字只是刷的方向不同；燈轉到對的位置才看得見 | 需要 |
| 焦散 | `caustic` | 字磨在壓克力的起伏裡，只有掛到一個位置，折射的光才聚成字 | 需要 |

這一類的畫面都從成因算出來：焦散是把字的明暗解成壓克力表面的起伏，偏光用的是濾片夾角，柱鏡的地面圖是反射的反函數，磁流體的尖刺有真正的門檻磁場。「瓷影」吃一張你的圖（`picture`），其餘吃文字。

| 粒子與物理 | id | 看到什麼 | WebGL2 |
| --- | --- | --- | --- |
| 鋼珠 | `tilt` | 一整盤鋼珠滾過銑出來的字，一排一排填滿，最後一格等紅色那顆 | 需要 |
| 繩 | `rope` | 一條繩鬆鬆繞在釘子間，兩頭一拉，繃緊就是字 | 需要 |
| 骨牌 | `domino` | 兩三千片沿著筆畫倒過去，字是最後倒下的那幾片寫出來的 | 需要 |
| 沙紋 | `hum` | 鋼板一振動，四萬五千粒沙跳到不動的地方；最後一個音，不動的地方是字 | 需要 |
| 鳥群 | `swarm` | 九千隻椋鳥，一隻獵隼穿過去；合起來的時候是一個字 | 需要 |
| 懸珠 | `hang` | 一千多顆鋼球各掛一條鋼索，只有一個位置看得到字 | 需要 |
| 墨 | `ink` | 一滴墨在清水裡開花，聚成一個字，再從字底一指一指落下去 | 需要 |
| 下墜 | `sag` | 鑄鐵字一個個掉在橡皮筋上，最後一顆小白球讓全部再沉一公分 | 需要 |

這一類每一粒都真的在算：碰撞、張力、振動和水流用固定步長模擬，存成可以跳轉的紀錄，所以時間軸拖到哪裡都是同一個結果。八件都吃文字，手伸進去會改變模擬。

| 圖形動態 | id | 看到什麼 | WebGL2 |
| --- | --- | --- | --- |
| 模組 | `module` | 一張方格、幾種形狀，只靠轉、推、翻，拍子一到全部歸位成字 | 不用 |
| 同心 | `ring` | 一個大字切成同心圓環，像轉保險箱一樣一環一環轉回原位 | 需要 |
| 作圖 | `construct` | 標誌不是畫的，是用圓和直線一刀刀切出來的 | 不用 |
| 點數 | `tally` | 同一批點把一張表說完：長條、圓、段落，最後排成總數 | 需要 |
| 層紙 | `strata` | 一疊厚紙往下挖，每張的洞小一圈，挖到底是紅的 | 需要 |
| 光柵 | `barrier` | 紙上的圖沒動過，柵片滑過去字才翻面 | 需要 |
| 套疊 | `nest` | 每張海報的某個字裡，都藏著完整的下一張 | 需要 |
| 繪圖臂 | `plot` | 一支筆一直繞圈，沒離開過紙，鏡頭拉開才看出是在寫字 | 需要 |

這一類只有平面：黑、白、一個紅，靠比例和節奏。「點數」吃一張表（名稱和數值），點的數目永遠等於你的資料；其餘吃文字。

## 在本機執行

需要 Node 20.19 以上，或 22.12 以上。

```sh
npm install
npm run bundle   # 產生單檔原始碼，展示台的「程式碼」分頁要用
npm run dev      # 開啟終端機顯示的網址
```

在展示台點一件作品，就能拖時間軸、改關鍵影格與曲線、調參數、複製呼叫方式或整份原始碼，以及匯出影片。

## 資料夾

```
src/core/            時鐘、曲線、時間軸資料、參數、手勢錄製、文字排版、WebGL 小工具
src/pieces/<id>/     一件作品一個資料夾，只依賴 src/core
src/react/           React 元件，適用所有作品
showroom/            展示台。src/entries/<id>.ts 是每件作品的中文說明與預設組合
showroom/fonts/      網頁字體的子集與授權
showroom/public/src-dist/   由 npm run bundle 產生的單檔原始碼，不要手改
examples/bare        沒有建置工具的一頁：點擊播放、捲動控制時間
examples/react       Vite + React 專案，兩件作品
examples/video       命令列逐格輸出影片
tools/               打包、檢查、算圖
docs/                怎麼做新作品、檢查結果、部署範例
```

分類寫在 `showroom/src/registry.ts`。新分類開張時，把作品的 id 填進那一列即可。

## 拿一件去用

單檔在展示台的「程式碼」分頁，或 `showroom/public/src-dist/`：`<id>.js` 給網頁，`<id>.ts` 給 TypeScript 專案。檔案開頭列出全部選項、預設值、範圍和注意事項。

### 1. 整頁 HTML

把 `carry.js` 存到 `overshoot/`，旁邊放這個 `index.html`：

```html
<!doctype html>
<html lang="zh-Hant-TW">
<meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600&family=Noto+Sans+TC:wght@600&display=swap">
<div id="stage" style="height: 480px"></div>
<script type="module">
  import { carry } from './overshoot/carry.js';
  carry('#stage', { to: 2680000, decimals: 0, prefix: '$', font: '600 "Barlow Condensed", "Noto Sans TC", sans-serif' });
</script>
</html>
```

用本機伺服器開（在資料夾裡執行 `npx serve`，或 VS Code 的 Live Server）。直接點兩下檔案，瀏覽器會擋下 `import`，畫面是空白的。

### 2. 原生 JS

```js
import { ambiform } from './overshoot/ambiform.js';

const piece = ambiform('#stage', { front: '光影', side: '時間', trigger: 'manual' });
button.onclick = () => piece.replay();
piece.on('end', () => console.log(piece.duration));
piece.set({ side: '如梭', paint: '#1f6f78' });   // 原地更新
piece.destroy();                                 // 移除元素之前
```

- **高度**：作品填滿容器，請給容器 `height`。沒有高度，或只寫 `min-height` 時，會維持作品自己的比例。
- **字體**：`font` 是 `'900 "Noto Sans TC", sans-serif'` 這樣的寫法，不含字級。字體由頁面自己載入。
- **開始方式**：`trigger` 可以是 `visible`（預設，進入畫面）、`hover`、`click`、`manual`。
- **手勢**：可拖曳的作品會把手勢錄進時間軸。用捲動控制時間時請加 `interactive: false`。
- **捲動控制**：`piece.seek(進度 * piece.duration)`，完整寫法在 `examples/bare/index.html`。

### 3. React

複製 `<id>.ts` 與 `react.tsx`，需要 React 19。選項就是屬性，內容有變才更新，不會重新掛載。

```tsx
import { Overshoot } from './overshoot/react';
import { ambiform } from './overshoot/ambiform';

<Overshoot of={ambiform} front="光影" side="時間" style={{ height: 480 }} />
<Overshoot of={ambiform} play={open} style={{ height: 480 }} />
<Overshoot of={ambiform} time={progress * 6} style={{ height: 480 }} />
```

- `time`（秒）：時間交給捲動或滑桿。此時不能拖曳，也不會自己播放。
- `play`：`true` 從頭開始，之後是繼續；`false` 停住。系統開了「減少動態效果」時只顯示代表畫面。
- `exact`：配合 `time`，每次都以最高畫質畫完才返回，給逐格算圖用；捲動時不要開。
- `ref` 拿到作品本身；`onReady` 在字體與第一格就緒時呼叫；`useOvershoot` 是同一件事的 hook 版本。
- 檔案開頭有 `'use client'`，供 Next.js App Router 使用。請從 client component 傳入 `of`，因為它是函式。

### 4. 帶走原始碼資料夾

想長期維護、或一次用很多件，就複製 `src/core/` 加上需要的 `src/pieces/<id>/`，用 `import { carry } from './pieces/carry'`。這樣所有作品共用一份核心與同一個時鐘；單檔則是每個檔案各帶一份核心（gzip 後每件約 25–60 KB）。

## 改節奏：score

每件作品的時間都是資料，不寫死在程式裡：

```js
piece.score
// { tracks: { drop: { label: '落下', each: 0.14, keys: [{ t: 0.12, v: 1, e: [0.33, 0, 0.67, 0.33] }, …] }, … },
//   hold: 6.47, end: 7.82, marks: [{ t: 0.66, label: '落地' }] }
```

| 欄位 | 意思 |
| --- | --- |
| `keys` | 關鍵影格。`t` 秒，`v` 值，`e` 是從這一格走到下一格的曲線 |
| `e` | `[x1, y1, x2, y2]` 貝茲曲線（y 可以超出 0–1）、`{ spring: [擺動次數, 阻尼 0–1] }`、`'linear'`、`'hold'` 停住再跳 |
| `each` | 每個字（或每列、每層）比前一個晚多少秒 |
| `hold` / `end` | 進場結束的時間 / 含退場的總長 |

在展示台改過的曲線，「程式碼」分頁會自動寫成 `score`，貼上就得到同樣的節奏。只列出改過的軌道，其餘照舊；但一條軌道的 `keys` 要整組給：

```js
ambiform('#stage', {
  score: {
    tracks: {
      drop: { each: 0.2, keys: [{ t: 0.1, v: 1, e: [0.33, 0, 0.67, 0.33] }, { t: 0.9, v: 0 }] },
    },
  },
});
```

`score` 可以存成 JSON。有些作品的時間隨文字長度或其他選項變化，改過的軌道會固定在你給的秒數，換文字後記得再看一次。

## 輸出影片

**瀏覽器**：展示台的「匯出」分頁，直式、橫式、方形或自訂尺寸，24 / 30 / 60 fps。可以存影片（MP4 或 WebM，看瀏覽器有哪種編碼器）、PNG 序列（ZIP，保留透明）、單格 PNG。影片沒有透明，也沒有聲音。

**命令列**：需要 ffmpeg 和 Chromium。

```sh
export CHROME=/path/to/chrome        # 沒設定就用 playwright 自己裝的
node examples/video/render.mjs ambiform --out film.mp4 --size 1080x1920 --fps 60 \
  --opts '{"font":"900 \"OS Sans TC\", sans-serif"}' --css showroom/fonts/fonts.css
node examples/video/render.mjs slitscan --out title.mov --opts '{"ground":"transparent"}'
```

`.mp4` 是 H.264；`.mov` 是 ProRes 4444，帶透明，給 After Effects、Premiere、DaVinci Resolve；`.webm` 是帶透明的 VP9；`.png` 是單格。執行時不加參數會列出全部旗標。

自己寫流程的話，用 `piece.capture({ width, height, fps }, async (root, i, t) => { … })` 逐格取畫面。

## 做一件新作品

規格、品質標準與看圖的方法在 [docs/PIECES.md](docs/PIECES.md)。大致步驟：

1. `src/pieces/<id>/index.ts` 只匯出一個 `define({ … })`，名稱與資料夾相同。
2. `node tools/render.mjs <id> --frames 12` 輸出一張連續畫面，邊看邊改。
3. 寫 `showroom/src/entries/<id>.ts`，並把 id 加進 `showroom/src/registry.ts`。
4. 在 `tools/bundle.mjs` 的 `EXAMPLES` 放一個最能說明它的範例（省略時用預設文字）。
5. `node tools/verify.mjs <id>`，全部通過才算完成。

## 測試

```sh
npm run check     # 型別檢查；npm run bundle 另以新 Vite React 專案的嚴格設定檢查產生的單檔
npm run verify    # 在真的 Chromium 裡檢查每件作品與共用行為，結果寫入 docs/verify.json
node tools/verify.mjs carry --verbose
node tools/behave.mjs                  # 啟動、暫停、手勢、斷線恢復等共用行為
node tools/gpu.mjs                     # 沒有 WebGL2、斷線、編譯失敗時，建置好的展示間每一格都還要會動
node tools/film.mjs carry              # 重錄展示間的備用影片
```

`verify` 檢查：任意順序跳時間得到相同像素、反覆建立與銷毀不留下東西、暫停或離開畫面時不耗用影格、每個選項的兩端、空白與超長文字、減少動態效果、React StrictMode 與快速換屬性。它用小尺寸、低取樣畫面，只證明行為正確，不判斷好不好看。工具需要 Chromium，用環境變數 `CHROME` 指定執行檔。

## 建置與部署

```sh
npm run build                  # 輸出到 dist/
npx vite preview showroom      # 在本機看建置結果
```

`dist/` 是純靜態檔案，路徑都是相對的，放在子目錄也能用。

| 服務 | 設定 |
| --- | --- |
| Netlify、Vercel、Cloudflare Pages | 建置指令 `npm run build`，輸出資料夾 `dist`，框架選「無／Other」 |
| GitHub Pages | 把 [docs/deploy-pages.yml.example](docs/deploy-pages.yml.example) 複製成 `.github/workflows/deploy-pages.yml`，再到 Settings → Pages 把 Source 設為 GitHub Actions |

私人儲存庫要用 GitHub Pages，帳號方案必須支援；而且一般方案發佈出去的網站是公開的。

## 瀏覽器支援與限制

- 自動測試跑在 Linux 的無頭 Chromium，WebGL 由 CPU 模擬。Windows 的繪圖路徑（Direct3D 11 與微軟的著色器編譯器）用 Wine 裡的 Windows 版 Chromium 130 逐格比對過用到顯示卡的三十七件作品。**Safari、Firefox 與實體手機都還沒測過**，實際影格率也還沒在真的顯示卡上量過。
- 三十七件作品需要 WebGL2（「伸縮」「模組」「作圖」不用）。沒有、編譯失敗或顯示卡中途斷線時，同樣的字會改用 Canvas 2D 在同一個時鐘上繼續動，轉場則直接從一張換到另一張，`piece.failed` 為 `true`，`piece.why` 寫原因；斷線的會自己接回來，也可以呼叫 `piece.retry()`。
- `gpuReport()` 會列出瀏覽器、顯示卡型號和每件作品遇過的問題，回報錯誤時貼這一份。
- 瀏覽器限制同時存在的 WebGL 畫布數量，超過時最舊的會先斷線，再改用 2D 版本。一頁最好不超過八件；看不到的可以先 `destroy()`。
- 裝置跟不上時會自動降低解析度與取樣數，不改變節奏。`quality: 1` 可以固定最高畫質。
- 系統開了「減少動態效果」時，自動播放改為顯示代表畫面。直接呼叫 `piece.play()` 仍然會播。
- React 元件的 `exact` 是為 Remotion 之類的逐格算圖工具準備的，但還沒有實際接上測試。

## 授權

程式碼採 [MIT](LICENSE)。

`showroom/fonts/` 的字體是開源字體的子集，全部採 SIL Open Font License 1.1，名稱改為 `OS …`。來源、版本與改動列在 [showroom/fonts/LICENSES/README.md](showroom/fonts/LICENSES/README.md)；連同字體檔散布時，請一併附上對應的授權文字。複製出去的程式碼用的是 Google Fonts 上的原版字體名稱，不含字體檔。
