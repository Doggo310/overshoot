#!/usr/bin/env node
/*
 Any Overshoot piece to a video file, frame-exact, without a screen.

   node render.mjs <piece.js> [--out film.mp4]

     --out film.mp4        H.264, for the web and for editing
           film.mov        ProRes 4444 with alpha, for After Effects, Premiere, Resolve
           film.webm       VP9 with alpha, for browsers
           still.png       one frame, at --from
     --size 1920x1080      pixels
     --scale 1             lay out at size / scale, draw at size (2 = bigger type details, same pixels)
     --fps 30
     --from 0 --to 3.5     seconds; the whole piece when left out
     --opts '{"front":"光陰","side":"似箭"}'   the piece's options; --opts @file.json reads a file
     --no-exit             stop on the finished frame instead of playing the exit
     --css fonts.css       a stylesheet with @font-face rules (paths inside it stay relative to it)
     --bg '#fff'           colour behind a transparent piece in an .mp4
     --crf 16              quality for mp4 and webm, lower is better

 <piece.js> is one of the generated single files. A bare name is looked up in src-dist.
 Needs playwright-core, ffmpeg and a Chromium (CHROME=/path/to/chrome, or playwright's own).
*/
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values: a, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' }, size: { type: 'string', default: '1920x1080' }, scale: { type: 'string', default: '1' }, fps: { type: 'string', default: '30' },
    from: { type: 'string', default: '0' }, to: { type: 'string' }, opts: { type: 'string', default: '{}' }, 'no-exit': { type: 'boolean' },
    css: { type: 'string' }, bg: { type: 'string', default: '#ffffff' }, crf: { type: 'string', default: '16' }, help: { type: 'boolean' },
  },
});
const stop = (why) => { console.error(why); process.exit(1); };
if (!positionals[0] || a.help) stop((await readFile(fileURLToPath(import.meta.url), 'utf8')).split('/*')[1].split('*/')[0]);

const here = dirname(fileURLToPath(import.meta.url));
const given = positionals[0];
const source = given.endsWith('.js') ? resolve(given) : join(here, `../../showroom/public/src-dist/${given}.js`);
await access(source).catch(() => stop(`no such file: ${source}`));
const out = resolve(a.out ?? `${basename(source, '.js')}.mp4`);
const kind = extname(out).slice(1).toLowerCase();
const [width, height] = a.size.split('x').map(Number);
const [fps, scale] = [Number(a.fps), Number(a.scale)];
if (!(width > 0 && height > 0 && fps > 0 && scale > 0)) stop('--size, --fps and --scale must be positive numbers');
if (kind === 'mp4' && (width % 2 || height % 2)) stop('H.264 needs an even width and height');
if (width % scale || height % scale) stop('--size must be divisible by --scale');
const options = JSON.parse(a.opts.startsWith('@') ? await readFile(a.opts.slice(1), 'utf8') : a.opts);

