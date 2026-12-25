# 還沒做完的兩類

這個分支接在 `main` 後面，只多了十六件的原始碼和這份說明。暫停時的樣子原樣存著，沒有收尾。

## UI 組件

`src/pieces/{flap,lever,tape,folio,digits,deck,shred,slip}`

- 第一輪完成版在提交 `b4d2d04`：八件都通過單件檢查，滑鼠、手指、鍵盤可操作。
- 這個分支上的是第二輪，改到一半：
  - `slip`（收據）現在過不了型別檢查，`index.ts` 用了還沒寫的 `fast`。
  - 其餘七件型別檢查會過，但改動沒有重測。
- 核心已經寫好：`src/core/control.ts`（值、真的表單控制項、`disabled`、`set`、`on('value')`）。

審稿點出、還沒全部處理的毛病：

- `flap` 翻牌：停住太久；用在網頁上時預設有一個紅色冒號一直亮著，紅游標在紅底上看不見。
- `lever` 撥桿：關閉時「ON」是黑底黑字，讀不到；螺帽和六角面太平。
- `slip` 收據：按鍵在同一格按下又放開會沒反應（`src/core/piece.ts` 放開時把還沒處理的按下丟掉了）；隱藏的按鈕也沒有 `click`，螢幕閱讀器撕不了；快速移動時看得到一階一階的殘影。
- `tape`、`folio`、`digits`、`deck`、`shred` 還沒審。

## 版面與滾動敘事

`src/pieces/{masthead,runaround,spread,split,contact,accord,walk,roll}`

八件都是第一輪草稿，畫得出來，型別檢查會過，但還沒調完節奏，也沒跑過 `tools/verify.mjs`。捲動用的核心是 `src/core/scroll.ts`（`scroll: true` 時由頁面捲動推進時間）。

## 接下去的步驟

1. 逐件看圖修完：`node tools/render.mjs <id> --frames 12`；組件另用 `node tools/live.mjs <id> --size 360x120 --do '["shot"]'` 實際操作。
2. 每件找沒參與的人審一輪，再修。
3. 組件的 entry 補上 `use`（「用用看」頁面的尺寸和按鈕），把 id 填進 `showroom/src/registry.ts`，在 `showroom/src/wall/compose.ts` 排版。
4. `node tools/film.mjs <id> <id>-phone` 錄備用影片，`node tools/verify.mjs`、`node tools/gpu.mjs`、`node tools/behave.mjs` 全部通過。
5. `tools/behave.mjs` 還沒有組件和捲動的測試，要補。
6. 更新 `README.md` 的表格，合併回 `main`。
