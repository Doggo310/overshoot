#!/usr/bin/env node
/*
 Films of the pieces that need a graphics card, for the visitors who have none to spare.

   node tools/film.mjs <id> [...]     writes showroom/public/film/<id>.mp4
   node tools/film.mjs <id>-phone     the same piece in the shape it has on a phone, where its entry names one
*/
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { ROOT, serve, browser } from './lib.mjs';

const FPS = 24;
await mkdir(`${ROOT}/showroom/public/film`, { recursive: true });
for (const name of process.argv.slice(2)) {
  const [id, phone] = name.split('-');
  // The shape it is filmed in is close to the one it has on a wide wall; its showroom entry says which.
  const [w, h] = JSON.parse(`[${(phone ? /phone: \[([^\]]+)\]/ : /gpu: \{ film: \[([^\]]+)\]/).exec(await readFile(`${ROOT}/showroom/src/entries/${id}.ts`, 'utf8'))[1]}]`);
  const js = (await build({ stdin: { contents: `import { entry } from './showroom/src/entries/${id}'; window.make = (el, o) => entry.create(el, { ...entry.options, ...o });`, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', write: false, target: 'es2022' })).outputFiles[0].text;
  const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><meta charset=utf8><html lang="zh-Hant-TW"><link rel=stylesheet href=/fonts/fonts.css><style>body{margin:0}</style><div id=s style="width:${w}px;height:${h}px"></div><script src=/p.js></script>`], '/p.js': ['text/javascript', js] });
  const b = await browser();
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.setDefaultTimeout(600000);
  const end = await p.goto(site.url).then(() => p.evaluate(async () => { window.q = make('#s', { trigger: 'manual', exit: true, quality: 0.7 }); await q.ready; await document.fonts.ready; return q.duration; }));
  const x = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-g', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${ROOT}/showroom/public/film/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.ceil(end * FPS);
  let i = 0;
  await p.exposeFunction('take', async (d) => {
    if (!x.stdin.write(Buffer.from(d, 'base64'))) await new Promise((r) => x.stdin.once('drain', r));
    if (i++ % 40 === 0) console.log(name, i, '/', n, new Date().toISOString().slice(14, 19));
  });
  await p.evaluate(([width, height, fps]) => q.capture({ width, height, fps, draft: true, scale: 1 / Math.sqrt(0.7) }, async (root) => take(root.querySelector('canvas').toDataURL('image/jpeg', 0.95).slice(23))), [w, h, FPS]);
  x.stdin.end();
  await new Promise((r) => x.on('close', r));
  await b.close();
  site.close();
  console.log(name, 'done', end);
}
