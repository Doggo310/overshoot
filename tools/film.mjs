#!/usr/bin/env node
/*
 Films of the pieces that need a graphics card, for the visitors who have none to spare.

   node tools/film.mjs <id> [...]     writes showroom/public/film/<id>.mp4
*/
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { ROOT, serve, browser } from './lib.mjs';

/** The shape each one has on a wide wall. */
const sizes = { ambiform: [640, 840], bokeh: [1120, 686], carry: [880, 548], mochi: [760, 770], slitscan: [640, 824], stitch: [960, 514] };
const FPS = 24;
await mkdir(`${ROOT}/showroom/public/film`, { recursive: true });
for (const id of process.argv.slice(2)) {
  const [w, h] = sizes[id];
  const js = (await build({ stdin: { contents: `import { entry } from './showroom/src/entries/${id}'; window.make = (el, o) => entry.create(el, { ...entry.options, ...o });`, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', write: false, target: 'es2022' })).outputFiles[0].text;
  const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><meta charset=utf8><html lang="zh-Hant-TW"><link rel=stylesheet href=/fonts/fonts.css><style>body{margin:0}</style><div id=s style="width:${w}px;height:${h}px"></div><script src=/p.js></script>`], '/p.js': ['text/javascript', js] });
  const b = await browser();
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.setDefaultTimeout(600000);
  const end = await p.goto(site.url).then(() => p.evaluate(async () => { window.q = make('#s', { trigger: 'manual', exit: true, quality: 0.7 }); await q.ready; await document.fonts.ready; return q.duration; }));
  const x = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-g', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${ROOT}/showroom/public/film/${id}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.ceil(end * FPS);
  let i = 0;
  await p.exposeFunction('take', async (d) => {
    if (!x.stdin.write(Buffer.from(d, 'base64'))) await new Promise((r) => x.stdin.once('drain', r));
    if (i++ % 40 === 0) console.log(id, i, '/', n, new Date().toISOString().slice(14, 19));
  });
  await p.evaluate(([width, height, fps]) => q.capture({ width, height, fps, draft: true, scale: 1 / Math.sqrt(0.7) }, async (root) => take(root.querySelector('canvas').toDataURL('image/jpeg', 0.95).slice(23))), [w, h, FPS]);
  x.stdin.end();
  await new Promise((r) => x.on('close', r));
  await b.close();
  site.close();
  console.log(id, 'done', end);
}
