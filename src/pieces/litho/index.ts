import {
  GL, Sim, at, clamp, color, curves, define, linear, media, mediaKit, mix, noise1, num, pick, quadVert, smooth,
  type Host, type MediaKit, type Plate, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { LITHO_DT, LITHO_LET, lithoGlow, lithoHand, lithoHandle, type LithoHand, type LithoPose, type LithoReach } from './lamp';
import { lithoShards } from './shards';
import { LITHO_LOOKS, lithoBlurFrag, lithoCrackFrag, lithoCrackVert, lithoHorizonFrag, lithoMergeFrag, lithoRoomFrag, lithoSandFrag, lithoSlopeFrag, lithoThickFrag } from './shaders';

/**
 * Litho: a photograph kept in nothing but the thickness of an unglazed porcelain plate. From the front it is
 * a white landscape; the picture only exists while a lamp stands behind it. Both looks come from one height
 * field: thickness is the logarithm of the tone, and the light from behind is weakened by that thickness again.
 */
const params = {
  picture: media('', '圖片', { hint: '明暗會換算成瓷的厚薄，彩色圖以亮度計' }),
  shape: pick('plate', '瓷片形狀', { plate: '方板', disc: '圓盤' }),
  pieces: num(1, '裂成幾片', { min: 1, max: 12, step: 1, hint: '1 = 完整；5 片以上會缺一塊，直接看見燈' }),
  depth: num(0.5, '浮雕深度', { min: 0, max: 1, hint: '只影響正面的起伏和影子，透光的明暗不變' }),
  soft: num(0.24, '透光擴散', { min: 0, max: 1, hint: '光在瓷裡往旁邊散開多少；高 = 糯、低 = 銳利' }),
  grain: num(0.5, '素坯粗細', { min: 0, max: 1, hint: '沒上釉的表面有多粗' }),
  side: num(-68, '側光方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值從左邊來' }),
  rake: num(12, '側光高度', { min: 5, max: 35, step: 1, unit: '°', hint: '越低，影子越長、起伏越明顯' }),
  kelvin: num(3150, '燈絲溫度', { min: 2000, max: 4500, step: 50, unit: 'K', hint: '低 = 偏橘，3400 = 中性白' }),
  spot: num(0.3, '光圈大小', { min: 0.15, max: 1, hint: '尋找時燈離瓷片多近；越小，一次只看見一小塊' }),
  hunt: num(2.1, '尋找多久', { min: 0.6, max: 5, step: 0.1, unit: '秒', hint: '燈在背後摸索的時間，之後才整片亮起' }),
  turn: num(17, '擺放角度', { min: -35, max: 35, step: 1, unit: '°', hint: '0 = 正對鏡頭' }),
  cord: color('#f0240a', '電線與燈座'),
};
type LithoOptions = Values<typeof params>;

