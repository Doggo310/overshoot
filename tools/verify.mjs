#!/usr/bin/env node
/*
 The promises in docs/PIECES.md, checked on the generated single files (what people really copy).

   node tools/verify.mjs [ids…]     every piece when no id is given; prints a table, writes docs/verify.json
     --size 96x60                   stage used for the picture checks
     --verbose                      list the notes under the table, not only the failures
     --no-behave                    leave out tools/behave.mjs (it also stays out when ids are given)
   TRACE=1 prints the time of every step. OS_SLOTS=n sets how many browsers run at once (default 3).

 What is checked, per piece:
   seek      the same time gives the same pixels in any order, and again in a new instance:
             5 times as drawn while playing, 2 at full quality as drawn when paused or exported
   idle      no animation frames while paused, at the end, off screen, or after destroy
   poster    prefers-reduced-motion shows a still, non-blank frame, and say() says something
   options   both ends of every range, odd stage sizes: no error; does the option change the picture?
             An option that seems to do nothing gets a second look on a larger stage at full quality.
   text      empty, one glyph, 30 glyphs, emoji family, Latin, mixed: no error, something visible
   leaks     50 × create → play → destroy (20 or more for pieces that are slow to build; the table says
             how many): listeners, observers, canvases, WebGL contexts, animation frames
   script    JavaScript time of draw() with the CPU slowed 4×. Rasterising is NOT in this number: the
             GPU here is software, so its cost says nothing about a real device.

 To keep this to about a minute, pictures are small and drawn with few samples (quality 0.2), except where
 it says full quality. So this proves behaviour, not beauty: look at the pieces with tools/render.mjs.
*/
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, browser, serve } from './lib.mjs';
import { bundle } from './bundle.mjs';

const args = process.argv.slice(2);
const sizeArg = args.includes('--size') ? args.splice(args.indexOf('--size'), 2)[1] : '96x60';
const verbose = args.includes('--verbose');
const named = args.filter((a) => !a.startsWith('--'));
const [W, H] = sizeArg.split('x').map(Number);
const t0 = Date.now();

const dist = await mkdtemp(join(tmpdir(), 'overshoot-verify-'));
const { errors: bundleErrors } = await bundle(named, { check: false, out: dist, examples: false, log() {} });
const ids = (await readdir(dist)).filter((f) => f.endsWith('.js') && f !== 'react.js').map((f) => f.slice(0, -3)).sort();
// Runs beside the pieces, in a browser of its own.
const behave = named.length || args.includes('--no-behave') ? null : new Promise((r) => execFile(process.execPath, [join(ROOT, 'tools/behave.mjs')], (error, out) => r({ bad: !!error, lines: out.trim().split('\n') })));
if (!ids.length) { console.error(['nothing to verify', ...bundleErrors].join('\n')); process.exit(1); }

