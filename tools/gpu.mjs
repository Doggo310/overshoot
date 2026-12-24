#!/usr/bin/env node
/*
 What happens when the graphics card lets the showroom down. Every case must end with eight tiles that move, drawn by the card, from film or in 2D.
 On this machine's software GL the wall sends most pieces to film by itself, so few stay live.

   node tools/gpu.mjs [case ...]     cases: refused lost crash shader draw flaky
   WALL=transitions node tools/gpu.mjs     another category's wall
*/
import { serve, browser, ROOT } from './lib.mjs';
const cases = {
  /** No WebGL2 at all. */
  refused: { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : g.call(this, k, ...a); }; }, live: 1 },
  /** Every context is lost once, as after a driver reset. */
  lost: { init: () => { window.all = []; const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = g.call(this, k, ...a); if (k === 'webgl2' && c && !all.includes(c)) all.push(c); return c; }; }, hit: () => all.slice().forEach((c) => c.getExtension('WEBGL_lose_context')?.loseContext()), live: 1 },
  /** The browser's graphics process dies. The browser may refuse new contexts to the page for a while. */
  crash: { kill: true, live: 1 },
  /** The driver cannot compile. */
  shader: { init: () => { const f = WebGL2RenderingContext.prototype.getProgramParameter; WebGL2RenderingContext.prototype.getProgramParameter = function (p, e) { return e === this.LINK_STATUS ? false : f.call(this, p, e); }; }, live: 1 },
  /** The driver compiles, then refuses to draw. This is what Direct3D did to two pieces. */
  draw: { init: () => { window.asked = 0; WebGL2RenderingContext.prototype.getError = function () { asked++; return asked % 2 ? 1282 : 0; }; }, live: 1 },
  /** No context at first, then there is one. */
  flaky: { init: () => { const t = performance.now(); const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' && performance.now() - t < 6000 ? null : g.call(this, k, ...a); }; }, live: 1 },
};
const only = process.argv.slice(2);
const site = await serve(`${ROOT}/dist`);
let bad = 0;
await Promise.all(Object.entries(cases).filter(([n]) => !only.length || only.includes(n)).map(async ([name, c]) => {
  const b = await browser();
  const x = await b.newContext({ viewport: { width: 1200, height: process.env.WALL ? 3400 : 2560 }, deviceScaleFactor: 0.5 });
  // One window tall enough for the whole wall: all eight pieces ask for the card at once.
  const p = await x.newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  if (c.init) await p.addInitScript(c.init);
  await p.goto(site.url + (process.env.WALL ? `#${process.env.WALL}` : ''));
  await p.waitForTimeout(12000);
  if (c.hit) await p.evaluate(c.hit);
  if (c.kill) await (await b.newBrowserCDPSession()).send('Browser.crashGpuProcess');
  await p.waitForTimeout(12000);
  // Pictures of the page, taken from outside: what a visitor sees, whoever drew it.
  const eye = await x.newPage();
  const shots = [];
  for (let i = 0; i < 9; i++) { shots.push((await p.screenshot({ type: 'jpeg', quality: 90 })).toString('base64')); await p.waitForTimeout(650); }
  const tiles = await p.evaluate(() => [...document.querySelectorAll('.print')].map((el) => { const r = el.querySelector('.window').getBoundingClientRect(); return { id: el.dataset.piece, by: el.querySelector('.reel.on') ? 'film' : 'live', r: [r.x / 2, r.y / 2, r.width / 2, Math.min(r.height, innerHeight - 96 - r.y) / 2] }; }));
  const out = await eye.evaluate(async ([shots, tiles]) => {
    const pics = await Promise.all(shots.map(async (s) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${s}`)).blob())));
    return tiles.map(({ id, by, r }) => {
      const data = pics.map((p) => { const c = new OffscreenCanvas(64, 48); const g = c.getContext('2d'); g.drawImage(p, ...r, 0, 0, 64, 48); return g.getImageData(0, 0, 64, 48).data; });
      let moves = 0; for (let k = 1; k < data.length; k++) { let s = 0; data[k].forEach((v, j) => { s += Math.abs(v - data[k - 1][j]); }); moves = Math.max(moves, s / data[k].length); }
      const white = data.every((d) => d.reduce((s, v) => s + (v > 250), 0) / d.length > 0.97);
      return { id, by, moves: +moves.toFixed(2), ok: moves > 0.12 && !white };
    });
  }, [shots, tiles]);
  await p.getByRole('button', { name: '顯示卡狀態' }).click();
  const report = await p.locator('.health-sheet pre').textContent();
  await p.screenshot({ path: `${ROOT}/.render/gpu-${name}.png` });
  const live = +/live\s+(\d)/.exec(report)[1];
  const fine = out.every((t) => t.ok) && live >= (process.env.WALL ? 0 : c.live) && !errs.length;
  if (!fine) bad++;
  console.log(`${fine ? 'ok  ' : 'FAIL'} ${name}: ${live}/8 live; ${out.map((t) => `${t.id} ${t.by} ${t.moves}${t.ok ? '' : ' !!'}`).join(', ')}${errs.length ? ` errors: ${errs.slice(0, 3).join(' | ')}` : ''}`);
  if (!fine || process.env.SHOW) console.log(report.split('\n').slice(0, 24).join('\n'));
  await b.close();
}));
site.close();
process.exit(bad ? 1 : 0);
