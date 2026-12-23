#!/usr/bin/env node
/*
 Look at a piece without a screen.

   node tools/render.mjs <id> [--out file.png] [--size 960x600] [--dpr 1] [--opts '{"text":"動靜"}']
        --frames 12            contact sheet, evenly spaced over the whole piece
        --at 0.4,0.8,1.2       contact sheet of exact times
        --from 1 --to 1.5 --frames 8   a slice
        --cols 4               columns in the sheet
        --cell 480             sheet cell width in px (frames are downscaled to it)
        --take '[[0.5,0.3,0.5,1],[0.9,0.7,0.4,1],[1.0,0.7,0.4,0]]'   a recorded gesture: [t, x, y, down]
        --check                seek determinism, option churn, 30x create/destroy, console errors
        --bench                ms per frame on this machine's software GL (only for comparing versions)
*/
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ROOT, serve, browser, bundlePiece } from './lib.mjs';

const args = process.argv.slice(2);
const id = args[0];
const opt = {};
for (let i = 1; i < args.length; i++) {
  if (!args[i].startsWith('--')) continue;
  const k = args[i].slice(2);
  opt[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}
const [W, H] = String(opt.size ?? '960x600').split('x').map(Number);
const dpr = Number(opt.dpr ?? 1);
const options = { trigger: 'manual', exit: true, quality: 1, ...JSON.parse(opt.opts ?? '{}') };
const out = resolve(String(opt.out ?? `${ROOT}/.render/${id}.png`));

const js = await bundlePiece(id);
const html = `<!doctype html><meta charset=utf8><html lang="zh-Hant-TW"><link rel=stylesheet href=/fonts/fonts.css><style>html,body{margin:0;background:#888}#s{width:${W}px;height:${H}px}</style><div id=s></div><script src=/piece.js></script>`;
const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', html], '/piece.js': ['text/javascript', js] });
const b = await browser();
let failed = false;
try {
  const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  page.setDefaultTimeout(600000);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message|favicon/.test(m.text())) { console.log('[console]', m.type(), m.text()); failed ||= m.type() === 'error'; } });
  page.on('pageerror', (e) => { console.log('[pageerror]', e.stack ?? e.message); failed = true; });
  await page.goto(site.url);
  const info = await page.evaluate(async ([options, take]) => {
    window.p = window.make('#s', options);
    await p.ready;
    if (take) p.loadTake(take.map(([t, x, y, d]) => ({ t, x, y, down: !!d, over: true })));
    return { duration: p.duration, hold: p.score.hold, end: p.score.end, units: p.units, tracks: Object.fromEntries(Object.entries(p.score.tracks).map(([k, t]) => [k, t.keys.length])) };
  }, [options, opt.take ? JSON.parse(opt.take) : null]);
  console.log(JSON.stringify(info));

  if (opt.check) {
    const r = await page.evaluate(async () => {
      const sum = async (t) => {
        const g = p.ghost(t);
        let s = '';
        for (const c of g.querySelectorAll('canvas')) {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          const h = await crypto.subtle.digest('SHA-1', d);
          s += [...new Uint8Array(h)].slice(0, 6).map((v) => v.toString(16).padStart(2, '0')).join('');
          c.remove();
        }
        return s + '|' + g.innerHTML.length + '|' + g.innerHTML.slice(0, 0);
      };
      const D = p.duration;
      const ts = [0.13, 0.37, 0.52, 0.81].map((f) => f * D);
      const a = [];
      for (const t of ts) a.push(await sum(t));
      const back = [];
      for (const t of [...ts].reverse()) back.unshift(await sum(t));
      const opts = p.options;
      p.destroy();
      window.p = window.make('#s', { ...opts });
      await p.ready;
      const again = [];
      for (const t of ts) again.push(await sum(t));
      const seekOk = JSON.stringify(a) === JSON.stringify(back);
      const remountOk = JSON.stringify(a) === JSON.stringify(again);
      p.destroy();
      const left = document.querySelector('#s').childElementCount;
      for (let i = 0; i < 30; i++) { const q = window.make('#s', { ...opts }); await new Promise((r) => setTimeout(r, 15)); q.destroy(); }
      // every numeric option at both ends, must not throw
      const q = window.make('#s', { ...opts });
      await q.ready;
      const bad = [];
      for (const [k, d] of Object.entries(window.make.def.params)) {
        const vals = d.kind === 'num' ? [d.min, d.max] : d.kind === 'flag' ? [true, false] : d.kind === 'pick' ? Object.keys(d.of) : d.kind === 'text' ? ['A', '你好，世界。Ågj 👨‍👩‍👧', ''] : [];
        for (const v of vals) { try { q.set({ [k]: v }); q.ghost(q.duration * 0.6); } catch (e) { bad.push(`${k}=${v}: ${e.message}`); } }
        q.set({ [k]: d.default });
      }
      q.destroy();
      return { seekOk, remountOk, left, bad, sums: a };
    });
    console.log(JSON.stringify(r, null, 1));
    failed ||= !r.seekOk || !r.remountOk || r.left > 0 || r.bad.length > 0;
  } else if (opt.bench) {
    const ms = await page.evaluate(() => {
      const D = p.duration;
      const out = [];
      const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      for (let i = 0; i < 8; i++) { const a = performance.now(); const g = p.ghost((D * (i + 0.5)) / 8); const c = g.querySelector('canvas'); if (c) { one.drawImage(c, 0, 0, 1, 1); one.getImageData(0, 0, 1, 1); } out.push(performance.now() - a); }
      return out.sort((x, y) => x - y)[4];
    });
    console.log(`median ${ms.toFixed(1)} ms/frame (software GL, includes read-back)`);
  } else {
    const from = Number(opt.from ?? 0);
    const to = Number(opt.to ?? info.duration);
    const n = Number(opt.frames ?? 12);
    const times = opt.at ? String(opt.at).split(',').map(Number) : Array.from({ length: n }, (_, i) => from + ((to - from) * (i + (n > 1 ? 0 : 0.5))) / Math.max(1, n - 1));
    const cols = Number(opt.cols ?? Math.min(4, times.length));
    const cw = Number(opt.cell ?? (times.length === 1 ? W * dpr : 480));
    const ch = Math.round((cw * H) / W);
    const rows = Math.ceil(times.length / cols);
    const shots = [];
    for (const t of times) {
      await page.evaluate((t) => new Promise((r) => { p.seek(t); requestAnimationFrame(() => requestAnimationFrame(r)); }), t);
      shots.push((await page.locator('#s').screenshot({ type: 'png', timeout: 600000 })).toString('base64'));
    }
    const sheet = await b.newPage({ viewport: { width: cols * (cw + 6) + 6, height: rows * (ch + 24) + 6 } });
    await sheet.setContent(`<style>body{margin:6px 0 0 6px;background:#777;font:12px monospace;color:#fff;display:grid;grid-template-columns:repeat(${cols},${cw}px);gap:0 6px}img{width:${cw}px;height:${ch}px;display:block}p{margin:0;height:24px;line-height:20px}</style>${shots.map((s, i) => `<div><img src="data:image/png;base64,${s}"><p>${times[i].toFixed(3)}s</p></div>`).join('')}`);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, await sheet.screenshot({ fullPage: true }));
    console.log(out);
  }
} finally {
  await b.close();
  site.close();
}
process.exit(failed ? 1 : 0);
