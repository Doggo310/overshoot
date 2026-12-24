#!/usr/bin/env node
/*
 Renders one photograph of the set and develops it into showroom/public/scenes/<name>.jpg.

   node tools/scenes/render.mjs <name> [--size 2000x1250] [--spp 64] [--seconds 45] [--draft] [--fresh] [--q 0.8]

 Light adds up in .render/scenes/acc/<name>-<size>.f32: run the same line again to go on.
 It is developed when the last ray is in, or at once with --develop; until then the exit code is 3.
 --draft writes .render/scenes/draft/<name>.png and leaves the finished picture alone.
*/
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { ROOT, serve, browser } from '../lib.mjs';
import { SCENES } from './scenes.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const has = (k) => args.includes(`--${k}`);
const name = args[0];
const sc = SCENES[name];
if (!sc) throw new Error(`one of: ${Object.keys(SCENES).join(' ')}`);
const [W, H] = (flag('size') ?? (has('draft') ? '640x400' : sc.size ?? '2000x1250')).split('x').map(Number);
const spp = Number(flag('spp', has('draft') ? 8 : sc.spp ?? 40));
const limit = Number(flag('seconds', 45)) * 1000;
const dir = `${ROOT}/.render/scenes/acc`;
const file = `${dir}/${name}-${W}x${H}.f32`;
const here = (f) => readFile(new URL(f, import.meta.url), 'utf8');
const trace = (await here('trace.glsl')).replace(/STEPS/g, String(sc.steps ?? 160)).replace(/EPS/g, (sc.eps ?? 0.0005).toFixed(7)).replace(/\/\/SCENE.*/, sc.glsl);
const develop = await here('develop.glsl');
const calm = await here('calm.glsl');
const mark = createHash('sha1').update(trace + JSON.stringify([sc.cam, sc.sun, sc.far, sc.bounces])).digest('hex');
await mkdir(dir, { recursive: true });
await mkdir(`${ROOT}/.render/scenes/draft`, { recursive: true });

