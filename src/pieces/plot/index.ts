import {
  GL, at, clamp, color, define, font, mix, num, pick, quadVert, rgba, text, Sim,
  type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { plotBlank, plotInk, type PlotBlot, type PlotStretch } from './blot';
import { PLOT_CAP, plotFollow, plotHands, type PlotGait, type PlotHand } from './hand';
import { plotRig, plotSolve, type PlotPose, type PlotRig, type PlotSide } from './rig';
import { plotBlock, plotBreak, plotNothing, plotRoute, plotRows, type PlotLine } from './route';
import { PLOT_BENDS, plotLineFrag, plotLineVert, plotBlotFrag, plotOverFrag, plotPartFrag, plotPartVert, plotPenFrag, plotSheetFrag } from './shaders';

/**
 * Plot: a drawing machine writes words with one line that never leaves the paper. The line runs in circles, and each
 * circle is the largest that fits into the stroke at that place: that is why the letters have edges although nobody
 * drew any. spine.ts finds the circles, route.ts threads them onto one line, rig.ts moves two discs, two cranks and
 * two arms of fixed length so that the pen is where the line is.
 */
const params = {
  text: text('ONE\nLINE', '文字', { max: 30, multiline: true, hint: '不換行時自動排成最滿的樣子' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '字的大小', { min: 0.5, max: 1.05, step: 0.01, unit: '×' }),
  side: pick('auto', '機器位置', { auto: '自動', bottom: '下', right: '右', left: '左', top: '上' }, { hint: '自動：直的畫面在下，橫的在右' }),
  pitch: num(1, '圈距', { min: 0.4, max: 2, step: 0.05, unit: '×', hint: '小：一圈疊一圈，字是實的；大：看得見每一圈' }),
  line: num(1, '線寬', { min: 0.5, max: 2.5, step: 0.05, unit: '×' }),
  pool: num(0.5, '停筆積墨', { min: 0, max: 1, hint: '筆慢下來時線會變粗多少' }),
  near: num(4.4, '特寫倍率', { min: 1, max: 8, step: 0.1, unit: '×', hint: '1 = 從頭到尾都看全景' }),
  wait: num(2.4, '慢畫多久', { min: 0.8, max: 5, step: 0.1, unit: '秒', hint: '加速以前，一圈一圈看得清楚的那一段' }),
  heavy: num(1, '機臂粗細', { min: 0.5, max: 1.8, step: 0.05, unit: '×' }),
  paper: color('#f4f4f2', '紙', { clear: true }),
  ink: color('#0a0a0a', '機器顏色'),
  hot: color('#f0240a', '筆與線'),
};
type Options = Values<typeof params>;

const PLOT_INK = 0.9; // one pass of the pen covers this much, crossings the rest
const PLOT_SLOW = 13; // turns in the slow part, as long as it has its usual length

/** Turns before the machine lets go. */
const plotSlow = (o: Options, turns: number) => Math.min(PLOT_SLOW * (o.wait / 2.4), turns * 0.3);

function score(o: Options, turns: number): Score {
  const slow = plotSlow(o, turns);
  const go = 0.2 + o.wait, cut = go + 0.42, stop = go + 1.62;
  const aside = stop + 0.68, rest = aside + 0.7, hold = rest + 1.4;
  const yank = hold + 0.42, gone = yank + 0.34, back = yank + 0.16, end = back + 0.92;
  return {
    tracks: {
      draw: { label: '畫到第幾圈', unit: '圈', count: 1, keys: [
        { t: 0.16, v: 0, e: [0.6, 0, 0.7, 0.55] }, { t: 0.2 + o.wait * 0.45, v: slow * 0.16, e: [0.4, 0.3, 0.75, 0.55] }, { t: go, v: slow, e: [0.5, 0.02, 0.62, 0.62] }, { t: stop, v: turns },
      ] },
      shot: { label: '鏡頭：0 特寫，1 全景', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: cut, v: 1, e: 'hold' }, { t: end - 0.66, v: 1, e: [0.7, 0, 0.22, 1] }, { t: end, v: 0 }] },
      lift: { label: '提筆', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: stop + 0.12, v: 0, e: [0.2, 1.9, 0.4, 1] }, { t: stop + 0.32, v: 1, e: 'hold' }, { t: end - 0.13, v: 1, e: [0.6, 0, 0.9, 0.6] }, { t: end, v: 0 },
      ] },
      arms: { label: '機臂讓開', count: 1, keys: [
        { t: aside, v: 0, e: [0.62, -0.08, 0.2, 1] }, { t: rest - 0.16, v: 1.035, e: [0.4, 0, 0.5, 1] }, { t: rest + 0.1, v: 1.012, e: [0.4, 0.3, 0.6, 0.8] }, { t: hold, v: 0.955 },
      ] },
      seat: { label: '回到起點', count: 1, keys: [{ t: back, v: 0, e: [0.6, 0, 0.16, 1] }, { t: end - 0.14, v: 1 }] },
      pull: { label: '抽紙', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.6, 1] }, { t: hold + 0.3, v: 0.014, e: 'linear' }, { t: yank, v: 0.016, e: [0.55, 0, 0.7, 0.7] }, { t: gone, v: 1 }] },
    },
    marks: [{ t: 0.16, label: '下筆' }, { t: go, label: '加速' }, { t: cut, label: '切全景' }, { t: stop, label: '停' }, { t: yank, label: '抽紙' }],
    hold,
    end,
  };
}