// PNG in, so alpha arrives untouched whatever the target does with it.
const tag = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const to709 = 'scale=out_color_matrix=bt709:out_range=tv';
const codec = {
  mp4: ['-vf', `${to709},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', a.crf, ...tag, '-movflags', '+faststart'],
  mov: ['-vf', `${to709},format=yuva444p10le`, '-c:v', 'prores_ks', '-profile:v', '4444', '-vendor', 'apl0', '-alpha_bits', '16', ...tag],
  webm: ['-vf', `${to709},format=yuva420p`, '-c:v', 'libvpx-vp9', '-crf', a.crf, '-b:v', '0', '-row-mt', '1', '-auto-alt-ref', '0', ...tag],
  png: ['-frames:v', '1', '-update', '1'],
}[kind] ?? stop(`cannot write .${kind}; use .mp4, .mov, .webm or .png`);
const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', String(fps), '-i', '-', ...codec, out], { stdio: ['pipe', 'inherit', 'inherit'] });
const finished = new Promise((ok, no) => { ffmpeg.on('error', no); ffmpeg.on('close', (code) => (code ? no(new Error(`ffmpeg stopped with code ${code}`)) : ok())); });
finished.catch(() => {});
ffmpeg.stdin.on('error', () => {}); // reported through `finished`

/* A tiny server: the page, the piece, the fonts, and a place to post frames to. */
const css = a.css && resolve(a.css);
const html = `<!doctype html><meta charset="utf-8">${css ? `<link rel="stylesheet" href="/css/${basename(css)}">` : ''}
<style>html,body{margin:0;background:transparent}#stage{width:${width / scale}px;height:${height / scale}px}</style><div id="stage"></div>`;
let frames = 0;
let started = 0;
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (req.method === 'POST' && path === '/frame') {
      started ||= Date.now();
      for await (const part of req) if (!ffmpeg.stdin.write(part)) await Promise.race([once(ffmpeg.stdin, 'drain'), finished]);
      frames++;
      res.end();
    } else if (path === '/') res.writeHead(200, { 'content-type': 'text/html' }).end(html);
    else if (path === '/piece.js') res.writeHead(200, { 'content-type': 'text/javascript' }).end(await readFile(source));
    else if (css && path.startsWith('/css/')) res.writeHead(200, { 'content-type': path.endsWith('.css') ? 'text/css' : 'application/octet-stream' }).end(await readFile(join(dirname(css), normalize(path.slice(4)))));
    else res.writeHead(404).end();
  } catch (e) { res.writeHead(500).end(String(e.message)); }
}).listen(0, '127.0.0.1');
await once(server, 'listening');

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--font-render-hinting=none'],
});
try {
  const page = await browser.newPage({ viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale });
  page.setDefaultTimeout(0);
  const broken = new Promise((_, no) => page.on('pageerror', no));
  // Pieces that are live DOM have no canvas to read; a screenshot of the same frame does the job.
  await page.exposeFunction('photograph', async () => {
    started ||= Date.now();
    const png = await page.locator('#stage').screenshot({ omitBackground: true });
    ffmpeg.stdin.write(png);
    frames++;
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const film = page.evaluate(async ({ options, exit, from, to, width, height, fps, scale, bg }) => {
    const piece = Object.values(await import('/piece.js')).find((v) => v?.def)('#stage', { quality: 1, ...options, exit, loop: false, trigger: 'manual' });
    await piece.ready;
    await new Promise((r) => setTimeout(r, 300)); // let the piece's own first repaint pass, or it could land on frame one
    const flat = new OffscreenCanvas(width, height);
    const ctx = flat.getContext('2d');
    await piece.capture({ width: width / scale, height: height / scale, scale, fps, from, to }, async (root) => {
      const layers = [...root.querySelectorAll('canvas')];
      if (layers.length && root.querySelectorAll('*').length === layers.length) {
        ctx.clearRect(0, 0, width, height);
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height); }
        for (const c of layers) ctx.drawImage(c, 0, 0, width, height); // before any await: WebGL clears its canvas afterwards
        const answer = await fetch('/frame', { method: 'POST', body: await flat.convertToBlob({ type: 'image/png' }) });
        if (!answer.ok) throw new Error(await answer.text());
      } else {
        root.parentElement.style.visibility = 'visible';
        document.body.style.background = bg ?? 'transparent';
        await window.photograph();
      }
    });
    piece.destroy();
  }, { options, exit: !a['no-exit'], from: Number(a.from), to: kind === 'png' ? Number(a.from) + 1 / fps : a.to && Number(a.to), width, height, fps, scale, bg: kind === 'mp4' ? a.bg : null });
  const tick = setInterval(() => process.stderr.isTTY && process.stderr.write(`\r${frames} frames`), 500);
  await Promise.race([film, broken, finished.then(() => film)]).finally(() => clearInterval(tick));
  ffmpeg.stdin.end();
  await finished;
  console.log(`${out}  ${width}x${height}  ${frames} frames, ${(frames / fps).toFixed(2)} s  (${((Date.now() - started) / Math.max(1, frames)).toFixed(0)} ms per frame)`);
} catch (e) {
  ffmpeg.kill();
  stop(String(e.message ?? e));
} finally {
  await browser.close();
  server.close();
}