/* ------------------------------------------------------------------ runs in the page, before anything else */
function instrument() {
  const live = { raf: 0, listeners: new Set(), observers: new Map(), canvases: [], contexts: [], intervals: new Set() };
  window.__live = live;
  window.__errors = [];
  window.__at = '';
  const oops = (e) => __errors.push(`${__at ? `${__at}: ` : ''}${e?.message ?? e} ${/at (\S+ )?/.exec(e?.stack?.split('\n')[1] ?? '')?.[0] ?? ''}`.trim());
  window.addEventListener('error', (e) => oops(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => oops(e.reason));
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (fn) => { live.raf++; return raf.call(window, fn); };
  window.__raf = raf.bind(window);
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  const flat = (o) => (typeof o === 'object' ? !!o?.capture : !!o);
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (fn && !o?.once && !(o?.signal)) live.listeners.add({ on: new WeakRef(this ?? window), type, fn: new WeakRef(fn), capture: flat(o) }); // weak, or the census itself would leak
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    for (const l of live.listeners) if (l.on.deref() === (this ?? window) && l.type === type && l.fn.deref() === fn && l.capture === flat(o)) live.listeners.delete(l);
    return remove.call(this, type, fn, o);
  };
  for (const name of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver']) {
    const Real = window[name];
    window[name] = class extends Real {
      observe(...a) { live.observers.set(this, name); return super.observe(...a); }
      disconnect() { live.observers.delete(this); return super.disconnect(); }
    };
  }
  const make = Document.prototype.createElement;
  Document.prototype.createElement = function (...a) {
    const e = make.apply(this, a);
    if (e instanceof HTMLCanvasElement) live.canvases.push(new WeakRef(e));
    return e;
  };
  for (const C of [HTMLCanvasElement, window.OffscreenCanvas].filter(Boolean)) {
    const get = C.prototype.getContext;
    C.prototype.getContext = function (type, ...a) {
      const c = get.call(this, type, ...a);
      if (c && /webgl/.test(type) && !live.contexts.some((r) => r.deref() === c)) live.contexts.push(new WeakRef(c));
      return c;
    };
  }
  const every = window.setInterval;
  const never = window.clearInterval;
  window.setInterval = (...a) => { const i = every(...a); live.intervals.add(i); return i; };
  window.clearInterval = (i) => { live.intervals.delete(i); never(i); };
  window.__census = () => ({
    // Listeners on a detached element go away with the element; the ones that stay are on the page.
    listeners: [...live.listeners].filter((l) => { const t = l.on.deref(); return t && (!(t instanceof Node) || t.isConnected); }).length,
    observers: live.observers.size,
    canvases: live.canvases.filter((r) => r.deref()).length,
    contexts: live.contexts.filter((r) => { const c = r.deref(); return c && !c.isContextLost(); }).length,
    intervals: live.intervals.size,
    elements: document.querySelector('#s')?.childElementCount ?? 0,
  });
}

/* ------------------------------------------------------------------ helpers in the page */
function helpers() {
  const stage = () => document.querySelector('#s');
  window.nap = (ms) => new Promise((r) => setTimeout(r, ms));
  window.beats = (n) => new Promise((r) => { const f = () => (n-- ? __raf(f) : r()); f(); });
  /** Draw with few samples unless `full` is set: same code, a tenth of the time on a software GPU. */
  window.full = false;
  window.thrifty = ({ def }) => {
    const mount = def.mount;
    def.mount = (host) => {
      const r = mount(host);
      const draw = r.draw.bind(r);
      r.draw = (f) => draw(full ? f : { ...f, still: false, quality: 0.2 });
      return r;
    };
  };
  window.start = async (o = {}) => { const p = make(stage(), { trigger: 'manual', exit: true, quality: 1, ...o }); await p.ready; return p; };
  /** The frame at t as pixels, layers flattened, plus the markup when a piece draws with DOM. */
  window.shot = (p, t) => {
    const g = p.ghost(t);
    const layers = [...g.querySelectorAll('canvas')];
    const c = new OffscreenCanvas(layers[0]?.width || 1, layers[0]?.height || 1);
    const x = c.getContext('2d', { willReadFrequently: true });
    for (const l of layers) if (l.width && l.height) x.drawImage(l, 0, 0, c.width, c.height);
    const data = x.getImageData(0, 0, c.width, c.height).data;
    let dom = '';
    if (g.querySelectorAll('*').length > layers.length) { layers.forEach((l) => l.replaceWith('')); dom = g.innerHTML; }
    let h = 2166136261;
    const words = new Uint32Array(data.buffer);
    for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 16777619);
    for (let i = 0; i < dom.length; i++) h = Math.imul(h ^ dom.charCodeAt(i), 16777619);
    return { data, dom, hash: h >>> 0, w: c.width, h: c.height };
  };
  /** Share of the picture that is not its most common colour. A DOM piece counts its elements. */
  window.ink = (s) => {
    if (s.dom) return s.dom.length > 60 ? 1 : 0;
    const count = new Map();
    for (let i = 0; i < s.data.length; i += 4) { const k = ((s.data[i] >> 4) << 12) | ((s.data[i + 1] >> 4) << 8) | (s.data[i + 2] & 240) | (s.data[i + 3] >> 4); count.set(k, (count.get(k) ?? 0) + 1); }
    return 1 - Math.max(...count.values()) / (s.data.length / 4);
  };
  window.apart = (a, b) => {
    if (a.dom || b.dom) return a.hash === b.hash ? 0 : 1;
    if (a.data.length !== b.data.length) return 1;
    let n = 0;
    for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) + Math.abs(a.data[i + 3] - b.data[i + 3]) > 12) n++;
    return n / (a.data.length / 4);
  };
}

