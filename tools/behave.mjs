#!/usr/bin/env node
// Behaviour of the shell every piece shares: start, stop, sizing, gestures, failure. Uses the cheapest piece.
import { serve, browser, bundlePiece, ROOT } from './lib.mjs';
const js = await bundlePiece('stretch');
const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><meta charset=utf8><style>body{margin:0}</style><body><script src=/p.js></script>`], '/p.js': ['text/javascript', js] });
const b = await browser();
const results = [];
const jobs = [];
const test = (...a) => jobs.push(a);
const run = async (name, fn, ctx = {}) => {
  const c = await b.newContext({ viewport: { width: 600, height: 500 }, ...ctx.context });
  const p = await c.newPage();
  if (ctx.init) await p.addInitScript(ctx.init);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site.url);
  await p.evaluate(() => {
    window.box = (css, html = '') => { const d = document.createElement('div'); d.style.cssText = css; d.innerHTML = html; document.body.append(d); return d; };
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  });
  let r;
  try { r = await fn(p, c); } catch (e) { r = String(e.message).slice(0, 200); }
  results.push([r === true && !errs.length ? 'ok  ' : 'FAIL', name, r === true ? errs.join() : JSON.stringify(r)]);
  await c.close();
};
test('manual play() starts at the top', (p) => p.evaluate(async () => {
    const q = make(box('height:300px'), { trigger: 'manual' }); await q.ready; const pose = q.time; q.play(); await wait(200); return (pose > 1 && q.time < 0.8 && q.playing) || [pose, q.time];
  }));
test('min-height, padding and existing content all give a stage', (p) => p.evaluate(async () => {
    const out = [box('min-height:300px'), box('padding:20px'), box('', '<p>載入中</p>'), box('height:90px')].map((d) => make(d));
    await wait(200); const h = out.map((q) => q.root.clientHeight); return (h[0] > 200 && h[1] > 200 && h[2] > 200 && h[3] === 90) || h;
  }));
test('pause() after ready holds; set trigger starts', (p) => p.evaluate(async () => {
    const q = make(box('height:300px')); await q.ready; q.pause(); const t = q.time; await wait(500); const a = q.playing || q.time !== t;
    const m = make(box('height:100px'), { trigger: 'manual' }); await m.ready; m.set({ trigger: 'visible' }); await wait(300); return (!a && m.playing) || [q.time, m.playing];
  }));
test('loop survives a tap; replay drops the take', async (p) => {
    await p.evaluate(async () => { window.q = make(box('height:300px'), { loop: true, exit: true, rest: 0.1, speed: 3 }); await q.ready; await wait(200); });
    await p.mouse.click(200, 150);
    return p.evaluate(async () => { const taken = q.taken; let loops = 0; q.on('loop', () => loops++); for (let i = 0; i < 40 && !loops; i++) await wait(400); return (taken && loops > 0 && !q.taken && q.playing) || [taken, loops, q.taken, q.time, q.duration]; });
  });
test('interactive: false ignores the pointer', async (p) => {
    await p.evaluate(async () => { window.q = make(box('height:300px'), { trigger: 'manual', interactive: false }); await q.ready; });
    await p.mouse.click(200, 150);
    return p.evaluate(async () => { await wait(100); return (!q.taken && !q.playing) || [q.taken, q.playing]; });
  });
test('a vertical swipe scrolls and leaves the piece alone; a sideways one grabs it', async (p, c) => {
    await p.evaluate(async () => { document.body.style.height = '2000px'; window.q = make(box('height:300px'), { trigger: 'manual' }); await q.ready; });
    const cdp = await c.newCDPSession(p);
    const swipe = async (dx, dy, y = 200) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300 + (dx * i) / 8, y: y + (dy * i) / 8 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(4, -120);
    const a = await p.evaluate(async () => { await wait(100); return [q.taken, scrollY]; });
    await swipe(120, 4, 60);
    const d = await p.evaluate(async () => { await wait(100); return q.taken; });
    return (!a[0] && a[1] > 20 && d) || [a, d];
  }, { context: { hasTouch: true, isMobile: true } });
test('a steady 30 fps keeps its resolution', (p) => p.evaluate(async () => {
    const q = make(box('height:200px'), { loop: true, exit: true }); await q.ready; const c = q.root.querySelector('canvas'); await wait(300); const a = c.width; await wait(9000); return c.width >= a || [a, c.width];
  }), { init: () => { let last = 0; window.requestAnimationFrame = (fn) => { const now = performance.now(); const at = Math.max(last + 33.3, now); last = at; return setTimeout(() => fn(performance.now()), at - now); }; window.cancelAnimationFrame = clearTimeout; } });
test('a throwing callback does not stop the clock', (p) => p.evaluate(async () => {
    window.reportError = () => {}; const q = make(box('height:200px')); let n = 0; q.on('tick', () => { n++; throw new Error('x'); }); await q.ready; await wait(500); return n > 5 || n;
  }));
test('a font that arrives late is used', (p) => p.evaluate(async () => {
    const q = make(box('height:200px'), { trigger: 'manual', font: '400 "OS Lubrifont", serif' }); await q.ready; let n = 0; q.on('change', () => n++);
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/fonts/fonts.css'; document.head.append(l); await new Promise((r) => (l.onload = r));
    await document.fonts.load('400 40px "OS Lubrifont"', '寸土'); await wait(500); return n > 0 || n;
  }));
test('two captures queue and restore the stage', (p) => p.evaluate(async () => {
    const d = box(''); const q = make(d, { trigger: 'manual' }); await q.ready; const h = d.offsetHeight; let live = 0, both = false;
    const each = async () => { live++; both ||= live > 1; await wait(20); live--; };
    await Promise.all([q.capture({ width: 200, height: 100, fps: 10, to: 0.3 }, each), q.capture({ width: 100, height: 100, fps: 10, to: 0.3 }, each)]);
    return (!both && q.root.style.position === 'relative' && d.offsetHeight === h) || [both, q.root.style.cssText, h, d.offsetHeight];
  }));
test('unknown options warn, numbers in strings work', (p) => p.evaluate(async () => {
    const w = []; console.warn = (m) => w.push(m); const q = make(box('height:200px'), { befor: 1, bpm: '90' }); return (w.length === 1 && q.options.bpm === 90) || [w, q.options.bpm];
  }));
test('seek(t, true) draws before it returns', (p) => p.evaluate(async () => {
    const q = make(box('height:200px'), { trigger: 'manual' }); await q.ready; const c = q.root.querySelector('canvas'); const g = () => c.toDataURL().length; q.seek(0, true); const a = g(); q.seek(3, true); return g() !== a || a;
  }));
const gl = await bundlePiece('slitscan');
test('without WebGL2 the text is shown instead', async (p) => {
  await p.addScriptTag({ content: gl });
  return p.evaluate(async () => { console.warn = () => {}; HTMLCanvasElement.prototype.getContext = ((o) => function (k, ...a) { return k === 'webgl2' ? null : o.call(this, k, ...a); })(HTMLCanvasElement.prototype.getContext); const q = make(box('height:200px')); await q.ready; q.play(); q.set({ size: 1 }); q.destroy(); const r = make(box('height:200px')); await r.ready; return (r.failed && r.root.firstElementChild.offsetHeight > 100) || [r.failed]; });
});
await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await run(...jobs.shift()); }));
for (const r of results) console.log(...r);
await b.close(); site.close();
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