function score(o: { hunt: number }): Score {
  const a = 1.0, H = o.hunt, pull = a + H, hold = pull + 2.7, end = hold + 1.95;
  const cold = 0.14;
  return {
    tracks: {
      sun: { label: '側光', count: 1, keys: [
        { t: 0, v: 1, e: [0.5, 0.05, 0.6, 1] }, { t: a + 0.2, v: 0, e: 'hold' },
        { t: hold + 0.42, v: 0, e: [0.5, 0.12, 0.4, 1] }, { t: end - 0.03, v: 1 },
      ] },
      heat: { label: '燈絲', count: 1, keys: [
        { t: 0.3, v: cold, e: [0.4, 0, 0.3, 1] }, { t: 0.95, v: 0.92, e: 'linear' }, { t: pull - 0.36, v: 0.9, e: curves.swing }, { t: pull - 0.02, v: 0.44, e: [0.1, 0.8, 0.3, 1] },
        { t: pull + 0.17, v: 1.16, e: curves.swing }, { t: pull + 0.7, v: 1, e: 'hold' }, { t: hold + 0.02, v: 1, e: [0.25, 0.4, 0.4, 1] }, { t: hold + 0.8, v: cold },
      ] },
      stow: { label: '收燈', count: 1, keys: [
        { t: 0.22, v: 1, e: curves.swing }, { t: 0.5, v: 1.16, e: [0.55, 0, 0.2, 1] }, { t: a + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.12, v: 0, e: [0.6, 0, 0.2, 1] }, { t: hold + 1.0, v: 1.08, e: curves.swing }, { t: end - 0.1, v: 1 },
      ] },
      x: { label: '燈左右', count: 1, keys: [
        { t: a, v: 0.66, e: [0.3, 0.3, 0.5, 1] }, { t: a + 0.22 * H, v: 0.44, e: [0.7, 0, 0.2, 1] }, { t: a + 0.48 * H, v: -0.66, e: [0.3, 0.2, 0.6, 1] }, { t: a + 0.66 * H, v: -0.5, e: [0.7, 0, 0.25, 1] },
        { t: a + 0.88 * H, v: 0.12, e: curves.swing }, { t: pull, v: 0.06, e: [0.2, 0.7, 0.3, 1] }, { t: pull + 0.42, v: -0.62, e: [0.45, 0, 0.55, 1] },
        { t: pull + 0.98, v: 0.46, e: [0.45, 0, 0.55, 1] }, { t: pull + 1.6, v: -0.3, e: [0.45, 0, 0.55, 1] }, { t: pull + 2.2, v: 0.16, e: [0.45, 0, 0.55, 1] }, { t: hold + 0.1, v: 0 },
      ] },
      y: { label: '燈高低', count: 1, keys: [
        { t: a, v: -0.3, e: [0.3, 0.3, 0.5, 1] }, { t: a + 0.24 * H, v: -0.5, e: [0.7, 0, 0.25, 1] }, { t: a + 0.44 * H, v: 0.3, e: [0.3, 0.2, 0.6, 1] }, { t: a + 0.66 * H, v: 0.12, e: [0.7, 0, 0.25, 1] },
        { t: a + 0.86 * H, v: -0.2, e: curves.swing }, { t: pull, v: -0.26, e: [0.2, 0.7, 0.3, 1] }, { t: pull + 0.5, v: 0.05, e: curves.swing }, { t: hold, v: 0 },
      ] },
      back: { label: '燈的距離', count: 1, keys: [
        { t: pull - 0.42, v: 0, e: curves.swing }, { t: pull - 0.03, v: -0.1, e: [0.3, 0, 0.2, 1] }, { t: pull + 0.36, v: 1.1, e: curves.swing }, { t: pull + 0.95, v: 1 },
      ] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: curves.swing }, { t: pull + 0.2, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.3, v: 0.35, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: a - 0.05, label: '進到背後' }, { t: pull, label: '拉開' }, { t: pull + 0.36, label: '整片亮起' }, { t: hold + 0.6, label: '側光升起' }],
    hold,
    end,
  };
}

/** Darkest tone the clay can hold, as a share of the brightest: about what 3 mm of porcelain do. */
const LITHO_FLOOR = 1 / 50;
const LITHO_EYE = 5; // distance of the camera in half picture heights: 60 mm on full frame

