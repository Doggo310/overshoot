import {
  GL, Shutter, Sim, at, clamp, color, curves, define, linear, media, mediaKit, mix, num, quadVert, smooth, stream,
  type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { TEAR_N, tearBend, tearIndex, tearOutline, tearPoint, tearStrip, tearTable, tearWander, type TearBend, type TearCut } from './paper';
import { TEAR_DT, tearGrip, tearGripCopy, tearHandle, type TearGrip, type TearPose } from './hand';
import { tearBlurFrag, tearCastFrag, tearCastVert, tearPaperFrag, tearPaperVert, tearTableFrag } from './shaders';

/**
 * Tear: the picture is a poster lying on the next one. It rips in jerks, both halves roll up towards the
 * camera and are pulled away; later a fresh sheet is slapped down. The paper is a real surface that bends
 * without stretching, and only the fracture is drawn per pixel.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  direction: num(14, '撕的方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上往下，90 = 從左往右' }),
  rough: num(0.55, '撕痕', { min: 0, max: 1, hint: '低：順著紙紋走；高：歪斜、毛躁' }),
  lip: num(3.4, '紙芯寬度', { min: 0, max: 9, step: 0.1, unit: '%', hint: '撕開後露出的紙芯，以短邊計' }),
  core: color('#f0240a', '紙芯顏色'),
  back: color('#f4f4f2', '紙背顏色'),
  curl: num(0.62, '捲曲', { min: 0, max: 1, hint: '低：硬挺地掀開；高：捲向鏡頭' }),
  weight: num(0.5, '紙重', { min: 0, max: 1, hint: '重的紙彎得大、走得慢' }),
  gloss: num(0.5, '光澤', { min: 0, max: 1, hint: '0 = 霧面' }),
  light: num(-38, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值從左邊來' }),
  shadow: num(0.8, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

/** Shares of the way where the tear hangs for a moment. The path jogs there too. */
const TEAR_STALLS = [0.095, 0.3, 0.62];

function score(o: { wait: number; weight: number }): Score {
  const w = o.wait, slow = 0.8 + 0.4 * o.weight;
  const [s0, s1, s2] = TEAR_STALLS;
  const apart = w + 1.28;
  const gone = apart + 0.95 * slow;
  const hold = gone + 1.75;
  const touch = hold + 0.42;
  const strike = hold + 0.98;
  const end = hold + 1.6;
  return {
    tracks: {
      tip: { label: '裂口', count: 1, keys: [
        { t: w, v: 0, e: curves.snap }, { t: w + 0.08, v: s0 * 0.75, e: 'linear' }, { t: w + 0.44, v: s0, e: [0.5, 0, 0.6, 1] },
        { t: w + 0.57, v: s1 - 0.02, e: [0.2, 0.6, 0.5, 1] }, { t: w + 0.76, v: s1, e: [0.6, 0, 0.5, 1] },
        { t: w + 0.92, v: s2 - 0.015, e: [0.2, 0.6, 0.5, 1] }, { t: w + 1.03, v: s2, e: [0.6, 0, 0.7, 0.8] }, { t: apart, v: 1 },
      ] },
      lift: { label: '掀起', count: 1, keys: [
        { t: w, v: 0, e: curves.settle }, { t: w + 0.2, v: 0.62, e: curves.swing }, { t: w + 0.42, v: 0.54, e: curves.settle },
        { t: w + 0.66, v: 0.62, e: curves.swing }, { t: w + 0.78, v: 0.55, e: curves.settle }, { t: w + 1.02, v: 0.86, e: 'linear' }, { t: apart + 0.2, v: 1, e: 'hold' },
        { t: gone + 0.2, v: 0 },
      ] },
      strain: { label: '繃緊', count: 1, keys: [
        { t: w + 0.05, v: 0, e: curves.gather }, { t: w + 0.44, v: 1, e: curves.snap }, { t: w + 0.55, v: 0.15, e: curves.gather }, { t: w + 0.76, v: 0.8, e: curves.snap },
        { t: w + 0.86, v: 0.15, e: curves.gather }, { t: w + 1.03, v: 0.6, e: curves.snap }, { t: apart, v: 0 },
      ] },
      left: { label: '左半離場', count: 1, keys: [{ t: apart - 0.07, v: 0, e: [0.62, 0, 0.8, 0.55] }, { t: apart + 0.5 * slow, v: 1 }] },
      right: { label: '右半離場', count: 1, keys: [{ t: apart + 0.02, v: 0, e: [0.66, 0, 0.72, 0.55] }, { t: gone, v: 1 }] },
      drop: { label: '新紙落下', count: 1, keys: [{ t: hold, v: 1, e: [0.35, 0.3, 0.5, 1] }, { t: touch, v: 0 }] },
      contact: { label: '貼合', count: 1, keys: [{ t: touch - 0.14, v: 0, e: [0.6, 0.06, 0.8, 0.5] }, { t: strike, v: 1 }] },
      air: { label: '擠氣', count: 1, keys: [{ t: strike - 0.12, v: 1, e: [0.35, 0.2, 0.6, 0.9] }, { t: end - 0.1, v: 0 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: w, v: 0, e: curves.swing }, { t: w + 0.6, v: 0.55, e: 'linear' }, { t: apart, v: 1, e: curves.swing }, { t: gone + 0.35, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.7, 0.6] }, { t: strike, v: 0.45, e: curves.snap }, { t: strike + 0.09, v: -0.1, e: curves.swing }, { t: end - 0.1, v: 0 },
      ] },
    },
    marks: [{ t: w + 0.44, label: '撕開' }, { t: apart, label: '斷開' }, { t: strike, label: '拍下' }],
    hold,
    end,
  };
}