let done = 0, calmed = false;
if (!has('fresh')) {
  const head = await readFile(`${file}.json`, 'utf8').then(JSON.parse, () => null);
  if (head?.mark === mark && (await stat(file).catch(() => null))) { done = head.done; calmed = done >= spp && head.calmed === `${done} ${sc.calm ?? 0.5}` && !!(await stat(`${file}.calm`).catch(() => null)); }
}
const site = await serve(ROOT, { '/': ['text/html', '<!doctype html>'], '/acc': ['application/octet-stream', () => readFile(file)], '/calm': ['application/octet-stream', () => readFile(`${file}.calm`)] });
const b = await browser();
try {
  const page = await b.newPage();
  page.setDefaultTimeout(600000);
  page.on('console', (m) => { if (!/GPU stall/.test(m.text())) console.log(m.text()); });
  await page.goto(site.url);
  const r = await page.evaluate(async ({ W, H, trace, develop, calm, sc, done, spp, limit, now, calmed, png, q }) => {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
    const prog = (fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, fs]]) {
        const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
        gl.attachShader(p, x);
      }
      gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); gl.useProgram(p);
      return (n, ...v) => { const l = gl.getUniformLocation(p, n); if (l && v.length) gl[`uniform${v.length}f`](l, ...v); return (i) => l && gl.uniform1i(l, i); };
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    if (done) {
      const two = new Float32Array(await (await fetch('/acc')).arrayBuffer());
      const all = new Float32Array(W * H * 4);
      for (let i = 0; i < W * H; i++) { all[i * 4] = two[i * 2]; all[i * 4 + 1] = two[i * 2 + 1]; all[i * 4 + 3] = done; }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.FLOAT, all);
    }
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (!done) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.viewport(0, 0, W, H);
    const c = sc.cam, u = prog(trace);
    const l = Math.hypot(...(sc.sun?.dir ?? [0, 1, 0]));
    u('uSize', W, H); u('uCam', ...c.at); u('uAim', ...c.to); u('uShift', ...(c.shift ?? [0, 0])); u('uRoll', c.roll ?? 0);
    u('uLens', c.mm, c.f ?? 0, c.focus ?? 1, c.unit ?? 1);
    u('uSun', ...(sc.sun?.dir ?? [0, 1, 0]).map((v) => v / l)); u('uSunE', sc.sun?.power ?? 0, ((sc.sun?.soft ?? 0.27) * Math.PI) / 180);
    u('uFar', sc.far ?? 60); u('uBounces')(sc.bounces ?? 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST);
    const start = performance.now(), one = new Float32Array(4), T = 256;
    const pass = u('uPass');
    while (done < spp && (performance.now() - start < limit)) {
      pass(done);
      for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) { gl.scissor(x, y, T, T); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, one); }
      done++;
    }
    const ms = performance.now() - start;
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    const text = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
    const all = new Float32Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, all);
    const two = new Float32Array(W * H * 2);
    for (let i = 0; i < W * H; i++) { two[i * 2] = all[i * 4]; two[i * 2 + 1] = all[i * 4 + 1]; }
    const sum = await text(new Blob([two]));
    if (done < spp && !now) return { done, ms, sum };
    const still = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, still); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, W, H);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, still, 0);
    if (calmed) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RED, gl.FLOAT, new Float32Array(await (await fetch('/calm')).arrayBuffer()));
    else {
    const k = prog(calm); k('uSize', W, H); k('uCalm', sc.calm ?? 0.5); k('uSum')(0);
    gl.enable(gl.SCISSOR_TEST);
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) { gl.scissor(x, y, T, T); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, one); }
    gl.disable(gl.SCISSOR_TEST);
    }
    let kept;
    if (!calmed) { gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, all); const v = new Float32Array(W * H); for (let i = 0; i < W * H; i++) v[i] = all[i * 4]; kept = await text(new Blob([v])); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const d = prog(develop), f = sc.film ?? {}; d('uSum')(1);
    d('uSize', W, H); d('uTone', f.exposure ?? 1, f.contrast ?? 1.25, f.mid ?? 0.18, f.black ?? 0.0025);
    d('uFilm', f.falloff ?? 0.5, f.halo ?? 0.05, f.grain ?? 0.02, f.white ?? 0.93);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pic = await new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', q));
    return { done, ms, pic: await text(pic), sum, kept, calm: performance.now() - start - ms };
  }, { W, H, trace, develop, calm, sc, done, spp, limit, now: has('draft') || has('develop'), calmed, png: has('draft'), q: Number(flag('q', sc.q ?? 0.8)) });
  await writeFile(file, Buffer.from(r.sum, 'base64'));
  if (r.kept) await writeFile(`${file}.calm`, Buffer.from(r.kept, 'base64'));
  await writeFile(`${file}.json`, JSON.stringify({ mark, done: r.done, calmed: r.kept || calmed ? `${r.done} ${sc.calm ?? 0.5}` : undefined }));
  if (!r.pic) { console.log(`${name} ${W}x${H}: ${r.done} of ${spp}, ${(r.ms / 1000).toFixed(1)} s`); process.exitCode = 3; }
  const pic = r.pic && Buffer.from(r.pic, 'base64');
  const to = has('draft') ? `${ROOT}/.render/scenes/draft/${name}.png` : `${ROOT}/showroom/public/scenes/${name}.jpg`;
  if (pic) await writeFile(to, pic);
  if (pic) console.log(`${name} ${W}x${H}: ${r.done} of ${spp} rays a pixel, ${(r.ms / 1000).toFixed(1)} s, ${(pic.length / 1024).toFixed(0)} KB, calmed in ${(r.calm / 1000).toFixed(1)} s, ${to}`);
} finally { await b.close(); site.close(); }
