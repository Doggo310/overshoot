#!/usr/bin/env node
// Behaviour of the shell every piece shares: start, stop, sizing, gestures, failure, and the React wrapper.
// Uses the cheapest piece. `--only word` runs the tests whose name contains the word.
import { build } from 'esbuild';
import { serve, browser, bundlePiece, ROOT } from './lib.mjs';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const js = await bundlePiece('stretch');
const site = await serve(`${ROOT}/showroom`, { '/': ['text/html', `<!doctype html><meta charset=utf8><style>body{margin:0}</style><body><script src=/p.js></script>`], '/p.js': ['text/javascript', js] });
const b = await browser();
const results = [];
const jobs = [];
const test = (...a) => { if (a[0].includes(only)) jobs.push(a); };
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
test('in a grid it is as wide as the page, not as its height asks for', (p) => p.evaluate(async () => {
    const d = box('display:grid', '<section><div style="height:450px"></div></section>'); document.body.style.width = '300px'; const q = make(d.querySelector('div')); await wait(200); return q.root.clientWidth === 300 || q.root.clientWidth;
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
    const q = make(box('height:200px'), { loop: true, exit: true }); await q.ready; const c = q.root.querySelector('canvas'); await wait(300); const a = c.width; await wait(5000); let top = 0; for (let i = 0; i < 40; i++) { await wait(100); top = Math.max(top, c.width); } /* it may try a step down, but must come back */ return top >= a || [a, top];
  }), { init: () => { let last = 0; window.requestAnimationFrame = (fn) => { const now = performance.now(); const at = Math.max(last + 33.3, now); last = at; return setTimeout(() => fn(performance.now()), at - now); }; window.cancelAnimationFrame = clearTimeout; } });