/* ------------------------------------------------------------------ one piece */
const parts = { look: ['seek', 'idle', 'poster'], options: ['options', 'text'], leaks: ['leaks'], script: ['script'] };
/** One part of the checks of one piece, on a page of its own. */
async function verify(b, site, id, part) {
  const r = { fail: [], note: [], ms: {} };
  const problems = [];
  const context = await b.newContext({ viewport: { width: 700, height: 500 }, deviceScaleFactor: 1 });
  const open = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|willReadFrequently/.test(m.text())) {
      // A piece that tells its user about an odd value is doing its job; one that cannot start is not.
      if (m.text().startsWith('overshoot: ') && !/cannot run here/.test(m.text())) r.note.push(`says: ${m.text().slice(11, 160)}`);
      else problems.push(`${m.type()}: ${m.text().split('\n')[0].slice(0, 200)}`);
    } });
    await page.addInitScript(instrument);
    await page.addInitScript(helpers);
    await page.goto(`${site.url}/?${id}`);
    await page.waitForFunction(() => window.make, null, { polling: 50 });
    await page.evaluate(() => thrifty(make));
    return page;
  };
  const step = async (name, fn) => {
    if (!parts[part].includes(name)) return;
    const a = Date.now();
    const seen = problems.length;
    try { await fn(); } catch (e) { r.fail.push(`${name}: ${e.message.split('\n')[0].replace('page.evaluate: ', '')}`); }
    if (!page.isClosed()) problems.push(...await page.evaluate(() => __errors.splice(0)).catch(() => []));
    for (const p of [...new Set(problems.slice(seen))]) r.fail.push(`${name}: ${p}`);
    r.ms[name] = Date.now() - a;
    if (process.env.TRACE) process.stderr.write(`  ${id} ${name} ${r.ms[name]} ms\n`);
  };
  const page = await open();
  // A piece that is slow even with few samples is looked at in fewer places, or it alone would take minutes.
  const slow = await page.evaluate(async () => { const p = await start(); shot(p, 0.4 * p.duration); const a = performance.now(); shot(p, 0.6 * p.duration); p.destroy(); return (window.slow = performance.now() - a > 200); }).catch(() => false);
  if (slow && part === 'look') r.note.push('slow to draw here: 6 times instead of 7 for seek, 3 instead of 5 for options, 16 instead of 32 for script');

  await step('seek', async () => {
    const s = await page.evaluate(async () => {
      let p = await start();
      const T = [0.08, 0.24, 0.41, 0.6, 0.85, 0.33, 0.7].map((f) => f * p.duration);
      const run = (order) => { const out = []; for (const i of order) { full = i > 4; out[i] = shot(p, T[i]); } full = false; return out; };
      const up = [0, 1, 2, 3, 4, 5, 6].slice(0, slow ? 6 : 7);
      const a = run(up);
      const back = run([...up].reverse());
      p.destroy();
      p = await start();
      const again = run([3, 6, 1, 4, 0, 5, 2].filter((i) => i in up));
      p.destroy();
      const differs = (x) => up.filter((i) => x[i].hash !== a[i].hash).map((i) => {
        // How far apart, so that a rounding difference is not mistaken for another picture. Both fail.
        let n = 0, most = 0;
        for (let j = 0; j < x[i].data.length; j++) { const d = Math.abs(x[i].data[j] - a[i].data[j]); if (d) n++; most = Math.max(most, d); }
        return `${T[i].toFixed(2)} s${i > 4 ? ' (full quality)' : ''} [${n} of ${x[i].data.length} values, by up to ${most} of 255]`;
      });
      return { back: differs(back), again: differs(again), moving: new Set(a.slice(0, 5).map((x) => x.hash)).size };
    });
    r.seek = !s.back.length;
    r.remount = !s.again.length;
    if (s.back.length) r.fail.push(`seek: going backwards gives other pixels at ${s.back.join(', ')}`);
    if (s.again.length) r.fail.push(`seek: a new instance gives other pixels at ${s.again.join(', ')}`);
    if (s.moving < 4) r.fail.push(`seek: only ${s.moving} different pictures among 5 times; is it moving?`);
  });

  await step('idle', async () => {
    r.idle = await page.evaluate(async () => {
      const count = async (ms) => { const a = __live.raf; await nap(ms); return __live.raf - a; };
      const out = {};
      const p = await start({ loop: true });
      p.replay();
      // Software GL translates a large shader when it is first drawn with, and the page stands still meanwhile.
      for (let i = 0; i < 10 && !out.playing; i++) out.playing = await count(300);
      const box = document.querySelector('#s');
      box.style.marginTop = '3000px';
      await nap(350);
      out.offscreen = await count(300);
      box.style.marginTop = '';
      await nap(150);
      for (let i = 0; i < 30 && !out.back; i++) out.back = await count(200);
      p.pause();
      await nap(250);
      out.paused = await count(250);
      p.set({ loop: false });
      p.seek(p.duration - 0.02);
      p.play();
      for (let i = 0; i < 100 && p.playing; i++) await nap(30);
      await nap(250);
      out.ended = await count(250);
      p.replay();
      p.destroy();
      await nap(60);
      out.destroyed = await count(250);
      return out;
    });
    const i = r.idle;
    if (!i.playing || !i.back) r.fail.push(`idle: no animation frames while playing (${i.playing} at first, ${i.back} back in view)`);
    // The one fine picture of a pause may come late.
    for (const k of ['offscreen', 'paused', 'ended', 'destroyed']) if (i[k] > (k === 'paused' ? 1 : 0)) r.fail.push(`idle: ${i[k]} animation frames requested while ${k}`);
  });

  await step('options', async () => {
    const o = await page.evaluate(async () => {
      // `resume` (carry) goes on from the number on show when the target changes: a picture that depends on
      // what came before, on purpose. Off here, so that putting an option back can be compared.
      const p = await start(make.def.params.resume ? { resume: false } : {});
      const params = make.def.params;
      const T = [0.45, 0.62, 0.12, 0.8, 0.3].slice(0, slow ? 3 : 5).map((f) => f * p.duration);
      const ref = T.map((t) => shot(p, t));
      const out = { bad: [], same: [], skipped: [], checked: 0 };
      const again = [];
      const until = performance.now() + 60000; // one slow piece must not hold up the rest; what was left out is reported
      const values = (d) => ({ num: [d.min, d.max], flag: [!d.default], color: ['#00a86b', ...(d.clear ? ['transparent'] : [])], pick: d.of && Object.keys(d.of).filter((k) => k !== d.default), colors: [['#00a86b', '#123456'], ['#00a86b']], font: ['400 serif', '700 italic monospace'].slice(0, 1) })[d.kind] ?? [];
      for (const [k, d] of Object.entries(params)) {
        if (performance.now() > until) { out.skipped.push(k); continue; }
        const list = values(d);
        const dead = [];
        for (const v of list) {
          out.checked++;
          __at = `${k} = ${v}`;
          let moved = false;
          try {
            p.set({ [k]: v });
            const D = p.duration;
            if (!(D > 0 && D < 120)) out.bad.push(`${k} = ${v}: duration ${D}`);
            for (let i = 0; i < T.length && !moved; i++) if (v !== d.default && apart(shot(p, Math.min(T[i], D)), ref[i]) > 0.0005) moved = true;
            if (moved) p.ghost(D); // the end must survive every option too
          } catch (e) { out.bad.push(`${k} = ${v}: ${e.message}`); }
          if (!moved && v !== d.default) dead.push(v);
          await nap(0);
        }
        if (list.length && dead.length === list.filter((v) => v !== d.default).length) out.same.push(k);
        else if (dead.length) out.same.push(`${k} = ${dead.join(' / ')}`);
        if (dead.length) again.push([k, dead, out.same.length - 1]);
        p.set({ [k]: d.default });
      }
      if (T.some((t, i) => apart(shot(p, t), ref[i]) > 0)) out.bad.push('setting every option back does not give the first picture back');
      const box = document.querySelector('#s');
      for (const [w, h] of [[8, 8], [60, 300], [600, 60]]) {
        __at = `stage ${w}×${h}`;
        box.style.cssText = `width:${w}px;height:${h}px`;
        await beats(3);
        try { shot(p, T[2]); } catch (e) { out.bad.push(`stage ${w}×${h}: ${e.message}`); }
      }
      box.style.cssText = '';
      __at = '';
      await beats(3);
      if (apart(shot(p, T[2]), ref[2]) > 0) out.bad.push('resizing and going back does not give the first picture back');
      if (again.length) {
        // Too fine to see on a tiny stage? Look again, larger and at full quality.
        box.style.cssText = 'width:320px;height:200px';
        await beats(3);
        full = true;
        const close = [T[0], T[1]].map((t) => shot(p, t));
        for (const [k, dead, slot] of again) {
          if (performance.now() > until) break;
          const rest = dead.filter((v) => { p.set({ [k]: v }); return !close.some((c, i) => apart(shot(p, T[i]), c) > 0.0005); });
          p.set({ [k]: params[k].default });
          out.same[slot] = rest.length === 0 ? null : rest.length === values(params[k]).filter((v) => v !== params[k].default).length ? k : `${k} = ${rest.join(' / ')}`;
          await nap(0);
        }
        full = false;
        out.same = out.same.filter(Boolean);
      }
      p.destroy();
      return out;
    });
    r.options = { checked: o.checked, bad: o.bad, noVisibleChange: o.same, skipped: o.skipped };
    if (o.skipped.length) r.fail.push(`options: too slow to finish here; not checked: ${o.skipped.join(', ')}`);
    o.bad.forEach((x) => r.fail.push(`options: ${x}`));
    if (o.same.length) r.note.push(`no visible change in any sampled frame: ${o.same.join(', ')}`);
  });

  await step('text', async () => {
    const list = await page.evaluate(async () => {
      const cases = { empty: '', one: '動', thirty: '山高月小水落石出曾日月之幾何而江山不可復識矣予乃攝衣而上履巉', emoji: '👨‍👩‍👧', latin: 'Overshoot', mixed: '動 Motion 2026，續。' };
      const keys = Object.entries(make.def.params).filter(([, d]) => d.kind === 'text').map(([k]) => k);
      const out = { keys, bad: [], blank: [] };
      // Typed into a running instance, the way it happens in a control panel.
      const p = await start();
      for (const k of keys) {
        for (const [name, v] of Object.entries(cases)) {
          __at = `${k} ${name}`;
          try {
            p.set({ [k]: v });
            const hold = p.score.hold;
            let seen = 0;
            for (const t of [hold * (make.def.poster ?? 1), hold, 0.2 * hold]) seen ||= +(ink(shot(p, t)) > 0.004);
            if (name !== 'empty' && !seen) out.blank.push(`${k} ${name}`);
          } catch (e) { out.bad.push(`${k} ${name}: ${e.message}`); }
          await nap(0);
        }
        p.set({ [k]: make.def.params[k].default });
      }
      p.destroy();
      return out;
    });
    r.text = { fields: list.keys, bad: list.bad, blank: list.blank };
    list.bad.forEach((x) => r.fail.push(`text: ${x}`));
    list.blank.forEach((x) => r.fail.push(`text: nothing visible with ${x}`));
    if (!list.keys.length) r.note.push('no text option');
  });

  await step('leaks', async () => {
    const cdp = await context.newCDPSession(page);
    const census = async () => { for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); return page.evaluate(() => __census()); };
    const cycle = (n) => page.evaluate(async (n) => {
      // One glyph: setting type is most of the cost of a new instance and holds on to nothing.
      const o = Object.fromEntries(Object.entries(make.def.params).filter(([, d]) => d.kind === 'text').map(([k]) => [k, '一']));
      for (let i = 0; i < n; i++) { const p = await start(o); p.play(); await beats(1); p.destroy(); }
      await nap(80);
    }, n);
    await page.evaluate(() => { document.querySelector('#s').style.cssText = 'width:48px;height:32px'; }); // the pixels do not matter here
    const zero = await census(); // the test driver has a few of its own
    await cycle(2); // shared helpers (one measuring canvas, one colour cache) are made once and may stay
    const a = await census();
    let n = 2;
    // At least 20; up to 50 while it is quick.
    for (const until = Date.now() + 10000; n < 20 || (n < 50 && Date.now() < until); n += 6) await cycle(6);
    if (n < 50) r.note.push(`leaks: slow to create here, ${n} cycles instead of 50`);
    const z = await census();
    r.leaks = { before: zero, after2: a, after: z, cycles: n };
    for (const k of ['listeners', 'observers', 'intervals', 'elements', 'contexts']) if (z[k] > zero[k]) r.fail.push(`leaks: ${z[k] - zero[k]} ${k} left after ${n} × destroy`);
    if (z.canvases > a.canvases) r.fail.push(`leaks: canvases grew from ${a.canvases} to ${z.canvases}`);
    await cdp.detach();
  });

  await step('poster', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const p = await page.evaluate(async () => {
      const p = make('#s', {});
      await p.ready;
      await nap(300);
      const a = __live.raf;
      await nap(250);
      const idle = __live.raf - a;
      const s = shot(p, p.time);
      const o = { playing: p.playing, at: p.time, want: p.score.hold * ('from' in make.def.params && make.def.media ? 1 : make.def.poster ?? 1), media: !!make.def.media, ink: ink(s), idle, say: document.querySelector('#s span')?.textContent ?? '' };
      p.destroy();
      return o;
    });
    r.poster = { time: +p.at.toFixed(2), inkShare: +p.ink.toFixed(3) };
    if (p.playing || Math.abs(p.at - p.want) > 0.05) r.fail.push(`poster: with reduced motion it is at ${p.at.toFixed(2)} s${p.playing ? ' and playing' : ''}, not at the poster (${p.want.toFixed(2)} s)`);
    if (p.idle) r.fail.push('poster: animation frames while showing a poster');
    if (p.ink < 0.01) r.fail.push(`poster: blank (${(p.ink * 100).toFixed(1)} % of the picture differs from its ground)`);
    if (!p.say.trim() && !p.media) r.fail.push('poster: say() is empty, a screen reader hears nothing');
  });

  await step('script', async () => {
    const cdp = await context.newCDPSession(page);
    await page.evaluate(async () => { const p = await start(); shot(p, 1); p.destroy(); }); // warm: the first run compiles the code
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    r.script = await page.evaluate(async () => {
      // Time the piece's own functions. Everything around them (core clock, read-back) stays outside.
      const { def } = make;
      const real = def.mount;
      const log = { mount: 0, first: 0, layout: 0 };
      let inner;
      let host;
      def.mount = (h) => {
        host = h;
        const a = performance.now();
        inner = real(h);
        log.mount = performance.now() - a;
        return { ...inner, layout: (c) => { const a = performance.now(); const n = inner.layout(c); log.layout = performance.now() - a; if (c.has('*')) log.first = log.layout; return n; }, draw: (f) => inner.draw(f), onInput: inner.onInput && ((t) => inner.onInput(t)), dispose: () => inner.dispose?.() };
      };
      const p = await start({ exit: true });
      def.mount = real;
      p.ghost(0);
      // Empty the GPU's queue between samples, off the clock: a full queue would stall the next draw.
      const drain = () => { for (const c of p.root.querySelectorAll('canvas')) { const g = c.getContext('webgl2'); if (g) g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); } };
      const N = slow ? 16 : 32;
      const draws = [];
      inner.draw({ t: 0, clock: 0, still: false, quality: 1 });
      const dt = p.duration / N;
      for (let i = 0; i < N; i++) {
        const t = (i + 0.5) * dt;
        inner.draw({ t: t - 1 / 60, clock: t - 1 / 60, still: false, quality: 1 }); // the frame before it, as in playback
        drain();
        const a = performance.now();
        inner.draw({ t, clock: t, still: false, quality: 1 });
        draws.push(performance.now() - a);
        drain();
        if (i % 8 === 7) await nap(0);
      }
      draws.sort((a, b) => a - b);
      const tint = Object.entries(def.params).find(([, d]) => d.kind === 'color' && !d.hidden)?.[0];
      let color = null;
      if (tint) { p.set({ [tint]: '#00a86b' }); p.ghost(0.5); color = log.layout; }
      const kind = p.root.querySelector('canvas') ? (p.root.querySelector('canvas').getContext('webgl2') ? 'webgl' : '2d') : 'dom';
      const out = { kind, median: draws[N >> 1], p95: draws[Math.floor(N * 0.95)], worst: draws[N - 1], mount: log.mount, layout: log.first, colorLayout: color, tint, stage: `${host.width}×${host.height}` };
      p.destroy();
      return out;
    });
    for (const k of Object.keys(r.script)) if (typeof r.script[k] === 'number') r.script[k] = +r.script[k].toFixed(2);
    const s = r.script;
    // Tens of thousands of grains are really worked out in JavaScript: two frames at 4× slowdown, half of one on a desktop.
    const room = { hum: 33 }[id] ?? 16;
    if (s.median > room) r.fail.push(`script: draw() needs ${s.median} ms of JavaScript at 4× slowdown, a whole 60 fps frame`);
    else if (s.median > 8) r.note.push(`script: draw() needs ${s.median} ms of JavaScript at 4× slowdown, half a 60 fps frame; measure again on an idle machine`);
    else if (s.p95 > 8) r.note.push(`script: 1 draw in 20 needs over ${s.p95} ms at 4× slowdown`);
    if (s.colorLayout > 20 && s.colorLayout > s.layout * 0.5) r.fail.push(`script: changing a colour (${s.tint}) costs ${s.colorLayout} ms in layout(), a full layout is ${s.layout} ms; it must not rebuild geometry`);
    await cdp.detach();
  });
  await context.close();
  return r;
}