function mount(host: Host<LithoOptions>): Renderer {
  host.plate('picture'); // so the stand-in has it even when there is no graphics card
  const g = new GL(host.canvas());
  const { gl } = g;
  const room = g.program(quadVert, lithoRoomFrag);
  const thick = g.program(quadVert, lithoThickFrag);
  const blur = g.program(quadVert, lithoBlurFrag);
  const sand = g.program(quadVert, lithoSandFrag);
  const merge = g.program(quadVert, lithoMergeFrag);
  const horizon = g.program(quadVert, lithoHorizonFrag);
  const slope = g.program(quadVert, lithoSlopeFrag);
  const crack = g.program(lithoCrackVert, lithoCrackFrag);

  const raw = g.target(4, 4, { float: true });
  const thickMap = g.target(4, 4, { float: true });
  const near = [0, 1].map(() => g.target(4, 4, { float: true }));
  const skin = [0, 1].map(() => g.target(4, 4, { float: true }));
  const wide = [0, 1].map(() => g.target(4, 4, { float: true }));
  const sky = [0, 1].map(() => g.target(4, 4, { float: true }));
  const skyMap = g.target(4, 4, { float: true });
  const reliefMap = g.target(4, 4, { float: true });
  const slopeMap = g.target(4, 4, { float: true });
  const crackMap = g.target(4, 4, { float: true });
  let shards: Tex = g.texture({ data: new Uint8Array([128, 128, 0, 255]), width: 1, height: 1, channels: 4 });

  /* The picture as an sRGB texture: the card turns it into linear light before it filters anything. */
  const pictureTex: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let version = -1;
  let gain = 1;
  const meter = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  /** Light metering: the brightest patch of the picture becomes the thinnest clay. A film keeps the level of its first frame. */
  function measure(c: HTMLCanvasElement) {
    const n = 32;
    meter.canvas.width = meter.canvas.height = n;
    meter.drawImage(c, 0, 0, n, n);
    const d = meter.getImageData(0, 0, n, n).data, tones: number[] = [];
    for (let i = 0; i < d.length; i += 4) tones.push(0.2126 * (d[i] / 255) ** 2.2 + 0.7152 * (d[i + 1] / 255) ** 2.2 + 0.0722 * (d[i + 2] / 255) ** 2.2);
    tones.sort((a, b) => a - b);
    gain = clamp(0.97 / Math.max(tones[Math.floor(tones.length * 0.98)], 1e-3), 1, 2.4);
  }

  let hw = 1, hh = 0.7, radius = 0.02, disc = false, relief = 0.05;
  let crop: [number, number] = [1, 1];
  const target: [number, number] = [0, 0];
  let home: [number, number, number] = [1.3, 0, 0.4];
  let size = 0.08;
  let sim: Sim<LithoHand> | null = null;

  const mips = (t: Target) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };

  /** Turns the picture into clay. Everything here depends on the picture and the plate, never on time. */
  function throwClay(p: Plate) {
    const o = host.opts;
    if (version !== p.version) {
      version = p.version;
      gl.bindTexture(gl.TEXTURE_2D, pictureTex.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // nothing there = no light = thick
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    }
    const [pw, ph] = [p.canvas.width * crop[0], p.canvas.height * crop[1]];
    const k = Math.min(1, 1200 / Math.max(pw, ph));
    const W = Math.max(8, Math.round(pw * k)), H = Math.max(8, Math.round(ph * k));
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.resize(thickMap, W, H);
    g.begin(thickMap, null);
    thick.use({ picture: pictureTex, crop, texel: [0.75 / (W / crop[0]), 0.75 / (H / crop[1])], floorTone: LITHO_FLOOR, gain, lod: Math.log2(1 / k) });
    g.draw();
    g.resize(raw, W, H);
    for (let i = 0; i < 2; i++) {
      g.begin(raw, null); sand.use({ src: thickMap, dir: [1.3 / W, 0] }); g.draw();
      g.begin(thickMap, null); sand.use({ src: raw, dir: [0, 1.3 / H] }); g.draw();
    }
    const spread = (pair: Target[], share: number, sigma: number, from = thickMap) => {
      const w = Math.max(4, Math.round(W * share)), h = Math.max(4, Math.round(H * share)), s = sigma / 3.4 / 2;
      pair.forEach((t) => g.resize(t, w, h));
      g.begin(pair[1], null); blur.use({ src: from, dir: [s / hw, 0] }); g.draw();
      g.begin(pair[0], null); blur.use({ src: pair[1], dir: [0, s / hh] }); g.draw();
    };
    spread(skin, 1, 0.0019); // firing rounds every edge
    mips(skin[0]);
    spread(near, 0.5, 0.004 + 0.022 * o.soft);
    spread(wide, 0.25, 0.05);
    g.resize(reliefMap, W, H);
    g.begin(reliefMap, null);
    merge.use({ thick: skin[0], near: near[0], wide: wide[0] });
    g.draw();
    mips(reliefMap);

    const az = (o.side * Math.PI) / 180;
    g.resize(skyMap, Math.round(W / 2), Math.round(H / 2));
    g.begin(skyMap, null);
    horizon.use({ thick: skin[0], toward: [Math.sin(az), Math.cos(az)], size: [hw, hh], relief, texels: W / (2 * hw) });
    g.draw();
    spread(sky, 0.5, 0.0055, skyMap); // a soft box throws no hard shadow
    g.resize(slopeMap, W, H);
    g.begin(slopeMap, null);
    slope.use({ thick: skin[0], horizon: sky[0], size: [hw, hh], texel: [1 / W, 1 / H], relief, grain: o.grain });
    g.draw();
    mips(slopeMap);
  }

  function breakPlate() {
    const o = host.opts;
    gl.deleteTexture(shards.tex);
    if (o.pieces < 2) {
      shards = g.texture({ data: new Uint8Array([128, 128, 0, 255]), width: 1, height: 1, channels: 4 });
      return;
    }
    const made = lithoShards(hw, hh, Math.round(o.pieces), o.seed, disc);
    shards = g.texture(made.map);
    const k = 1100 / Math.max(hw, hh);
    g.resize(crackMap, Math.round(hw * k), Math.round(hh * k));
    g.begin(crackMap, [1, 1, 1, 1]);
    const mesh = g.mesh({ at: { size: 2, data: made.at }, ends: { size: 4, data: made.ends } }, ['at', 'ends']);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    gl.blendFunc(gl.ONE, gl.ONE);
    crack.use({ size: [hw, hh] });
    g.draw(mesh);
    gl.blendEquation(gl.FUNC_ADD);
    g.blend('off');
    mesh.dispose();
  }

  /** Distances of the lamp, measured by the plate. */
  const span = () => {
    const s = Math.sqrt(hw * hh);
    return { near: s * mix(0.14, 1, host.opts.spot ** 1.3), far: Math.hypot(hw, hh) * 0.92 };
  };
  const scripted = (time: number, out: LithoPose): LithoPose => {
    const s = host.score, t = clamp(time, 0, s.end), { near: n, far: f } = span();
    const stow = at(s, 'stow', t);
    const spot = (u: number): [number, number] => {
      const k = at(s, 'stow', u);
      return [mix(at(s, 'x', u) * hw, home[0], k), mix(at(s, 'y', u) * hh, home[1], k)];
    };
    const [x, y] = spot(t), [px] = spot(t - 0.13), [qx] = spot(t - 0.3);
    out.x = x;
    out.y = y;
    out.z = Math.max(n * 0.6, mix(mix(n, f, at(s, 'back', t)), home[2], stow));
    out.heat = at(s, 'heat', t);
    out.sun = at(s, 'sun', t);
    out.tilt = clamp((px - x) * 0.55 - (qx - px) * 0.3, -0.4, 0.4);
    out.orbit = at(s, 'camera', t);
    return out;
  };

  /** Where the camera stands, and which way its picture runs. */
  const view = { eye: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], ahead: [0, 0, -1] };
  function look(orbit: number, clock: number) {
    const sway = noise1(clock * 0.23, 3) * 0.012;
    const yaw = ((host.opts.turn * (1 - 0.42 * orbit)) * Math.PI) / 180 + sway, pitch = 0.085 - 0.02 * orbit;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const D = LITHO_EYE * (1 - 0.035 * orbit);
    view.ahead = [-sy * cp, -sp, -cy * cp];
    view.right = [cy, 0, -sy];
    view.up = [-sy * sp, cp, -cy * sp];
    view.eye = [target[0] - view.ahead[0] * D, target[1] - view.ahead[1] * D, -view.ahead[2] * D];
  }
  const aim = (x: number, y: number, z: number): [number, number] => {
    const a = host.width / host.height, u = ((x * 2 - 1) * a) / LITHO_EYE, v = (1 - y * 2) / LITHO_EYE;
    const d = [0, 1, 2].map((i) => view.ahead[i] + view.right[i] * u + view.up[i] * v);
    const s = (-z - view.eye[2]) / d[2];
    return [view.eye[0] + d[0] * s, view.eye[1] + d[1] * s];
  };

  const open: LithoPose = { x: 0, y: 0, z: 1, heat: 0, sun: 0, tilt: 0, orbit: 0 }, close = { ...open }, now = { ...open };

  return {
    layout(changed) {
      const o = host.opts, a = host.width / host.height;
      const any = (...k: string[]) => changed.has('*') || changed.has('size') || k.some((n) => changed.has(n));
      const tall = a < 1.12;
      let rest = home;
      disc = o.shape === 'disc';
      if (disc) {
        hw = hh = radius = tall ? Math.min(0.8 * a, 0.8) : Math.min(0.8, 0.7 * a);
        crop = a > 1 ? [1 / a, 1] : [1, a];
      } else {
        const f = tall ? 0.79 : 0.75;
        hw = f * a;
        hh = f;
        radius = 0.018;
        crop = [1, 1];
      }
      relief = 0.012 + 0.085 * o.depth;
      size = clamp(0.3 * Math.sqrt(hw * hh) * 0.3, 0.05, 0.085);
      if (tall) {
        // No room at the side: the lamp waits above the rim.
        target[0] = 0;
        target[1] = disc ? 0.06 : 0.09;
        rest = [hw * 0.42, hh + size * 2, 0.3];
      } else {
        const free = a - hw;
        target[0] = free * 0.52;
        target[1] = -0.03;
        rest = [hw + free * 0.72, hh * 0.1, 0.35];
      }
      // The lamp waits at the same place of the picture however the plate is turned.
      look(0, 0);
      home = [...aim(((rest[0] - target[0]) / a + 1) / 2, (1 - rest[1] + target[1]) / 2, rest[2]), rest[2]];
      if (any('shape', 'pieces', 'seed')) breakPlate();
      const p = host.plate('picture');
      if (any('picture', 'media')) measure(p.canvas);
      if (any('shape', 'depth', 'soft', 'grain', 'side', 'picture', 'media') || version !== p.version) throwClay(p);
      const reach: LithoReach = { hw, hh, low: size * 1.7 - hh, ...span(), aim, home, exit: o.exit, sun: 1, pose: scripted };
      look(0.4, 0);
      sim = new Sim<LithoHand>({ dt: LITHO_DT, every: 60, init: lithoHand, clone: (s) => ({ ...s }), advance: (s, t, input) => lithoHandle(s, t, input, reach) }, host.input);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const p = host.plate('picture');
      if (p.version !== version) throwClay(p); // a film: new clay every frame
      const held = host.input.touches.length && sim ? sim.at(clock) : null;
      const shutter = 0.5 / 24;
      if (held && held.mode) {
        // The exposure of a hand ends now: nobody knows where it goes next.
        for (const k of ['x', 'y', 'z', 'heat', 'sun', 'tilt', 'orbit'] as const) now[k] = open[k] = close[k] = held[k];
        open.x -= held.vx * shutter; open.y -= held.vy * shutter; open.z -= held.vz * shutter; open.tilt -= held.vt * shutter;
      } else {
        const m = Math.min(t, o.exit ? host.score.end : host.score.hold);
        scripted(m, now);
        scripted(m - shutter / 2, open);
        scripted(m + shutter / 2, close);
      }
      look(now.orbit, clock);

      const heat = Math.max(0, now.heat), burn = 1 + 0.012 * noise1(clock * 7, 9) * smooth(0.5, 1, heat);
      const glow = lithoGlow(mix(980, o.kelvin, Math.min(1, heat) ** 1.6), 3400);
      // The iris closes for a lamp right behind the plate, but never quite far enough.
      const s = span(), power = 1.86 * heat ** 2.2 * burn * mix(1, 2.9, clamp((s.far - now.z) / (s.far - s.near)));
      const az = (o.side * Math.PI) / 180, slopeOf = Math.tan((o.rake * Math.PI) / 180);
      const sun = Math.max(0, now.sun);
      const aspect = host.width / host.height;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      g.begin(null, null);
      room.use({
        relief: reliefMap, slope: slopeMap, cracks: crackMap, shards,
        eye: view.eye, right: view.right, up: view.up, ahead: view.ahead, lens: [aspect / LITHO_EYE, 1 / LITHO_EYE],
        plate: [hw, hh, radius, disc ? 1 : 0], body: [0.032, relief, -Math.log(LITHO_FLOOR), 0.25 + 0.6 * o.soft],
        broken: [0.0035, 0.09, o.pieces >= 2 ? 1 : 0, 0],
        lampA: [open.x, open.y, open.z, open.tilt], lampB: [close.x, close.y, close.z, close.tilt],
        flame: [glow[0] * power, glow[1] * power, glow[2] * power, size],
        key: [Math.sin(az), Math.cos(az), slopeOf * sun, 0.245 / Math.sin(Math.atan(slopeOf)) * smooth(0, 0.06, sun)],
        cord: linear(o.cord), texels: reliefMap.height / (2 * hh), pixel: 2 / (LITHO_EYE * host.height * (g.canvas.height / host.height)),
        bodies: still ? LITHO_LOOKS : Math.max(2, Math.round(5 * quality)),
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

/** Without a graphics card the plate shows its white side, then its picture. */
const lithoKit: MediaKit = (changed) => {
  const kit = mediaKit(changed);
  let shown: Parameters<typeof kit.get>[1] = '';
  let blank: HTMLCanvasElement | null = null;
  return {
    get(key, src, w, h, scale) {
      if (key === 'picture') shown = src;
      if (key !== 'from') return kit.get('picture', shown, w, h, scale);
      if (!blank) {
        blank = document.createElement('canvas');
        const c = blank.getContext('2d')!;
        c.fillStyle = '#d6d6d3';
        c.fillRect(0, 0, blank.width, blank.height);
      }
      return { canvas: blank, version: 1 };
    },
    standin: kit.standin,
  };
};

export const litho = define({
  id: 'litho',
  params,
  score,
  mount,
  media: lithoKit,
  poster: 0.72,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: LITHO_LET.over,
  say: () => '',
});