test('a throwing callback does not stop the clock', (p) => p.evaluate(async () => {
    window.reportError = () => {}; const q = make(box('height:200px')); let n = 0; q.on('tick', () => { n++; throw new Error('x'); }); await q.ready; for (let i = 0; i < 40 && n < 6; i++) await wait(100); return n > 5 || n;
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
const crank = await bundlePiece('carry');
test('carry: a finger can turn the wheel up and down', async (p, c) => {
  await p.addScriptTag({ content: crank });
  const [x, y] = await p.evaluate(async () => { window.q = make(box('height:300px'), { trigger: 'manual', quality: 0.2 }); await q.ready; await wait(300); const r = [...q.root.querySelectorAll('div')].find((d) => d.style.touchAction === 'none').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  const cdp = await c.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return p.evaluate(async () => { await wait(100); return q.taken || 'neither turned nor scrolled'; });
}, { context: { hasTouch: true, isMobile: true } });
const gl = await bundlePiece('slitscan');
test('without WebGL2 a stand-in moves on the same clock', async (p) => {
  await p.addScriptTag({ content: gl });
  return p.evaluate(async () => { console.warn = () => {}; HTMLCanvasElement.prototype.getContext = ((o) => function (k, ...a) { return k === 'webgl2' ? null : o.call(this, k, ...a); })(HTMLCanvasElement.prototype.getContext); const q = make(box('height:200px')); await q.ready; q.play(); q.set({ size: 1 }); q.destroy(); const r = make(box('height:200px'), { trigger: 'manual' }); await r.ready; const c = r.root.querySelector('canvas'); const g = (t) => { r.seek(t, true); return c.toDataURL(); }; const a = g(0.3), b = g(1.5), d = g(0.3); return (r.failed && !!r.why && a !== b && a === d) || [r.failed, r.why, a !== b, a === d]; });
});

test('a lost context comes back by itself', async (p) => {
  await p.addScriptTag({ content: gl });
  return p.evaluate(async () => {
    console.warn = () => {}; const q = make(box('height:200px'), { loop: true, exit: true }); await q.ready; const first = q.root.querySelector('canvas');
    let fell = 0, rose = 0; q.on('fail', () => fell++); q.on('recover', () => rose++);
    first.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); await wait(150);
    const between = q.failed && !!q.root.querySelector('canvas') && q.root.querySelector('canvas') !== first; for (let i = 0; i < 60 && q.failed; i++) await wait(100); const t = q.time; await wait(500);
    return (between && fell === 1 && rose === 1 && !q.failed && q.time !== t) || [between, fell, rose, q.why, q.time - t];
  });
});
test('a driver that refuses to draw is noticed and left alone', async (p) => {
  await p.addScriptTag({ content: gl });
  return p.evaluate(async () => {
    console.warn = () => {}; let draws = 0; const G = WebGL2RenderingContext.prototype; const d = G.drawArrays; G.drawArrays = function (...a) { draws++; return d.apply(this, a); }; let e = 0; G.getError = () => (e++ % 2 ? 0 : 1282);
    const q = make(box('height:200px'), { loop: true, exit: true }); await q.ready; await wait(300); const n = draws; await wait(600); return (q.failed && /INVALID_OPERATION/.test(q.why) && draws === n) || [q.failed, q.why, n, draws];
  });
});

/* ---- the React wrapper, in StrictMode, with React's development build ---- */
const react = (await build({
  stdin: {
    contents: `import { createElement as h, StrictMode } from 'react'; import { createRoot } from 'react-dom/client'; import { flushSync } from 'react-dom';
      import { Overshoot } from './src/react'; import { stretch } from './src/pieces/stretch';
      window.stretchDef = stretch.def.params; window.live = 0; // every instance that exists right now
      const of = Object.assign((el, o) => { const p = stretch(el, o); live++; const end = p.destroy; p.destroy = () => { live--; end(); }; return p; }, { def: stretch.def });
      window.mount = (el) => { const root = createRoot(el); return { show: (props) => flushSync(() => root.render(h(StrictMode, null, h(Overshoot, { of, style: { height: 200 }, ...props })))), end: () => root.unmount() }; };`,
    resolveDir: ROOT, loader: 'ts',
  },
  bundle: true, format: 'iife', write: false, target: 'es2022', define: { 'process.env.NODE_ENV': '"development"' },
})).outputFiles[0].text;
const reactTest = (name, fn, ctx) => test(`React: ${name}`, async (p) => { await p.addScriptTag({ content: react }); return fn(p); }, ctx);
reactTest('StrictMode keeps one instance, plays it, says ready once, leaves nothing', (p) => p.evaluate(async () => {
  const d = box(''); const m = mount(d); const ref = { current: null }; let n = 0;
  m.show({ ref, play: true, text: 'A', onReady: () => n++ }); for (let i = 0; i < 40 && !(ref.current?.time > 0); i++) await wait(100);
  const p = ref.current; const ok = live === 1 && p?.playing && p.time > 0 && d.querySelectorAll('[data-overshoot]').length === 1 && n === 1;
  m.end(); await wait(50); return (ok && live === 0 && ref.current === null && !d.querySelector('[data-overshoot]')) || [live, p?.playing, p?.time, n, ref.current === null];
}));
reactTest('time driven by scrolling follows, never plays, ignores a tap', async (p) => {
  await p.evaluate(async () => {
    const d = box('position:sticky;top:0'); document.body.style.height = '3000px'; window.ref = { current: null }; const m = mount(d);
    window.follow = () => m.show({ ref, time: (scrollY / 2000) * 3, text: 'A' }); follow(); addEventListener('scroll', follow); await wait(200); window.first = ref.current;
    for (let y = 0; y <= 1500; y += 50) { scrollTo(0, y); await wait(16); }
    await wait(250);
  });
  await p.mouse.click(300, 100);
  return p.evaluate(async () => { await wait(150); const q = ref.current; return (Math.abs(q.time - 2.25) < 0.01 && !q.playing && !q.taken && q === first) || [q.time, q.playing, q.taken, q === first]; });
});
reactTest('exact time is drawn before the render is done', (p) => p.evaluate(async () => {
  const d = box(''); const m = mount(d); const ref = { current: null }; const at = (time) => { m.show({ ref, exact: true, text: 'A', time }); return d.querySelector('canvas').toDataURL(); };
  at(0); await ref.current.ready; const a = at(0.4); const b = at(1.7); return (a !== b && at(0.4) === a) || 'same picture, or not repeatable';
}));
reactTest('rapid changes of options and play end where the last render says', (p) => p.evaluate(async () => {
  const d = box(''); const m = mount(d); const ref = { current: null };
  for (let i = 0; i < 40; i++) { m.show({ ref, play: i % 3 !== 0, text: 'A' + i, ...(i % 7 === 0 ? { bpm: 90 } : {}), score: { hold: 3 + (i % 2) } }); if (i % 5 === 0) await wait(20); }
  m.show({ ref, play: false, text: '終', score: { hold: 3 } }); await wait(300);
  const q = ref.current; const t = q.time; await wait(200); const held = !q.playing && q.time === t; const kept = q;
  m.show({ ref, play: true, text: '終', score: { hold: 3 } }); await wait(400);
  return (live === 1 && held && q.playing && ref.current === kept && q.options.text === '終' && q.options.bpm === stretchDef.bpm.default && q.score.hold === 3) || [live, held, q.playing, q.options.text, q.options.bpm, q.score.hold];
}));
reactTest('play shows the poster under reduced motion', (p) => p.evaluate(async () => {
  const ref = { current: null }; const m = mount(box('')); m.show({ ref, play: true, text: 'A' }); await wait(500);
  const q = ref.current; const a = [q.playing, q.time, q.score.hold]; m.show({ ref, play: false, text: 'A' }); await wait(100);
  return (!a[0] && a[1] > 1 && !q.playing && q.time === a[1]) || [a, q.time];
}), { context: { reducedMotion: 'reduce' } });
reactTest('far below the fold nothing is built, even with onReady', (p) => p.evaluate(async () => {
  box('height:4000px'); const d = box(''); mount(d).show({ text: 'A', onReady() {} }); await wait(400); const early = d.querySelector('canvas'); d.scrollIntoView(); await wait(500); return (!early && !!d.querySelector('canvas')) || [!!early];
}));

await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await run(...jobs.shift()); }));
for (const r of results) console.log(...r);
await b.close(); site.close();
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
