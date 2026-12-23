#!/usr/bin/env node
// Relative cost while playing: ms per frame on this machine's CPU rasteriser at phone size. Only for comparing pieces.
import { serve, browser, bundlePiece, ROOT } from './lib.mjs';
import { readdir } from 'node:fs/promises';
const ids = process.argv.slice(2).length ? process.argv.slice(2) : (await readdir(`${ROOT}/src/pieces`));
const b = await browser();
for (const id of ids) {
  const js = await bundlePiece(id);
  const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><link rel=stylesheet href=/fonts/fonts.css><style>body{margin:0}#s{width:362px;height:240px}</style><div id=s></div><script src=/p.js></script>`], '/p.js': ['text/javascript', js] });
  const p = await b.newPage({ viewport: { width: 362, height: 240 }, deviceScaleFactor: 2 });
  p.setDefaultTimeout(120000);
  await p.goto(site.url);
  const r = await p.evaluate(async () => {
    const q = window.make('#s', { trigger: 'manual', loop: true, exit: true, quality: 0.7 });
    await q.ready;
    let n = 0, t0 = 0, worst = 0, last = 0;
    const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    q.on('tick', () => {
      const c = q.root.querySelector('canvas');
      if (c) { px.drawImage(c, 0, 0, 1, 1); px.getImageData(0, 0, 1, 1); } // wait for the raster
      const now = performance.now();
      if (last) worst = Math.max(worst, now - last);
      last = now; n++; if (!t0) t0 = now;
    });
    q.rate = 1; q.play();
    await new Promise((r) => setTimeout(r, 7000));
    return { ms: +((last - t0) / Math.max(1, n - 1)).toFixed(1), worst: +worst.toFixed(0), n };
  });
  console.log(id.padEnd(10), JSON.stringify(r));
  await p.close(); site.close();
}
await b.close();