/* ------------------------------------------------------------------ pool */
const html = `<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><style>body{margin:0}#s{width:${W}px;height:${H}px}</style><div id="s"></div>
<script type="module">const id = location.search.slice(1); const m = await import('/' + id + '.js'); window.make = m[id];</script></html>`;
const site = await serve(dist, { '/': ['text/html', html], '/favicon.ico': ['image/x-icon', ''] });
const report = join(ROOT, 'docs/verify.json');
const before = JSON.parse(await readFile(report, 'utf8').catch(() => '{}')).pieces ?? {};
/** What the last run took decides the order: the long parts first, so that nothing long is left for the end. */
const cost = ({ id, part }) => parts[part].reduce((a, k) => a + (before[id]?.checkMs?.[k] ?? 5000), 0);
const queue = ids.flatMap((id) => Object.keys(parts).map((part) => ({ id, part }))).sort((a, b) => cost(b) - cost(a));
const total = queue.length;
const found = [];
await new Promise((done) => {
  const work = async () => {
    if (!queue.length) return;
    const b = await browser();
    let job;
    while ((job = queue.shift())) {
      const r = await verify(b, site, job.id, job.part).catch((e) => ({ fail: [`${parts[job.part][0]}: stopped: ${e.message.split('\n')[0]}`], note: [], ms: {} }));
      found.push({ ...job, r });
      process.stderr.write(`${r.fail.length ? '✗' : '✓'} ${job.id} ${job.part}  ${Object.values(r.ms).reduce((a, x) => a + x, 0)} ms\n`);
      if (found.length === total) { await b.close(); return done(); }
    }
    await b.close();
  };
  // Browsers join as the shared slots free up; whoever comes too late finds an empty queue.
  for (let i = 0; i < Math.min(total, Number(process.env.OS_SLOTS ?? 3)); i++) work().catch((e) => { console.error(e); process.exit(1); });
});
site.close();
/** The parts of one piece, put together again. */
const results = ids.map((id) => {
  const mine = Object.keys(parts).map((part) => found.find((f) => f.id === id && f.part === part).r);
  const fail = mine.flatMap((r) => r.fail);
  return { id, ok: !fail.length, ...Object.assign({}, ...mine), fail, note: [...new Set(mine.flatMap((r) => r.note))], ms: Object.assign({}, ...mine.map((r) => r.ms)) };
});
const shell = await behave;

