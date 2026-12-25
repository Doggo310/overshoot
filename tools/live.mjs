#!/usr/bin/env node
/*
 Operate a UI component the way a visitor does, in live mode, with a real browser, mouse, finger and keyboard.

   node tools/live.mjs <id> [--size 360x120] [--dpr 2] [--opts '{"value":40}'] [--out file.png] [--cols 4] [--touch]
        --do '["shot","tab","key ArrowRight","shot","drag 0.2,0.5 0.8,0.5 400","shot","set 70","wait 300","shot"]'

 Steps: shot · tab · key <name> · type <words> · tap x,y · down x,y · move x,y [ms] · up · drag x,y x,y ms · set <json> · opts <json> · wait ms
 Positions are fractions of the stage. Prints the value after every step, the `value` events, and whether the
 component draws anything while nobody touches it (it must not). The pictures go into one sheet.
*/
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { build } from 'esbuild';
import { ROOT, serve, browser } from './lib.mjs';

const args = process.argv.slice(2);
const id = args[0];
const opt = {};
for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const [W, H] = String(opt.size ?? '360x160').split('x').map(Number);
const out = resolve(String(opt.out ?? `${ROOT}/.render/${id}-live.png`));
const steps = JSON.parse(opt.do ?? '["shot","tab","shot"]');
const js = (await build({ stdin: { contents: `import { ${id} } from './src/pieces/${id}'; window.make = ${id};`, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', write: false, target: 'es2022' })).outputFiles[0].text;
const site = await serve(`${ROOT}/showroom`, {
  '/': ['text/html', `<!doctype html><meta charset=utf8><link rel=stylesheet href=/fonts/fonts.css><style>body{margin:0}</style><form id=f><div id=s style="width:${W}px;height:${H}px"></div></form><script src=/p.js></script>`],
  '/p.js': ['text/javascript', js],
});
const b = await browser();
let bad = false;
try {
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(opt.dpr ?? 2), hasTouch: !!opt.touch });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => { bad = true; console.log('[error]', e.message); });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|favicon/.test(m.text())) { console.log(`[${m.type()}]`, m.text()); bad ||= m.type() === 'error'; } });
  await page.goto(site.url);
  await page.evaluate(async (o) => {
    window.said = [];
    window.q = make('#s', { live: true, name: 'field', quality: 1, ...o });
    q.on('value', () => said.push(q.value));
    await q.ready;
  }, JSON.parse(opt.opts ?? '{}'));
  const cdp = opt.touch ? await page.context().newCDPSession(page) : null;
  let at = [0.5, 0.5];
  const xy = (s) => { const [x, y] = s.split(',').map(Number); return [x * W, y * H]; };
  const point = async (type, x, y) => {
    if (cdp) return cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] });
    if (type === 'move') return page.mouse.move(x, y);
    if (type === 'down') { await page.mouse.move(x, y); return page.mouse.down(); }
    return page.mouse.up();
  };
  const glide = async (to, ms) => {
    const n = Math.max(1, Math.round(ms / 16)), from = at;
    for (let i = 1; i <= n; i++) { const p = i / n, s = p * p * (3 - 2 * p); at = [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s]; await point('move', ...at); await page.waitForTimeout(10); }
  };
  const shots = [];
  for (const s of steps) {
    const [word, ...rest] = s.split(' ');
    const tail = s.slice(word.length + 1);
    if (word === 'shot') shots.push([tail || `#${shots.length + 1}`, (await page.screenshot({ type: 'png' })).toString('base64')]);
    else if (word === 'tab') await page.keyboard.press('Tab');
    else if (word === 'key') await page.keyboard.press(tail);
    else if (word === 'keydown') await page.keyboard.down(tail);
    else if (word === 'keyup') await page.keyboard.up(tail);
    else if (word === 'type') await page.keyboard.type(tail, { delay: 60 });
    else if (word === 'tap') { at = xy(rest[0]); await point('down', ...at); await point('up', ...at); }
    else if (word === 'down') { at = xy(rest[0]); await point('down', ...at); }
    else if (word === 'move') await glide(xy(rest[0]), Number(rest[1] ?? 200));
    else if (word === 'up') await point('up', ...at);
    else if (word === 'drag') { at = xy(rest[0]); await point('down', ...at); await glide(xy(rest[1]), Number(rest[2] ?? 300)); await point('up', ...at); }
    else if (word === 'set') await page.evaluate((v) => q.set({ value: v }), JSON.parse(tail));
    else if (word === 'opts') await page.evaluate((v) => q.set(v), JSON.parse(tail));
    else if (word === 'wait') await page.waitForTimeout(Number(rest[0]));
    else throw new Error(`no step "${word}"`);
    if (word !== 'shot') console.log(s.padEnd(34), 'value', JSON.stringify(await page.evaluate(() => q.value)));
  }
  await page.waitForFunction(() => !q.playing);
  const idle = await page.evaluate(async () => { let n = 0; const off = q.on('tick', () => n++); await new Promise((r) => setTimeout(r, 600)); off(); return n; });
  if (idle > 2) bad = true;
  console.log('events', JSON.stringify(await page.evaluate(() => said)), '| form', await page.evaluate(() => new URLSearchParams(new FormData(document.forms[0])).toString()), '| frames while idle', idle, idle > 2 ? 'TOO MANY' : 'ok');
  if (shots.length) {
    const cols = Number(opt.cols ?? Math.min(shots.length, W > H * 2 ? 2 : 4));
    const sheet = await b.newPage({ viewport: { width: cols * (W + 6), height: 100 }, deviceScaleFactor: Number(opt.dpr ?? 2) > 1 ? 1.5 : 1 });
    await sheet.setContent(`<style>body{margin:0;background:#777;font:11px monospace;color:#fff;display:grid;grid-template-columns:repeat(${cols},${W}px);gap:6px}img{width:${W}px;display:block}</style>${shots.map(([l, d]) => `<div><img src="data:image/png;base64,${d}">${l}</div>`).join('')}`);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, await sheet.screenshot({ fullPage: true }));
    console.log(out);
  }
} finally { await b.close(); site.close(); }
process.exit(bad ? 1 : 0);
