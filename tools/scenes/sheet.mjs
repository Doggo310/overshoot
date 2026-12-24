#!/usr/bin/env node
// Paints the scenes side by side. node tools/scenes/sheet.mjs [name,name] [--size 960x600] [--cell 480] [--cols 4] [--out file]
import { writeFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { ROOT, serve, browser } from '../lib.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const [W, H] = flag('size', '960x600').split('x').map(Number);
const cell = Number(flag('cell', 480));
const cols = Number(flag('cols', 4));
const out = flag('out', `${ROOT}/.render/scenes/${W}x${H}.png`);
const all = ['tear', 'miura', 'whip', 'burn', 'yank', 'shatter', 'halftone', 'leaf'].flatMap((n) => [`${n}-a`, `${n}-b`]);
const names = args[0] ? all.filter((n) => args[0].split(',').some((a) => n.startsWith(a))) : all;

const js = (await build({ stdin: { contents: "import './showroom/src/scenes'; import { mediaKit } from './src/core/media'; window.kit = mediaKit;", resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const ch = Math.round((cell * H) / W);
const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><meta charset=utf8><link rel=stylesheet href=/fonts/fonts.css><style>body{margin:8px;background:#777;display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:8px;width:max-content}canvas{width:${cell}px;height:${ch}px;display:block}</style><script src=/s.js></script>`], '/s.js': ['text/javascript', js] });
const b = await browser();
try {
  const page = await b.newPage({ viewport: { width: cols * (cell + 8) + 8, height: 600 } });
  page.on('console', (m) => console.log(m.text()));
  page.on('pageerror', (e) => console.log(e.message));
  await page.goto(site.url);
  await page.evaluate(async ({ names, W, H }) => {
    for (const n of names) {
      const kit = window.kit(() => {});
      let p = kit.get('from', `scene:${n}`, W, H, 1);
      if (p.wait) { await p.wait; p = kit.get('from', `scene:${n}`, W, H, 1); }
      document.body.append(p.canvas);
    }
  }, { names, W, H });
  await mkdir(`${ROOT}/.render/scenes`, { recursive: true });
  await writeFile(out, await page.screenshot({ fullPage: true }));
  console.log(out);
} finally { await b.close(); site.close(); }