/* ------------------------------------------------------------------ report */
const mark = (r, step) => (r.fail.some((f) => f.startsWith(`${step}:`)) ? '✗' : '✓');
const rows = [['piece', 'seek', 'idle', 'options', 'text', 'leaks', 'poster', 'draw ms', 'p95', 'set-up ms', 'colour ms'],
  ...results.map((r) => [r.id, ...['seek', 'idle', 'options', 'text'].map((s) => mark(r, s)), `${mark(r, 'leaks')} ${r.leaks?.cycles ?? 0}×`, mark(r, 'poster'), r.script?.median ?? '-', r.script?.p95 ?? '-', r.script ? (r.script.mount + r.script.layout).toFixed(0) : '-', r.script?.colorLayout ?? '-'])];
const width = rows[0].map((_, c) => Math.max(...rows.map((r) => String(r[c]).length)) + 2);
console.log('\n' + rows.map((r) => r.map((v, c) => String(v).padEnd(width[c])).join('')).join('\n'));
console.log('\nms = JavaScript only, main thread slowed 4×, WebGL calls issued but not rasterised; this machine is shared, so expect noise.');
for (const r of results) if (r.fail.length || (verbose && r.note.length)) console.log(`\n${r.id}\n${[...r.fail.map((f) => `  ✗ ${f}`), ...r.note.map((n) => `  · ${n}`)].join('\n')}`);
for (const e of bundleErrors) console.log(`\n  ✗ bundle: ${e}`);
if (shell) console.log(`\nbehaviour, tools/behave.mjs (${shell.lines.filter((l) => l.startsWith('ok')).length}/${shell.lines.length})\n${shell.lines.filter((l) => verbose || !l.startsWith('ok')).map((l) => `  ${l}`).join('\n')}`.trimEnd());
await writeFile(report, JSON.stringify({
  date: new Date().toISOString().slice(0, 10), seconds: Math.round((Date.now() - t0) / 1000), stage: `${W}×${H}`,
  scriptTimes: 'milliseconds of JavaScript on the main thread at 4× CPU slowdown (Chrome DevTools throttling); GPU work not included',
  bundleErrors, behave: shell?.lines.map((l) => l.trim()), pieces: { ...(named.length ? before : {}), ...Object.fromEntries(results.map(({ id, ms, ...r }) => [id, { ...r, checkMs: ms }])) },
}, null, 1) + '\n');
await rm(dist, { recursive: true, force: true });
const bad = results.filter((r) => !r.ok).length + bundleErrors.length + (shell?.bad ? 1 : 0);
console.log(`\n${results.length - results.filter((r) => !r.ok).length}/${results.length} pieces pass, ${Math.round((Date.now() - t0) / 1000)} s → docs/verify.json`);
process.exit(bad ? 1 : 0);