const PLOT_REVS = [7, -12]; // turns of the discs over the whole drawing; their radii stand in the same ratio, so they roll
const PLOT_SLOTS = [24, 14]; // windows round the rims, in that ratio too: they pass the point of contact in step
const PLOT_OPEN = 1 / 250; // seconds the shutter is open: the arms move, and stay arms
/** How many moments are added up. All divide 255, so the sum is full black even where a target has only 8 bits. */
const PLOT_COPIES = [3, 5, 15, 17, 51];

function mount(host: Host<Options>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lineProg = g.program(plotLineVert, plotLineFrag);
  const partProg = g.program(plotPartVert, plotPartFrag);
  const overProg = g.program(quadVert, plotOverFrag);
  const penProg = g.program(quadVert, plotPenFrag);
  const blotProg = g.program(quadVert, plotBlotFrag);
  const sheetProg = g.program(quadVert, plotSheetFrag);
  // Playing, 8 bits are enough (see PLOT_COPIES) and cost half; a still has long soft edges and gets 16.
  const pads = [false, true].map((float) => [g.target(4, 4, { float }), g.target(4, 4, { float })]);
  /* The ink that is dry, see dry(). */
  let blot: PlotBlot | null = null, sheet: Tex | null = null;
  let bytes = new Uint8Array(0), traced = new Float32Array(0);
  const MAX = PLOT_COPIES[PLOT_COPIES.length - 1] * 2;
  const bars = new Float32Array(MAX * 4), forms = new Float32Array(MAX * 4), masks = new Float32Array(MAX * 4), shares = new Float32Array(MAX), gaits = new Float32Array(MAX * 4);
  const part = g.mesh({
    corner: { size: 2, data: new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]) },
    bar: { size: 4, data: bars, instanced: true }, form: { size: 4, data: forms, instanced: true },
    mask: { size: 4, data: masks, instanced: true }, share: { size: 1, data: shares, instanced: true }, gait: { size: 4, data: gaits, instanced: true },
  }, ['corner', 'bar', 'form', 'mask', 'share', 'gait']);
  const vao = gl.createVertexArray(), points = gl.createBuffer();

  let rig: PlotRig = plotRig(960, 600, 'right', 1, 1);
  let line: PlotLine = plotNothing([0, 0]);
  let ink = 1; // width of the line, px
  let zoom = 1; // of the close shot: never so close that a loop does not fit
  let focus: [number, number][] = [[0, 0], [0, 0]]; // the close shot, at its beginning and at its end
  let swollen: Score | null = null; // the timing that the widths of the line were worked out for
  let stale = true;
  /** The angle of the pen as it is seen, every 1/240 s of the score. */
  let walked: PlotGait[] = [];

  const build = () => {
    const { opts: o, width: W, height: H } = host;
    const side: PlotSide = o.side === 'auto' ? (H > W * 1.2 ? 'bottom' : 'right') : o.side;
    rig = plotRig(W, H, side, o.size, o.heavy);
    const [x0, y0, x1, y1] = rig.area;
    const rows = plotRows(plotBreak(o.text, o.font, x1 - x0, y1 - y0), o.font, stale);
    stale = false;
    const block = plotBlock(rows, rig.area, side === 'right' ? 0.3 : side === 'left' ? 0.7 : 0);
    swollen = null;
    line = plotNothing(rig.park);
    focus = [rig.park, rig.park];
    if (!block) return;
    let half = 0, ribs = 0, most = 0;
    for (const n of block.nets) for (const r of n.ribs) for (let k = 2; k < r.path.length; k += 3) { half += r.path[k]; ribs++; most = Math.max(most, r.path[k]); }
    rig = plotRig(W, H, side, o.size, o.heavy, block.box, most);
    half /= ribs || 1;
    // Fine enough to make a tone, coarse enough to stay a line on this stage.
    ink = clamp(half * 0.066, 0.85, 2.6) * o.line;
    line = plotRoute(block, clamp(half * 0.155, 2, 6) * o.pitch, ink);
    // The close shot follows the pen as far as it goes slowly, and leaves some room towards the machine.
    const n = reached(plotSlow(o, line.turns)), tip = rig.thick * 1.6 + ink;
    let wide = 0;
    for (let i = 0; i <= n; i++) wide = Math.max(wide, Math.hypot(line.x[i] - line.cx[i], line.y[i] - line.cy[i]));
    zoom = clamp(Math.min(W, H) / (2.3 * (wide + tip)), 1, Math.max(1, o.near));
    const from = [line.cx[0], line.cy[0]], to = [line.cx[n], line.cy[n]];
    const [px, py] = rig.park, mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2, view = Math.min(W, H) / zoom;
    const l = Math.hypot(px - mx, py - my) || 1, sx = ((px - mx) / l) * view * 0.1, sy = ((py - my) / l) * view * 0.1;
    const pan = Math.max(0.25, 1 - (view * 0.27) / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1)) / 2;
    focus = [[mx + (from[0] - mx) * pan * 2 + sx, my + (from[1] - my) * pan * 2 + sy], [mx + (to[0] - mx) * pan * 2 + sx, my + (to[1] - my) * pan * 2 + sy]];
    // The pen is never cut off, neither at the start nor when the machine lets go.
    [0, n].forEach((i, e) => {
      const r = Math.max(e ? 0 : Math.hypot(line.x[0] - line.cx[0], line.y[0] - line.cy[0]), Math.hypot(line.x[n] - line.cx[n], line.y[n] - line.cy[n])) + tip;
      const c = [line.cx[i], line.cy[i]], near = zoom * (e ? 1.05 : 1);
      [W, H].forEach((side, a) => { const room = Math.max(0, side / near / 2 - r); focus[e][a] = clamp(focus[e][a], c[a] - room, c[a] + room); });
    });
    swollen = null;
  };

  /** Upload the line, wider where the pen was slow. The pen's speed is the score's. */
  const swell = () => {
    swollen = host.score;
    blot = null;
    const L = line, n = L.count, data = new Float32Array((n + 3) * 4);
    const T = host.score.hold, steps = 1200, turned = new Float64Array(steps + 1);
    for (let i = 0; i <= steps; i++) turned[i] = at(host.score, 'draw', (T * i) / steps);
    const unit = Math.min(host.width, host.height), pool = host.opts.pool;
    for (let i = 0, s = 0; i < n; i++) {
      while (s < steps - 1 && turned[s + 1] < L.k[i]) s++;
      const rate = Math.max(0, (turned[s + 1] - turned[s]) * steps) / T; // turns per second
      const r = Math.hypot(L.x[i] - L.cx[i], L.y[i] - L.cy[i]);
      const v = (rate * 2 * Math.PI * Math.max(r, unit * 0.004)) / unit;
      data.set([L.x[i], L.y[i], L.k[i], 1 + pool * 1.1 / (1 + (v / 0.22) ** 2)], (i + 1) * 4);
    }
    const walk: PlotGait = { angle: L.a[0], real: L.a[0], locked: true };
    walked = [];
    for (let i = 0; i <= Math.ceil(T * 240); i++) { onLine(at(host.score, 'draw', Math.min(T, i / 240)), spare); plotFollow(walk, spare[4], 1 / 240); walked.push({ ...walk }); }
    data.copyWithin(0, 4, 8);
    data.copyWithin((n + 1) * 4, n * 4, (n + 1) * 4);
    data.copyWithin((n + 2) * 4, n * 4, (n + 1) * 4);
    traced = data;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let loc = 0; loc < 4; loc++) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); }
    aim(0);
    gl.bindVertexArray(null);
  };

  /** Place on the line after k turns: loop centre, pen relative to it, angle of the rotor. */
  const onLine = (k: number, out: number[]) => {
    const L = line;
    let a = 0, b = L.count - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (L.k[m] <= k) a = m; else b = m; }
    const f = b > a ? clamp((k - L.k[a]) / (L.k[b] - L.k[a] || 1)) : 0;
    out[0] = mix(L.cx[a], L.cx[b], f); out[1] = mix(L.cy[a], L.cy[b], f);
    out[2] = mix(L.x[a], L.x[b], f) - out[0]; out[3] = mix(L.y[a], L.y[b], f) - out[1];
    out[4] = mix(L.a[a], L.a[b], f);
  };

  /** Camera: 0 = close, 1 = the whole machine. */
  const camera = (shot: number, drift: number, out: number[]) => {
    const W = host.width, H = host.height, near = zoom * (1 + 0.05 * drift), z = near ** (1 - shot);
    // Closing in on one point: the centre moves with the zoom, not with the clock.
    const f = near < 1.001 ? 1 - shot : (1 - 1 / z) / (1 - 1 / near);
    const cx = mix(focus[0][0], focus[1][0], drift), cy = mix(focus[0][1], focus[1][1], drift);
    out[0] = mix(W / 2, cx, f); out[1] = mix(H / 2, cy, f); out[2] = z;
  };

  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0], spare = [0, 0, 0, 0, 0];
  /** How far apart two angles are, in turns. */
  const apart = (turns: number) => Math.abs(turns - Math.round(turns));
  const pose: PlotPose = { elbow: [0, 0, 0, 0], axle: [0, 0, 0, 0] };
  /** The pen at one moment: on the line, on its way to the side (arms 0 to 1), or on its way to the new sheet (seat 0 to 1). */
  const reach = (k: number, gait: PlotGait, arms: number, seat: number, out: number[]) => {
    onLine(k, out);
    if (!gait.locked) { // the loop is where the line is, the pen at the angle that is due
      const a = (gait.angle - out[4]) * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a), x = out[2], y = out[3];
      out[2] = x * c - y * n; out[3] = x * n + y * c; out[4] = gait.angle;
    }
    out[0] = mix(out[0], rig.park[0] - out[2], arms); out[1] = mix(out[1], rig.park[1] - out[3], arms);
    if (seat <= 0) return;
    onLine(0, spare);
    // The rotors run on to the angle at which the next line begins.
    const more = spare[4] - out[4] - Math.floor(spare[4] - out[4]) + 1;
    const r = mix(Math.hypot(out[2], out[3]), Math.hypot(spare[2], spare[3]), seat);
    out[0] = mix(out[0], spare[0], seat); out[1] = mix(out[1], spare[1], seat);
    out[4] += more * seat;
    out[2] = Math.cos(out[4] * 2 * Math.PI) * r; out[3] = Math.sin(out[4] * 2 * Math.PI) * r;
  };

  const gaitAt = (t: number): PlotGait => {
    const f = clamp(t * 240, 0, walked.length - 1), i = Math.floor(f), a = walked[i], b = walked[Math.min(i + 1, walked.length - 1)];
    const step = b.angle - a.angle;
    return { angle: a.angle + (step - Math.round(step)) * (f - i), real: mix(a.real, b.real, f - i), locked: a.locked && b.locked };
  };
  /** Where the line ends when k turns are drawn: there, or less than a turn before it, at the angle at which the pen is seen. */
  const seen = (k: number, gait: PlotGait) => {
    if (gait.locked) return k;
    onLine(k, spare);
    const lag = spare[4] - gait.angle;
    return Math.max(0, k - lag + Math.floor(lag));
  };

  const sim = new Sim<PlotHand>(plotHands({
    ready: () => !!line.turns,
    turns: () => line.turns,
    script: (id, t) => at(host.score, id, Math.min(t, host.score.hold)),
    camera: (shot, k, out) => camera(shot, clamp(k / (plotSlow(host.opts, line.turns) || 1)), out),
    onLine, gait: gaitAt, rig: () => rig, revs: PLOT_REVS,
    size: () => [host.width, host.height],
  }), host.input);
  let simKey: Score | null = null;

  /** Lay a stretch of the line, from point `first` up to `upTo` turns, over whatever is there. */
  const stroke = (first: number, last: number, upTo: number) => {
    if (last <= first) return;
    const [r, gr, b] = rgba(host.opts.hot), k = PLOT_INK, px = g.canvas.width / host.width;
    g.blend('over');
    lineProg.use({ view: [cam[0], cam[1], cam[2] * px, 0], halfs: [g.canvas.width / 2, g.canvas.height / 2], upTo, ink, color: [r * k, gr * k, b * k, k] });
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    aim(first);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, PLOT_BENDS * 2 + 2, last - first);
    gl.bindVertexArray(null);
  };
  /** The attributes of instance 0 start at this point of the line. */
  const aim = (first: number) => [[2, 0], [4, 4], [4, 8], [2, 12]].forEach(([size, from], loc) => gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 16, (first * 4 + from) * 4));
  /** First point beyond k turns. */
  const reached = (k: number) => {
    let a = 0, z = line.count - 1;
    if (k <= 0) return 0;
    while (z - a > 1) { const m = (a + z) >> 1; if (line.k[m] <= k) a = m; else z = m; }
    return z;
  };
  /**
   * In the wide shot nothing moves but the pen, so ink that is dry stays in a picture of its own. The picture depends on
   * nothing but how far the line has come.
   */
  const dry = (whole: number) => {
    const w = g.canvas.width, h = g.canvas.height;
    const fresh = !blot || blot.width !== w || blot.height !== h;
    if (fresh) {
      blot = plotBlank(w, h);
      if (sheet) gl.deleteTexture(sheet.tex);
      sheet = g.texture({ data: null, width: w, height: h, channels: 1 });
      bytes = new Uint8Array(w * h);
      plotInk(blot, laying(), line.count - 1);
    }
    let [top, low] = plotInk(blot!, laying(), whole);
    if (fresh) { top = 0; low = h; }
    if (low <= top) return;
    for (let i = top * w; i < low * w; i++) bytes[i] = 255 - ((blot!.bare[i] / 257 + 0.5) | 0);
    gl.bindTexture(gl.TEXTURE_2D, sheet!.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, top, w, low - top, gl.RED, gl.UNSIGNED_BYTE, bytes, top * w);
  };
  const laying = (): PlotStretch => ({ points: traced, count: line.count - 1, ink, scale: g.canvas.width / host.width, take: PLOT_INK });

  const shown = { shot: 1, away: 0 };
  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (changed.has('font')) stale = true;
      if (['*', 'size', 'font', 'text', 'side', 'pitch', 'line', 'near', 'heavy'].some((k) => changed.has(k))) build();
      if (changed.has('pool')) swollen = null;
      return Math.max(1, Math.round(line.turns));
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => {
      if (!line.turns) return false;
      if (shown.shot < 0.5) return true;
      return rig.axle.some(([ax, ay], i) => Math.hypot(x * host.width - ax - rig.slip[0] * shown.away, y * host.height - ay - rig.slip[1] * shown.away) < rig.disc[i] + 14);
    },
    draw({ t, clock, still }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (swollen !== s) swell();
      if (simKey !== s) { simKey = s; sim.forget(0); }
      const cw = g.canvas.width, ch = g.canvas.height, px = cw / W;
      const clear = o.paper === 'transparent', bg = rgba(o.paper), paper = clear ? [0, 0, 0, 0] : [bg[0], bg[1], bg[2], 1];
      const black = rgba(o.ink).slice(0, 3), red = rgba(o.hot).slice(0, 3);
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const mine = hand && hand.touched ? hand : null;
      const end = t === clock ? s.end : s.hold;

      const turns = line.turns;
      const kAt = (d: number) => (mine ? clamp(mine.k + mine.v * d, 0, turns) : at(s, 'draw', clamp(t + d, 0, end)));
      const gaitOf = (d: number): PlotGait => (mine ? { ...mine.gait, angle: mine.gait.angle + clamp(mine.v, -PLOT_CAP, PLOT_CAP) * d } : gaitAt(clamp(t + d, 0, end)));
      const armsAt = (d: number) => (mine ? mine.aside : at(s, 'arms', clamp(t + d, 0, end)));
      const seatAt = (d: number) => (mine ? 0 : at(s, 'seat', clamp(t + d, 0, end)));
      const lift = mine ? mine.lift : at(s, 'lift', t);
      const shot = mine ? mine.shot : at(s, 'shot', t);
      const pull = mine ? 0 : at(s, 'pull', t);
      const awayAt = (d: number) => armsAt(d) * (1 - clamp(seatAt(d)));
      const k0 = pull >= 1 ? 0 : seen(kAt(0), gaitOf(0));
      const drift = clamp(k0 / (plotSlow(o, turns) || 1));
      shown.shot = shot; shown.away = awayAt(0);
      camera(shot, drift, cam);
      const hair = Math.max(4, W * 0.03) * px;

      /* ---- the sheet and the line on it ---- */
      g.blend('off');
      g.begin(null, paper);
      if (k0 > 0 && shot === 1) {
        const whole = Math.max(0, reached(k0) - 1);
        dry(whole);
        g.begin(null, null);
        g.blend('over');
        if (pull > 0 && pull < 1) {
          const open = 1 / 100, away = Math.hypot(W, H) * 1.12;
          const go = at(s, 'pull', Math.min(t + open / 2, end)) - at(s, 'pull', Math.max(0, t - open / 2));
          const angle = -0.075 * pull;
          sheetProg.use({
            sheet: sheet!, size: [cw, ch], move: [pull * away * px, go * away * px, 22 * px], lean: [Math.sin(angle), Math.cos(angle)],
            ink: red, trim: black, hair, taps: go * away < 1 ? 1 : still ? 16 : 5,
          });
          g.draw();
        } else {
          blotProg.use({ sheet: sheet!, color: [...red, 1] });
          g.draw();
          stroke(whole, whole + 1, k0);
        }
      } else if (k0 > 0) stroke(0, reached(k0), k0);

      /* ---- the machine, at several moments while the shutter is open ---- */
      const open = PLOT_OPEN;
      reach(kAt(-open / 2), gaitOf(-open / 2), armsAt(-open / 2), seatAt(-open / 2), spot);
      const [ex, ey, fx, fy] = plotSolve(rig, spot[0], spot[1], pose, awayAt(-open / 2)).elbow;
      const [ax, ay, , , a0] = spot;
      reach(kAt(open / 2), gaitOf(open / 2), armsAt(open / 2), seatAt(open / 2), spot);
      const spun = apart(spot[4] - a0), loop = Math.hypot(spot[2], spot[3]);
      const { elbow } = plotSolve(rig, spot[0], spot[1], pose, awayAt(open / 2));
      const wander = Math.max(Math.hypot(spot[0] - ax, spot[1] - ay), Math.hypot(elbow[0] - ex, elbow[1] - ey), Math.hypot(elbow[2] - fx, elbow[3] - fy));
      const zoomed = Math.abs(at(s, 'shot', Math.min(end, t + open / 2)) - at(s, 'shot', Math.max(0, t - open / 2)));
      const dives = !mine && shot > 0 && shot < 1 && zoomed < 0.9;
      const way = (wander * 1.4 + spun * 2 * Math.PI * loop) * cam[2] * px + (dives ? zoomed * 260 * px : 0);
      const wish = way / ((still ? 1.5 : 6) * px * Math.sqrt(cam[2])), most = still ? 51 : 17;
      const n = way < 0.6 * px ? 1 : PLOT_COPIES.find((c) => c >= wish || c >= most)!;
      // A smear has no detail: while playing it is worked out at half the size.
      const fine = !still && way > 16 * px * Math.sqrt(cam[2]) ? 0.5 : 1;
      const cam0 = cam.slice();
      const put = (i: number, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, disc: number, angle: number, first: boolean) => {
        const z = cam[2] * px * fine, X = (x: number) => (x - cam[0]) * z + (cw * fine) / 2, Y = (y: number) => (y - cam[1]) * z + (ch * fine) / 2;
        bars.set([X(x0), Y(y0), X(x1), Y(y1)], i * 4);
        // How far it is to the next moment, at both ends: across the bar, and in all. Two parts share the list, turn about.
        if (n === 1) gaits.fill(0, 0, 8);
        else if (i > 1) {
          const o = i * 4, l = Math.hypot(bars[o + 2] - bars[o], bars[o + 3] - bars[o + 1]) || 1, ux = (bars[o + 2] - bars[o]) / l, uy = (bars[o + 3] - bars[o + 1]) / l;
          for (let e = 0; e < 2; e++) {
            const dx = bars[o + e * 2] - bars[o - 8 + e * 2], dy = bars[o + e * 2 + 1] - bars[o - 7 + e * 2];
            gaits[o + e] = Math.abs(dx * uy - dy * ux); gaits[o + 2 + e] = Math.hypot(dx, dy);
          }
          if (i < 4) gaits.copyWithin(o - 8, o, o + 4);
        }
        forms.set([r0 * z, r1 * z, disc * z, angle], i * 4);
        masks.set(first ? [1, 0, 0, 0] : [0, 0, 1, 0], i * 4);
        shares[i] = 1 / n;
      };
      const moment = (i: number, fn: () => void) => {
        const d = n > 1 ? ((i + 0.5) / n - 0.5) * open : 0;
        reach(kAt(d), gaitOf(d), armsAt(d), seatAt(d), spot);
        if (dives) camera(at(s, 'shot', clamp(t + d, 0, end)), drift, cam);
        plotSolve(rig, spot[0], spot[1], pose, awayAt(d));
        fn();
      };
      const flush = (count: number, hoop: number) => {
        part.update('bar', bars); part.update('form', forms); part.update('mask', masks); part.update('share', shares); part.update('gait', gaits);
        partProg.use({ halfs: [(cw * fine) / 2, (ch * fine) / 2], rim: Math.max(1.1, rig.thick * 0.34 * cam0[2]) * px * fine, hoop: hoop * fine });
        g.draw(part, gl.TRIANGLE_STRIP, count);
      };
      const lw = Math.ceil(cw * fine), lh = Math.ceil(ch * fine), [low, high] = pads[still ? 1 : 0];
      const z = cam[2] * px, hubs = [0, 1].map((i) => [(rig.axle[i][0] + rig.slip[0] * shown.away - cam[0]) * z + cw / 2, (rig.axle[i][1] + rig.slip[1] * shown.away - cam[1]) * z + ch / 2, rig.disc[i] * z]);
      /** Work only inside a box (px on the canvas, top left to bottom right), on a target `fine` times its size. */
      const inside = ([x0, y0, x1, y1]: number[], k: number, high: number) => {
        const l = Math.floor(clamp(x0, 0, cw) * k), r = Math.ceil(clamp(x1, 0, cw) * k), t = Math.floor(clamp(y0, 0, ch) * k), b = Math.ceil(clamp(y1, 0, ch) * k);
        gl.scissor(l, Math.max(0, high - b), r - l, b - t);
      };
      const whole = [0, 0, cw, ch];
      if (!dives) { // everything the machine covers while the shutter is open
        const X = [ex, fx, elbow[0], elbow[2], ax, spot[0]].map((x) => (x - cam[0]) * z + cw / 2), Y = [ey, fy, elbow[1], elbow[3], ay, spot[1]].map((y) => (y - cam[1]) * z + ch / 2);
        const more = (rig.rotor + rig.thick * 3 + loop * 1.2 + wander * 0.5) * z + 12 * px;
        [Math.min(...X) - more, Math.min(...Y) - more, Math.max(...X) + more, Math.max(...Y) + more].forEach((v, i) => { whole[i] = v; });
        for (const [x, y, r] of hubs) if (x + r > 0 && y + r > 0 && x - r < cw && y - r < ch) { whole[0] = Math.min(whole[0], x - r - 2 * px); whole[1] = Math.min(whole[1], y - r - 2 * px); whole[2] = Math.max(whole[2], x + r + 2 * px); whole[3] = Math.max(whole[3], y + r + 2 * px); }
      }
      g.resize(low, lw, lh); g.resize(high, lw, lh);
      const th = rig.thick;
      gl.enable(gl.SCISSOR_TEST);
      inside(whole, fine, lh);
      g.blend('off');
      g.begin(low);
      g.blend('add');
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, pose.axle[j * 2], pose.axle[j * 2 + 1], pose.elbow[j * 2], pose.elbow[j * 2 + 1], th * 1.5, th * 1.15, rig.rotor, spot[4] * 2 * Math.PI, !j);
      });
      flush(n * 2, rig.rotor * 0.13 * cam0[2] * px);
      g.blend('off');
      g.begin(high);
      g.blend('add');
      const nib = th * 0.62;
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, pose.elbow[j * 2] + spot[2], pose.elbow[j * 2 + 1] + spot[3], spot[0] + spot[2], spot[1] + spot[3], th, th * 0.55, nib * 1.6, 0, !j);
      });
      flush(n * 2, 0);

      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      inside(whole, 1, ch);
      const rail = rig.disc[0] * z;
      const geared = (k: number, i: number) => (k / Math.max(turns, 1)) * PLOT_REVS[i] * 2 * Math.PI;
      const ka = pull >= 1 && !mine ? 0 : kAt(-open / 2), kb = pull >= 1 && !mine ? 0 : kAt(open / 2);
      overProg.use({
        low, high, size: [cw, ch], ink: black, rim: Math.max(1.1, th * 0.34 * cam[2]) * px,
        disc: hubs.flatMap(([x, y, r]) => [x, y, r - 0.75 * px, 0]),
        spin: [0, 1].flatMap((i) => [geared(pull >= 1 && !mine ? 0 : kAt(0), i), Math.abs(geared(kb, i) - geared(ka, i))]),
        track: [0, 1].flatMap((i) => { const R = rig.disc[i] * z; return [R - rail * 0.17, R - rail * 0.06, PLOT_SLOTS[i], 0.34, R * 0.3, R - rail * 0.25, 1, i ? 0.055 : 0.032]; }),
      });
      g.draw();

      /* ---- the pen: only a small corner of the picture is touched ---- */
      const tip = nib * (1 + 0.75 * lift);
      for (let i = 0; i < n; i++) moment(i, () => {
        const x = spot[0] + spot[2], y = spot[1] + spot[3];
        put(i * 2, x, y, x, y, tip, tip, 0, 0, true);
        put(i * 2 + 1, x, y, x, y, Math.max(0.001, nib * 0.62 * lift), Math.max(0.001, nib * 0.62 * lift), 0, 0, false);
      });
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const more = tip * cam0[2] * px * 1.4 + 24;
      for (let i = 0; i < n * 2; i++) { x0 = Math.min(x0, bars[i * 4]); x1 = Math.max(x1, bars[i * 4]); y0 = Math.min(y0, bars[i * 4 + 1]); y1 = Math.max(y1, bars[i * 4 + 1]); }
      const spotlit = [x0 / fine - more, y0 / fine - more, x1 / fine + more, y1 / fine + more];
      inside(spotlit, fine, lh);
      g.blend('off');
      g.begin(low);
      g.blend('add');
      flush(n * 2, 0);
      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      inside(spotlit, 1, ch);
      penProg.use({ low, ink: red, eye: black });
      g.draw();
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose: () => { gl.deleteBuffer(points); gl.deleteVertexArray(vao); g.dispose(); },
  };
}

export const plot = define({
  id: 'plot',
  params,
  score,
  mount,
  poster: 0.9,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5.5,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