const TEAR_EYE = 2.45; // distance of the camera, in short sides: about 75 mm on full frame
const tearPosSlots = ['rest', 'pos'] as const;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const paper = g.program(tearPaperVert, tearPaperFrag);
  const table = g.program(tearPaperVert, tearTableFrag);
  const cast = g.program(tearCastVert, tearCastFrag);
  const blur = g.program(quadVert, tearBlurFrag);
  const plain = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o; void main() { o = vec4(texture(src, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`);
  const shades = [0, 1, 2].map(() => g.target(8, 8, { float: true }));
  const spares = [0, 1, 2].map(() => g.target(8, 8, { float: true }));
  const grit = g.texture(tearGrit(), { repeat: true, mipmap: true });
  const strips = [tearStrip(), tearStrip()];
  const meshes = strips.map((s) => g.mesh({ rest: { size: 2, data: s.rest }, pos: { size: 4, data: s.pos } }, tearPosSlots, tearIndex()));
  const flat = g.mesh({
    rest: { size: 2, data: new Float32Array([-9, -9, 9, -9, -9, 9, 9, 9]) },
    pos: { size: 4, data: new Float32Array([-9, -9, 0, 0, 9, -9, 0, 0, -9, 9, 0, 0, 9, 9, 0, 0]) },
  }, tearPosSlots, new Uint16Array([0, 1, 2, 2, 1, 3]));

  const smoother = gl.getExtension('EXT_texture_filter_anisotropic');
  const seen: Record<string, { v: number; tex: Tex }> = {};
  const plate = (key: string) => {
    const p = host.plate(key);
    if (seen[key]?.v !== p.version) {
      if (seen[key]) gl.deleteTexture(seen[key].tex.tex);
      seen[key] = { v: p.version, tex: g.texture(p.canvas, { mipmap: true }) };
      if (smoother) gl.texParameteri(gl.TEXTURE_2D, smoother.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return seen[key].tex;
  };

  const rows = new Float32Array(TEAR_N * 4);
  const fracture = g.texture({ data: rows, width: TEAR_N, height: 1, channels: 4 });
  let drawn: unknown = null; // the cut the fracture texture holds

  let hw = 0.8, hh = 0.5;
  let own: TearCut;       // the path of the score
  let sim: Sim<TearGrip>;

  /** The score's own version of events. */
  const scripted = (t: number): TearPose => {
    const s = host.score;
    const lag = 0.05 + 0.07 * host.opts.weight;
    const go = [at(s, 'left', t), at(s, 'right', t)];
    return {
      top: 0, cut: own, tip: at(s, 'tip', t) * own.end, go,
      lift: [at(s, 'lift', t), at(s, 'lift', t - 0.035) * 0.9], tail: [at(s, 'lift', t - lag), at(s, 'lift', t - lag - 0.06) * 0.9],
      strain: at(s, 'strain', t),
    };
  };

  /** One half of a torn sheet. */
  function bendHalf(i: number, p: TearPose, cut: TearCut): TearBend | null {
    const { curl, weight } = host.opts;
    if (p.go[i] >= 1) return null;
    const side = i ? 1 : -1;
    // The fold runs through the tip; each hand pulls its corner back and away from the other.
    const lean = mix(0.86, 1.05, i ? 0.7 : 0.2);
    const cs = Math.cos(lean), sn = Math.sin(lean) * -side;
    const nx = -cut.ax * cs + cut.ay * sn, ny = -cut.ay * cs - cut.ax * sn;
    const [tx, ty] = tearPoint(cut, p.tip);
    const go = p.go[i];
    // A short flap bends tightly, a long one in a wide arc.
    const soft = Math.min(0.1 + 0.13 * weight + 0.05 * (1 - curl), 0.022 + p.tip * (0.2 + 0.12 * weight));
    const most = mix(1.35, 2.85, curl);
    const a = p.lift[i] * most, b = p.tail[i] * most;
    const out = [cut.ay * side - cut.ax * 0.35, -cut.ax * side - cut.ay * 0.35];
    const m = Math.hypot(out[0], out[1]);
    const far = hw + hh + 1.1;
    return {
      nx, ny, q: tx * nx + ty * ny + 0.004 - smooth(0, 0.7, go) * 0.55,
      angle: (u) => {
        const k = u / soft;
        const open = 1 - Math.exp(-k * Math.sqrt(k));
        return Math.min(2.8, mix(a, b, clamp(u / 0.9)) * open * (1 + 0.32 * curl * u));
      },
      turn: -side * 0.42 * go, px: tx, py: ty,
      dx: (out[0] / m) * far * go, dy: (out[1] / m) * far * go, dz: 0.4 * smooth(0, 0.8, go),
    };
  }

  /** The new sheet: one edge lands first, the rest still stands towards the camera and is thrown down after it. */
  function bendSheet(t: number): TearBend {
    const s = host.score, { weight, curl } = host.opts;
    const drop = at(s, 'drop', t), contact = at(s, 'contact', t);
    // Along the longer side, a little askew: a corner touches first.
    const r = hw > hh ? 1.36 : 0.17;
    const nx = Math.sin(r), ny = Math.cos(r);
    const reach = hw * Math.abs(nx) + hh * Math.abs(ny);
    const stand = mix(1.34, 1.16, weight) * smooth(0, 0.3, 1 - contact) + 0.12 * drop;
    const roll = 0.16 + 0.16 * weight;
    const q = -reach - 0.02, lies = contact * (reach * 2 + 0.05);
    const air = at(s, 'air', t), wide = 0.13 + 0.05 * weight;
    const bubble = reach * 2 * mix(1.22, 0.3, air), puff = 0.42 * air * (1 - 0.3 * weight) * smooth(0, 0.2, 1 - Math.abs(air - 0.5) * 2 + 0.05);
    return {
      nx, ny, q, flat: air > 0 ? 0 : lies,
      angle: (u) => {
        const k = Math.max(0, u - lies) / roll;
        // Air caught underneath travels ahead of the contact as one long swelling and leaves at the far edge.
        const x = (u - bubble) / wide;
        // The far end hangs back: air holds it up.
        return stand * (1 - Math.exp(-k * Math.sqrt(k))) * (1 - (0.2 + 0.3 * curl) * smooth(0.2, 1.7, u - lies)) - puff * x * Math.exp(-x * x);
      },
      turn: -0.12 * drop, px: 0, py: 0, dx: -nx * (reach * 1.5 + 0.7) * drop, dy: -ny * (reach * 1.5 + 0.7) * drop, dz: 0.3 * drop,
    };
  }

  return {
    layout(changed) {
      const o = host.opts;
      const u = Math.min(host.width, host.height);
      hw = host.width / u / 2;
      hh = host.height / u / 2;
      if (['*', 'size', 'direction', 'rough', 'seed'].some((k) => changed.has(k))) own = tearWander(o.direction, o.seed, o.rough, TEAR_STALLS, hw, hh);
      drawn = null;
      host.plate('from');
      host.plate('to');
      sim = new Sim<TearGrip>({
        dt: TEAR_DT, every: 60, init: tearGrip, clone: tearGripCopy,
        advance: (s, t, input) => tearHandle(s, t, input, { hw, hh, seed: o.seed, weight: o.weight, pose: scripted }),
      }, host.input);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const pictures = [plate('from'), plate('to')];
      const now = host.input.touches.length ? sim.at(clock) : null;
      const hand = !!now && now.mode > 0;
      const landing = !hand && t > s.hold;

      const first: TearPose = hand ? now! : scripted(t);
      const gone = first.go[0] >= 1 && first.go[1] >= 1;
      // Nothing is happening: give the picture back exactly as it came.
      const rest = hand ? (now!.mode === 4 ? now!.top : -1) : t <= o.wait || t >= s.end ? 0 : gone && !landing && at(s, 'camera', t) === 0 ? 1 : -1;
      if (rest >= 0) {
        gl.disable(gl.DEPTH_TEST);
        g.blend('off');
        g.begin(null);
        plain.use({ src: pictures[rest] });
        g.draw();
        return;
      }

      const cut = first.cut ?? own;
      if (hand || drawn !== cut) {
        tearTable(rows, cut, o.seed, o.rough, o.lip / 100);
        gl.bindTexture(gl.TEXTURE_2D, fracture.tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEAR_N, 1, gl.RGBA, gl.FLOAT, rows);
        drawn = hand ? null : cut;
      }
      const outlines = [-1, 1].map((side) => tearOutline(hw, hh, cut, side, 0.05 + o.lip * 0.025));
      let near = 0, far = 0;
      for (let i = 0; i < TEAR_N; i += 4) { near = Math.min(near, cut.path[i]); far = Math.max(far, cut.path[i]); }
      const sides = [near - 0.03 - o.lip / 50, far + 0.03 + o.lip / 50];
      const whole = tearOutline(hw, hh, null, 0, 0);

      const az = (o.light * Math.PI) / 180;
      const lamp = [Math.sin(az) * 0.63, -Math.cos(az) * 0.63, 0.777, o.shadow * 0.86];
      const fall = [(lamp[0] / lamp[2]) * 0.62, (lamp[1] / lamp[2]) * 0.62, 0];
      const area = [hw + 0.3, hh + 0.3];
      const sheet = [hw, hh, 1 / Math.min(host.width, host.height), 0];
      const res = still ? 300 : 200;
      shades.forEach((m, i) => {
        const k = res / Math.max(area[0], area[1]) / (i ? 2 : 1);
        g.resize(m, Math.round(area[0] * k), Math.round(area[1] * k));
        g.resize(spares[i], m.width, m.height);
      });

      const open = o.shutter / 360 / 24;
      const poseAt = (moment: number) => (hand ? sim.at(clock + Math.min(0, moment - t - open / 2)) : scripted(clamp(moment, 0, s.end)));
      const bendsAt = (moment: number, pose: TearPose) => (landing ? [bendSheet(clamp(moment, 0, s.end))] : [0, 1].map((i) => (pose.mode === 4 ? null : bendHalf(i, pose, pose.cut ?? cut))));
      // How far does anything travel while the shutter is open? That many moments are worth drawing.
      let sweep = 0;
      if (o.shutter >= 1) {
        const ends = [t - open / 2, t + open / 2].map((m) => {
          const bends = bendsAt(m, poseAt(m));
          return bends.map((b, i) => { if (!b) return null; tearBend(strips[i], landing ? whole : outlines[i], b, landing ? 1 : 1.6); return strips[i].pos.slice(); });
        });
        ends[0].forEach((a, i) => {
          const b = ends[1][i];
          if (a && b) for (let k = 0; k < a.length; k += 4) sweep = Math.max(sweep, Math.min(1, Math.hypot(a[k] - b[k], a[k + 1] - b[k + 1])) * (1 + a[k + 2] / 2));
        });
      }
      const steps = (sweep * g.canvas.height) / (2 * hh);
      const samples = clamp(Math.ceil(steps / (still ? 2.5 : 5)), still && quality > 0.6 ? 5 : 1, still ? 4 + 12 * quality : Math.max(1, Math.round(4 * quality)));
      let round = 0;

      film.expose(t, o.shutter, samples, (moment, target: Target) => {
        const time = clamp(moment, 0, s.end);
        const pose = poseAt(moment), bends = bendsAt(moment, pose);
        bends.forEach((b, i) => {
          if (!b) return;
          tearBend(strips[i], landing ? whole : outlines[i], b, landing ? 1 : 1.6);
          meshes[i].update('rest', strips[i].rest);
          meshes[i].update('pos', strips[i].pos);
        });
        const spanOf = (i: number) => [cut.span, pose.tip, landing ? 0 : i ? 1 : -1, 0];

        // Shadows are soft: one set serves several moments, while playing the whole exposure.
        if (round % (still ? Math.ceil(samples / 6) : samples) === 0) {
          g.blend('over');
          g.begin(shades[0]);
          bends.forEach((b, i) => { if (b) { cast.use({ area, fall, path: fracture, cut: [cut.ex, cut.ey, cut.ax, cut.ay], span: spanOf(i), sheet }); g.draw(meshes[i]); } });
          g.blend('off');
          [0.007, 0.03, 0.085].forEach((sigma, i) => {
            const k = sigma / 2.1 / 2;
            g.begin(spares[i]); blur.use({ src: shades[Math.max(0, i - 1)], dir: [k / area[0], 0] }); g.draw();
            g.begin(shades[i]); blur.use({ src: spares[i], dir: [0, k / area[1]] }); g.draw();
          });
          g.begin(target, null);
        }

        const c = hand ? 0 : at(s, 'camera', time);
        const zoom = 1 + 0.055 * Math.abs(c);
        const px = 0.045 * c, py = -0.03 * c;
        const cx = Math.cos(px), sx = Math.sin(px), cy = Math.cos(py), sy = Math.sin(py);
        // Rows of the camera's turn: first about x, then about y.
        const R = [[cy, sx * sy, cx * sy], [0, cx, -sx], [-sy, sx * cy, cx * cy]];
        const D = TEAR_EYE / zoom;
        const view = new Float32Array(16);
        for (let j = 0; j < 3; j++) { view[j * 4] = (R[0][j] * TEAR_EYE) / hw; view[j * 4 + 1] = (-R[1][j] * TEAR_EYE) / hh; view[j * 4 + 3] = -R[2][j]; }
        view[15] = D;
        // Every moment looks from a fraction of a pixel further on: smooth outlines for free.
        // Only while there are outlines to smooth: flat paper must come to rest as sharp as the picture is.
        const soft = samples < 2 || !bends.some(Boolean) ? 0 : 0.7 * (landing ? smooth(0, 1.5, steps) : smooth(0, 0.25, Math.max(...pose.lift)));
        const shift = [soft * (((round * 0.7549) % 1) - 0.5), soft * (((round * 0.5698) % 1) - 0.5)];
        round++;
        for (let j = 0; j < 4; j++) { view[j * 4] += (view[j * 4 + 3] * shift[0] * 2) / g.canvas.width; view[j * 4 + 1] += (view[j * 4 + 3] * shift[1] * 2) / g.canvas.height; }
        const eye = [R[2][0] * D, R[2][1] * D, R[2][2] * D];

        const under = landing ? 1 : pose.mode === 4 ? pose.top : 1 - pose.top;
        const lights = { shade0: shades[0], shade1: shades[1], shade2: shades[2], area, lamp };
        // Nobody sees the table under paper that lies flat: do not paint it there.
        const veil = [0, 1].map((i) => {
          const b = bends[i];
          return b && !b.dz && !b.turn ? [b.nx, b.ny, b.q + (landing ? b.flat ?? 0 : 0) - 0.02, 0] : [0, 0, -1, 0];
        });
        table.use({ ...lights, view, picture: pictures[under], sheet, cut: [cut.ex, cut.ey, cut.ax, cut.ay], veil0: veil[0], veil1: veil[1], sides: landing ? [99, 99] : sides });
        g.draw(flat);
        g.blend('over');
        bends.forEach((b, i) => {
          if (!b) return;
          const cs = Math.cos(b.turn), sn = Math.sin(b.turn);
          paper.use({
            ...lights, view, eye, fall, picture: pictures[1 - under], grit, sheet, path: fracture, cut: [cut.ex, cut.ey, cut.ax, cut.ay], span: spanOf(i),
            bend: [b.nx * cs - b.ny * sn, b.nx * sn + b.ny * cs, b.q, o.gloss * 2],
            feel: [0.3 + o.rough * 1.4, landing ? 0 : pose.strain], nib: tearPoint(cut, pose.tip),
            core: linear(o.core).slice(0, 3), back: linear(o.back).slice(0, 3),
          });
          g.draw(meshes[i]);
        });
        g.blend('off');
      });
    },
    dispose: () => g.dispose(),
  };
}

/** Paper from close by, in one tile: hairs in red, tooth in green, slow clouds in blue. */
function tearGrit(): HTMLCanvasElement {
  const n = 512, next = stream(7);
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, n, n);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = next() * n, y = next() * n, f = next() * Math.PI * 2, l = 14 + 46 * next() * next(), b = (next() - 0.5) * l * 0.7;
    const dx = Math.cos(f), dy = Math.sin(f), v = Math.round(70 + 185 * next());
    ctx.strokeStyle = `rgba(${v},0,0,0.75)`;
    ctx.lineWidth = 0.7 + 1.7 * next();
    // Once more on the other side of every border it may cross, so the tile repeats.
    for (const ox of x < 64 ? [0, n] : x > n - 64 ? [0, -n] : [0]) for (const oy of y < 64 ? [0, n] : y > n - 64 ? [0, -n] : [0]) {
      ctx.beginPath();
      ctx.moveTo(x + ox - dx * l / 2, y + oy - dy * l / 2);
      ctx.quadraticCurveTo(x + ox - dy * b, y + oy + dx * b, x + ox + dx * l / 2, y + oy + dy * l / 2);
      ctx.stroke();
    }
  }
  const lattice = [8, 16, 32].map((k) => ({ k, v: Array.from({ length: k * k }, next) }));
  const cloud = (x: number, y: number) => {
    let sum = 0;
    lattice.forEach(({ k, v }, i) => {
      const X = (x / n) * k, Y = (y / n) * k, a = Math.floor(X), b = Math.floor(Y);
      const p = smooth(0, 1, X - a), q = smooth(0, 1, Y - b), A = (a + 1) % k, B = ((b + 1) % k) * k;
      sum += mix(mix(v[b * k + a], v[b * k + A], p), mix(v[B + a], v[B + A], p), q) * [0.55, 0.3, 0.15][i];
    });
    return sum;
  };
  const image = ctx.getImageData(0, 0, n, n);
  for (let i = 0; i < n * n; i++) {
    image.data[i * 4 + 1] = Math.round(60 + 135 * ((next() + next()) / 2));
    image.data[i * 4 + 2] = Math.round(255 * clamp((cloud(i % n, Math.floor(i / n)) - 0.5) * 1.6 + 0.5));
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

export const tear = define({
  id: 'tear',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.455,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: () => '一張海報從邊緣撕成兩半，露出底下另一張',
});
