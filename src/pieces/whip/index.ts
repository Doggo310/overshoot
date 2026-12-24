import {
  GL, Sim, clamp, color, curves, define, linear, media, mediaKit, num, pick, quadVert, smooth, stream,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { whipBay, whipBox, whipLampSlots, whipLamps, whipPlan, whipSlots, type WhipPlan } from './hall';
import { whipHands, whipLook, whipPlane, whipPose, whipScript, whipView, type WhipFrame, type WhipHand, type WhipPose, type WhipRig } from './rig';
import { WHIP_MOST, whipCombFrag, whipFilmFrag, whipHallFrag, whipHallVert, whipLampFrag, whipLampVert, whipRestFrag } from './shaders';

/**
 * Whip: two pictures hang in one dark hall as large light boxes, and an operator throws the camera from one to
 * the other. The way back is the lens: it zooms out until both are in the room, then crashes into the first.
 * Every frame is exposed for real: the hall is drawn once, and each pixel walks its own curved path through it.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  way: pick('right', '甩的方向', { right: '往右', left: '往左' }),
  gap: num(2.4, '兩張圖的距離', { min: 1.6, max: 4, step: 0.1, unit: '幅', hint: '以畫面寬度計；越遠，拖影越長' }),
  weight: num(0.45, '雲台重量', { min: 0, max: 1, hint: '輕：起步快、停得脆；重：蓄力久、收得慢' }),
  over: num(0.035, '甩過頭', { min: 0, max: 0.1, step: 0.005, hint: '衝過目標多少才拉回來，以整段行程計' }),
  roll: num(1, '側傾', { min: 0, max: 2.5, step: 0.05, hint: '甩動時肩膀帶出的歪斜與弧線' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 每格都清楚' }),
  rolling: num(12, '捲簾快門', { min: 0, max: 30, step: 1, unit: '毫秒', hint: '由上往下讀完一格的時間；越久，直線甩得越斜' }),
  focus: num(0.6, '追焦', { min: 0, max: 1.5, step: 0.05, hint: '停下時失焦多少，再來回找到焦點' }),
  lights: num(1, '場燈', { min: 0, max: 2, step: 0.05, hint: '燈點拉出的光線有多亮' }),
  lamp: color('#fff6ec', '燈光顏色'),
  red: color('#f0240a', '燈管顏色', { hint: '立在兩張圖之間的三支燈管' }),
};

function score(o: Values<typeof params>): Score {
  const w = o.weight;
  const go = o.wait;
  const throwAt = go + 0.27 + 0.16 * w;            // the lean ends, the shoulder commits
  const reach = throwAt + 0.27 + 0.13 * w;         // farthest point past the picture
  const back = reach + 0.2 + 0.16 * w;
  const lock = back + 0.42 + 0.26 * w;
  const hold = lock + 1.8;
  const mid = throwAt + (reach - throwAt) * 0.45;
  const lean = 0.075 / o.gap;
  const wide = hold + 0.52, crash = hold + 1.0, tight = hold + 1.34, end = hold + 1.78;
  return {
    tracks: {
      pan: { label: '搖鏡', count: 1, keys: [
        { t: go, v: 0, e: [0.2, 0.42, 0.35, 1] }, { t: throwAt, v: -lean, e: [0.6, 0, 0.25, 1] },
        { t: reach, v: 1 + o.over, e: [0.45, 0, 0.35, 1] }, { t: back, v: 1 - o.over * 0.24, e: [0.45, 0, 0.4, 1] }, { t: lock, v: 1, e: 'hold' },
        { t: hold + 0.12, v: 1, e: [0.5, 0, 0.3, 0.86] }, { t: wide, v: 0.57, e: 'linear' }, { t: crash, v: 0.47, e: [0.55, 0.08, 0.35, 1] }, { t: tight, v: 0 },
      ] },
      tilt: { label: '俯仰', count: 1, unit: '半幅', keys: [
        { t: go, v: 0, e: curves.swing }, { t: throwAt + 0.02, v: 0.05 + 0.03 * w, e: [0.5, 0, 0.4, 1] }, { t: mid + 0.02, v: -0.3, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.05, v: 0.13, e: [0.45, 0, 0.35, 1] }, { t: back + 0.09, v: -0.035, e: [0.45, 0, 0.4, 1] }, { t: lock + 0.08, v: 0, e: 'hold' },
        { t: hold + 0.1, v: 0, e: curves.swing }, { t: wide + 0.2, v: -0.5, e: curves.swing }, { t: tight, v: 0 },
      ] },
      roll: { label: '側傾', count: 1, unit: '°', keys: [
        { t: go + 0.05, v: 0, e: curves.swing }, { t: throwAt + 0.04, v: -0.7 * o.roll, e: [0.5, 0, 0.4, 1] }, { t: mid + 0.03, v: 3.4 * o.roll, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.1, v: -1.1 * o.roll, e: [0.45, 0, 0.35, 1] }, { t: back + 0.14, v: 0.25 * o.roll, e: [0.45, 0, 0.4, 1] }, { t: lock + 0.1, v: 0, e: 'hold' },
        { t: hold + 0.25, v: 0, e: curves.swing }, { t: wide + 0.15, v: -1.2 * o.roll, e: curves.swing }, { t: tight + 0.06, v: 0 },
      ] },
      focus: { label: '失焦', count: 1, keys: [
        { t: throwAt, v: 0, e: curves.swing }, { t: mid + 0.04, v: 1, e: 'linear' }, { t: reach - 0.02, v: 1, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.24, v: -0.42, e: [0.5, 0, 0.4, 1] }, { t: reach + 0.42, v: 0.16, e: [0.5, 0, 0.4, 1] }, { t: lock, v: 0, e: 'hold' },
        { t: crash, v: 0, e: curves.swing }, { t: tight - 0.04, v: 0.75, e: [0.4, 0, 0.3, 1] }, { t: end - 0.06, v: 0 },
      ] },
      zoom: { label: '焦距', count: 1, keys: [
        { t: hold, v: 0, e: [0.25, 0.4, 0.4, 1] }, { t: hold + 0.15, v: -0.045, e: [0.6, 0, 0.2, 1] }, { t: wide, v: 0.97, e: [0.3, 0.3, 0.6, 1] },
        { t: crash, v: 1, e: [0.7, 0, 0.3, 1] }, { t: tight, v: -0.07, e: [0.4, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      hand: { label: '手持', count: 1, keys: [
        { t: go, v: 0, e: curves.swing }, { t: throwAt, v: 0.5, e: 'linear' }, { t: reach + 0.1, v: 1, e: 'linear' }, { t: back + 0.1, v: 1, e: curves.swing }, { t: lock + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.1, v: 0, e: curves.swing }, { t: wide, v: 0.8, e: 'linear' }, { t: crash, v: 0.8, e: curves.swing }, { t: end - 0.04, v: 0 },
      ] },
    },
    marks: [{ t: throwAt, label: '甩出' }, { t: reach, label: '衝過頭' }, { t: lock, label: '鎖定' }, { t: wide, label: '拉開' }, { t: crash, label: '急推' }],
    hold,
    end,
  };
}

const WHIP_NODAL = 0.5;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const hall = g.program(whipHallVert, whipHallFrag);
  const lamps = g.program(whipLampVert, whipLampFrag);
  const film = g.program(quadVert, whipFilmFrag);
  const comb = g.program(quadVert, whipCombFrag);
  const rest = g.program(quadVert, whipRestFrag);
  const finest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  const random = stream(7);
  const dust = g.texture({ data: Uint8Array.from({ length: 256 * 256 }, () => random() * 256), width: 256, height: 256, channels: 1 }, { repeat: true });

  /* The hall is drawn with multisampling and resolved into a texture that the exposure reads. */
  const view = g.target(4, 4, { float: true });
  const combed = g.target(4, 4, { float: true });
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const most = (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0;
  let stageW = 0, stageH = 0;
  const sizeStage = (w: number, h: number) => {
    if (w === stageW && h === stageH) return;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, most), format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, most), gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  /* Plates are kept as sRGB textures: the card turns them into linear light before it filters anything. */
  const plates: Record<string, Tex & { version: number }> = {};
  const plate = (key: string): Tex => {
    const p = host.plate(key);
    const t = (plates[key] ??= { tex: gl.createTexture()!, width: 0, height: 0, version: -1 });
    if (t.version === p.version) return t;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // see-through pictures stand on black
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    return Object.assign(t, { width: p.canvas.width, height: p.canvas.height, version: p.version });
  };

  let plan: WhipPlan = whipPlan(1.6, 1, 8, 0.2);
  let bay: Mesh | null = null;
  let box: Mesh | null = null;
  let dots: Mesh | null = null;
  const frame: WhipFrame = { pitch: 1, halfX: 0.2, halfY: 0.13 };
  const rig: WhipRig = { nodal: WHIP_NODAL, tanX: 0.2, tanY: 0.13, open: 4, back: 1.5 };

  /** A long lens, so that a small turn moves the picture a long way. Every shape of frame sees about as much of the hall. */
  function build() {
    const { gap, way } = host.opts;
    const aspect = clamp(host.width / host.height, 0.3, 3.4);
    rig.tanY = Math.sqrt(0.0285 / aspect);
    rig.tanX = rig.tanY * aspect;
    frame.halfX = Math.atan(rig.tanX);
    frame.halfY = Math.atan(rig.tanY);
    const pitch = gap * 2 * frame.halfX;
    frame.pitch = way === 'left' ? -pitch : pitch;
    plan = whipPlan(aspect, pitch, 1 / rig.tanY + WHIP_NODAL, frame.halfX);
    // Zoomed out, both pictures fit; a frame that would get absurdly wide shows most of them.
    rig.open = Math.min(1.25, Math.tan(Math.min(1.3, pitch / 2 + frame.halfX * 1.2))) / rig.tanX;
    rig.back = plan.radius * 0.12;
    for (const m of [bay, box, dots]) m?.dispose();
    bay = g.mesh(whipBay(plan), whipSlots);
    box = g.mesh(whipBox(aspect, plan.radius), whipSlots);
    dots = g.mesh(whipLamps(plan), whipLampSlots);
  }

  /* ---- the camera ---- */
  const script = (t: number, out: WhipPose) => whipScript(host.score, Math.min(t, host.score.end), frame, host.opts.seed, out);
  let sim: Sim<WhipHand> | null = null;
  let simKey = '';
  const pose = whipPose();
  let leaving = false;
  /** The pose at time t, and what is known about the moment around it when a hand is on the camera. */
  let held: WhipHand | null = null;
  const poseAt = (t: number, out: WhipPose): WhipPose => {
    if (!held) return script(leaving ? t : Math.min(t, host.score.hold), out);
    const d = t - heldAt;
    Object.assign(out, held.pose);
    out.yaw += held.dy * d;
    out.tilt += held.dt * d;
    out.roll += held.dr * d;
    out.wide += held.dw * d;
    return out;
  };
  let heldAt = 0;

  const views = [whipView(), whipView(), whipView()];
  const toView = [0, 1, 2].map(() => new Float32Array(9));
  const toPlate = [0, 1, 2].map(() => new Float32Array(9));
  /** Three moments to a quadratic in time over -1..1. */
  const fit = (m: Float32Array[]) => {
    for (let i = 0; i < 9; i++) {
      const a = m[0][i], b = m[1][i], c = m[2][i];
      m[0][i] = b;
      m[1][i] = (c - a) / 2;
      m[2][i] = (c + a) / 2 - b;
    }
    const k = 1 / m[0][8];
    for (const q of m) for (let i = 0; i < 9; i++) q[i] *= k;
  };
  const walk = (m: Float32Array[], x: number, y: number, t: number, out: number[]) => {
    const f = (i: number) => { const e = (k: number) => m[0][k] + t * (m[1][k] + t * m[2][k]); return e(i) * x + e(3 + i) * y + e(6 + i); };
    const z = Math.max(0.12, f(2));
    out[0] = f(0) / z;
    out[1] = f(1) / z;
    return out;
  };
  const spot = [0, 0], first = [0, 0];

  return {
    layout(changed) {
      if (['*', 'size', 'gap', 'way'].some((k) => changed.has(k))) build();
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const key = JSON.stringify([o.gap, o.way, o.weight, o.over, o.roll, o.seed, host.width / host.height, s.hold, s.tracks]);
      if (key !== simKey || !sim) {
        simKey = key;
        sim = new Sim<WhipHand>(whipHands((q, out) => script(Math.min(q, host.score.hold), out), () => frame, () => host.opts), host.input);
      }
      leaving = t === clock && t > s.hold;
      const plan_ = plan;
      const side = plan_.pitch;
      const hand = host.input.touches.length ? sim.at(leaving ? 0 : clock) : null;
      held = hand?.live ? hand : null;
      heldAt = Math.floor(clock / (1 / 240) + 1e-6) / 240;
      const now = held ? clock : t;
      poseAt(now, pose);

      const pics = [plate('from'), plate('to')];
      const nearest = Math.round(pose.yaw / side);
      const front = pics[((nearest % 2) + 2) % 2];
      const off = Math.abs(pose.yaw - nearest * side) / (2 * frame.halfX);
      const W = g.canvas.width, H = g.canvas.height;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (off < 1e-7 && !pose.tilt && !pose.roll && !pose.wide && !pose.focus && !pose.sway && !pose.lift) {
        g.begin(null);
        rest.use({ plate: front });
        g.draw();
        return;
      }

      /* Three moments: when the first row opens, now, and when the last row closes. */
      const open = o.shutter / 360 / 24, read = o.rolling / 1000;
      const half = Math.max(1e-4, (open + read) / 2);
      const lo = leaving ? s.hold : 0, hi = held ? 1e9 : leaving ? s.end : s.hold;
      [-1, 0, 1].forEach((k) => whipLook(poseAt(clamp(now + k * half, lo, hi), pose), rig, views[k + 1]));
      poseAt(now, pose);
      const mid = views[1];
      const A = mid.axes;
      const reach = plan_.radius - WHIP_NODAL;
      const c = [0, 1, 2].map((i) => mid.eye[i] + A[6 + i] * reach);
      const r = [0, 1, 2].map((i) => A[i] * reach), u = [0, 1, 2].map((i) => A[3 + i] * reach);
      views.forEach((v, i) => whipPlane(v, c, r, u, toView[i]));
      const a = nearest * side, sa = Math.sin(a), ca = Math.cos(a);
      const pc = [sa * plan_.radius, 0, ca * plan_.radius], pr = [ca * plan_.aspect, 0, -sa * plan_.aspect];
      views.forEach((v, i) => whipPlane(v, pc, pr, [0, 1, 0], toPlate[i]));
      fit(toView);
      fit(toPlate);

      /* How far does the picture travel while one row is open, and which part of the hall is seen meanwhile? */
      const share = open / 2 / half, late = read / 2 / half;
      const pixel = [(2 * mid.tx) / W, (2 * mid.ty) / H];
      let runX = 0, runY = 0;
      const box_ = [-mid.tx, -mid.ty, mid.tx, mid.ty];
      const blur = Math.abs(pose.focus) * o.focus * 0.034; // share of half the frame height
      const barrel = 0.07 * smooth(0, 1, pose.wide);
      const swift = Math.abs(toView[1][6]) / mid.tx / half / 2; // frames per second
      const bend = barrel + 0.11 * smooth(1, 7, swift);
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
        const k = 1 + bend * ((x * x + y * y) * 0.5 - 0.25);
        const X = x * (k + blur * 1.2), Y = y * (k + blur * 1.2);
        for (const e of [-1, -0.5, 0, 0.5, 1]) {
          walk(toView, X, Y, e, spot);
          box_[0] = Math.min(box_[0], spot[0]); box_[1] = Math.min(box_[1], spot[1]);
          box_[2] = Math.max(box_[2], spot[0]); box_[3] = Math.max(box_[3], spot[1]);
        }
        walk(toView, X, Y, -share, first);
        walk(toView, X, Y, share, spot);
        runX = Math.max(runX, Math.abs(spot[0] - first[0]) / pixel[0]);
        runY = Math.max(runY, Math.abs(spot[1] - first[1]) / pixel[1]);
      }

      /* As many samples as the streak is long, up to what this frame may cost. */
      const run = Math.hypot(runX, runY);
      const soft = blur * H * 0.5;
      const cap = still ? 56 : Math.round(6 + 10 * quality);
      const samples = Math.round(clamp(Math.max(run < 24 ? run * 1.2 : run / 3, Math.min(soft * soft * 0.8, cap * 0.7)) + (run + soft > 0.4 ? 3 : 1), 1, Math.min(cap, WHIP_MOST)));
      // Between two samples the view itself is averaged: along a fast turn it is drawn with fewer, wider pixels.
      const along = runX > 12 && runY < runX * 0.4 ? clamp(runX / samples / 1.8, 1, still ? 2.5 : 5) : 1;
      // Four samples per pixel in half floats add up: on a large screen the hall is drawn a little coarser.
      const area = ((box_[2] - box_[0]) / pixel[0] / along) * ((box_[3] - box_[1]) / pixel[1]);
      const coarse = Math.max(1, Math.sqrt(area / (still ? 5e6 : 1.2e6 + 1.6e6 * quality)));
      const across = Math.max(1, Math.round(W / along / coarse)), upwards = Math.max(1, Math.round(H / coarse));
      const wideX = (2 * mid.tx) / across, wideY = (2 * mid.ty) / upwards;
      const nl = Math.ceil((-mid.tx - box_[0]) / wideX + 1), nr = Math.ceil((box_[2] - mid.tx) / wideX + 1);
      const nb = Math.ceil((-mid.ty - box_[1]) / wideY + 1), nt = Math.ceil((box_[3] - mid.ty) / wideY + 1);
      const window = [-mid.tx - nl * wideX, -mid.ty - nb * wideY, 0, 0];
      const vw = Math.min(finest, 3072, across + nl + nr), vh = Math.min(finest, 3072, upwards + nb + nt);
      window[2] = window[0] + (across + nl + nr) * wideX;
      window[3] = window[1] + (upwards + nb + nt) * wideY;

      g.resize(view, vw, vh);
      sizeStage(vw, vh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.viewport(0, 0, vw, vh);
      gl.clearColor(0, 0, 0, 1);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const lamp = linear(o.lamp).slice(0, 3), red = linear(o.red).slice(0, 3);
      const deep = Math.floor(Math.log2(Math.max(front.width, front.height)));
      const look = { eye: mid.eye, axes: A, window };
      const h2 = side / 2;
      const [ex, ey, ez, et, ehw, ehh] = plan_.extra;
      const part = 0.46, partY = Math.min(1, (part * plan_.aspect * ehh) / ehw);
      const crop = partY < 1 ? [0.3, (1 - partY) / 2, part, partY] : [0.3, 0, ehw / ehh / plan_.aspect, 1];
      const tubes = plan_.tubes.each.flatMap(([dx, y0, y1]) => [plan_.tubes.x + dx, plan_.tubes.z + dx * 0.5, y0, y1]);
      const shared = {
        ...look, dust, seat: plan_.seat, left: pics[0], right: pics[1], hang: [Math.sin(h2), Math.cos(h2), plan_.radius, plan_.aspect],
        box: [ex, ey, ez], boxed: [Math.cos(et), Math.sin(et), ehw, ehh], crop, tube: tubes,
        door: [plan_.door.x, plan_.door.half, plan_.door.top, plan_.wall], lamp, red, deep: [deep, o.lights > 0 ? Math.min(1.4, 0.35 + 0.65 * o.lights) : 0],
      };
      const heat = 1.6 * smooth(1.5, 6, swift);
      const full = Math.max(Math.abs(Math.atan(window[0])), Math.abs(Math.atan(window[2]))) + 0.12;
      /** Bays or pictures whose slice of the ring can be in view. */
      const each = (shift: number, width: number, fn: (k: number, turn: number[]) => void) => {
        const from = Math.ceil((pose.yaw - full - width) / side - shift), to = Math.floor((pose.yaw + full + width) / side - shift);
        for (let k = from; k <= to; k++) {
          const q = (k + shift) * side;
          const flip = shift && k % 2 ? -1 : 1;
          fn(k, [Math.cos(q), Math.sin(q), flip, 0]);
        }
      };
      const nearAt = (turn: number[]) => [(mid.eye[0] * turn[0] - mid.eye[2] * turn[1]) * turn[2], mid.eye[1], mid.eye[0] * turn[1] + mid.eye[2] * turn[0]];
      const lapse = Math.atan2(plan_.aspect + 0.1, plan_.radius) + 0.05;
      each(0, lapse, (k, turn) => {
        hall.use({ ...shared, turn, near: nearAt(turn), levels: [((k % 2) + 2) % 2, heat, along] });
        g.draw(box!);
      });
      each(0.5, h2, (_, turn) => {
        hall.use({ ...shared, turn, near: nearAt(turn), levels: [0, heat, along] });
        g.draw(bay!);
      });
      gl.depthMask(false);
      g.blend('add');
      each(0.5, h2, (_, turn) => {
        lamps.use({ ...look, turn, dot_: [wideX * 1.3, wideY * 1.1], lamp, red, power: o.lights });
        g.draw(dots!);
      });
      gl.depthMask(true);
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, view.fbo);
      gl.blitFramebuffer(0, 0, vw, vh, 0, 0, vw, vh, gl.COLOR_BUFFER_BIT, gl.NEAREST);

      let seen = view;
      if (run > samples * 0.8) {
        g.resize(combed, vw, vh);
        g.begin(combed);
        comb.use({ view, window: [window[0], window[1], window[2] - window[0], window[3] - window[1]], tangent: [mid.tx, mid.ty], v1: toView[1], stride: share / samples });
        g.draw();
        seen = combed;
      }
      const level = Math.max(0, Math.log2(Math.max(1, (soft * 2) / Math.sqrt(samples))));
      gl.bindTexture(gl.TEXTURE_2D, seen.tex);
      if (level > 0) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, level > 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);

      /* Expose. */
      g.begin(null);
      const sharp = (1 - smooth(0.5, 0.8, off)) * (1 - smooth(0.12, 0.25, Math.abs(pose.wide))) * (1 - smooth(10, 24, run));
      film.use({
        view: seen, plate: front, level, crisp: (1 - smooth(2, 7, run)) * (1 - smooth(0.4, 1.2, soft)), loose: seen === combed ? 0.2 : 1, v0: toView[0], v1: toView[1], v2: toView[2], p0: toPlate[0], p1: toPlate[1], p2: toPlate[2],
        window: [window[0], window[1], 1 / (window[2] - window[0]), 1 / (window[3] - window[1])], px: [1 / W, 1 / H],
        time: [share, late, samples, sharp],
        // A sample off its line would tear a long streak, and there nobody can tell one blur from the other.
        lens: [bend, ((blur * H) / W) * (1 - smooth(8, 30, run)), blur * (1 - smooth(24, 110, run)), 0.3 * smooth(1, 6, swift) + 0.12 * smooth(0, 1, pose.wide)],
      });
      g.draw();
    },
    dispose() {
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      for (const k in plates) gl.deleteTexture(plates[k].tex);
      g.dispose();
    },
  };
}

export const whip = define({
  id: 'whip',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.34,
  ratio: 0.6,
  interactive: 'press',
  settle: 2.4,
  say: () => '',
});
