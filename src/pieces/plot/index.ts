import {
  GL, at, clamp, color, define, font, mix, num, pick, quadVert, rgba, text, Sim,
  type Host, type Renderer, type Score, type Target, type Values,
} from '../../core';
import { plotHands, type PlotHand } from './hand';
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
  pitch: num(1, '圈距', { min: 0.6, max: 3, step: 0.05, unit: '×', hint: '小：一圈疊一圈，字是實的；大：看得見每一圈' }),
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
  const aside = stop + 0.3, rest = aside + 0.62, hold = rest + 1.75;
  const yank = hold + 0.42, gone = yank + 0.34, back = yank + 0.16, end = back + 0.98;
  return {
    tracks: {
      draw: { label: '畫到第幾圈', unit: '圈', count: 1, keys: [
        { t: 0.16, v: 0, e: [0.6, 0, 0.7, 0.55] }, { t: 0.2 + o.wait * 0.45, v: slow * 0.16, e: [0.4, 0.3, 0.75, 0.55] }, { t: go, v: slow, e: [0.5, 0.02, 0.62, 0.62] }, { t: stop, v: turns },
      ] },
      shot: { label: '鏡頭：0 特寫，1 全景', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: cut, v: 1, e: 'hold' }, { t: end - 0.66, v: 1, e: [0.7, 0, 0.22, 1] }, { t: end, v: 0 }] },
      lift: { label: '提筆', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: stop + 0.03, v: 0, e: [0.2, 1.9, 0.4, 1] }, { t: stop + 0.27, v: 1, e: 'hold' }, { t: end - 0.13, v: 1, e: [0.6, 0, 0.9, 0.6] }, { t: end, v: 0 },
      ] },
      arms: { label: '機臂讓開', count: 1, keys: [
        { t: aside, v: 0, e: [0.62, -0.08, 0.2, 1] }, { t: rest - 0.16, v: 1.035, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.06, v: 1, e: [0.3, 0, 0.7, 1] }, { t: hold, v: 0.986 },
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
  const low = g.target(4, 4, { float: true }), high = g.target(4, 4, { float: true });
  let sheet: Target | null = null; // the ink that is dry, see dry()
  const MAX = PLOT_COPIES[PLOT_COPIES.length - 1] * 2;
  const bars = new Float32Array(MAX * 4), forms = new Float32Array(MAX * 4), masks = new Float32Array(MAX * 4), shares = new Float32Array(MAX * 4), gaits = new Float32Array(MAX * 2);
  const part = g.mesh({
    corner: { size: 2, data: new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]) },
    bar: { size: 4, data: bars, instanced: true }, form: { size: 4, data: forms, instanced: true },
    mask: { size: 4, data: masks, instanced: true }, share: { size: 4, data: shares, instanced: true }, gait: { size: 2, data: gaits, instanced: true },
  }, ['corner', 'bar', 'form', 'mask', 'share', 'gait']);
  const vao = gl.createVertexArray(), points = gl.createBuffer();

  let rig: PlotRig = plotRig(960, 600, 'right', 1, 1);
  let line: PlotLine = plotNothing([0, 0]);
  let ink = 1; // width of the line, px
  let focus: [number, number][] = [[0, 0], [0, 0]]; // the close shot, at its beginning and at its end
  let swollen: Score | null = null; // the timing that the widths of the line were worked out for
  let stale = true;
  let dried = 0, dryKey = '';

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
    rig = plotRig(W, H, side, o.size, o.heavy, block.box);
    let half = 0, ribs = 0;
    for (const n of block.nets) for (const r of n.ribs) for (let k = 2; k < r.path.length; k += 3) { half += r.path[k]; ribs++; }
    half /= ribs || 1;
    // Fine enough to make a tone, coarse enough to stay a line on this stage.
    ink = clamp(half * 0.045, 0.6, 1.8) * o.line;
    line = plotRoute(block, clamp(half * 0.075, 1.1, 3) * o.pitch, ink);
    rig.rotor = Math.max(rig.rotor, line.most + rig.thick * 1.4); // the pin has to stay on it
    // The close shot follows the pen as far as it goes slowly, and leaves some room towards the machine.
    const n = reached(plotSlow(o, line.turns)), from = [line.cx[0], line.cy[0]], to = [line.cx[n], line.cy[n]];
    const [px, py] = rig.park, mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2, view = Math.min(W, H) / Math.max(1, o.near);
    const l = Math.hypot(px - mx, py - my) || 1, sx = ((px - mx) / l) * view * 0.1, sy = ((py - my) / l) * view * 0.1;
    const pan = Math.max(0.25, 1 - (view * 0.27) / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1)) / 2;
    focus = [[mx + (from[0] - mx) * pan * 2 + sx, my + (from[1] - my) * pan * 2 + sy], [mx + (to[0] - mx) * pan * 2 + sx, my + (to[1] - my) * pan * 2 + sy]];
    swollen = null;
  };

  /** Upload the line, wider where the pen was slow. The pen's speed is the score's. */
  const swell = () => {
    swollen = host.score;
    dryKey = '';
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
    data.copyWithin(0, 4, 8);
    data.copyWithin((n + 1) * 4, n * 4, (n + 1) * 4);
    data.copyWithin((n + 2) * 4, n * 4, (n + 1) * 4);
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
    const W = host.width, H = host.height, near = Math.max(1, host.opts.near) * (1 + 0.05 * drift), z = near ** (1 - shot);
    // Closing in on one point: the centre moves with the zoom, not with the clock.
    const f = near < 1.001 ? 1 - shot : (1 - 1 / z) / (1 - 1 / near);
    const cx = mix(focus[0][0], focus[1][0], drift), cy = mix(focus[0][1], focus[1][1], drift);
    out[0] = mix(W / 2, cx, f); out[1] = mix(H / 2, cy, f); out[2] = z;
  };

  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0], spare = [0, 0, 0, 0, 0], next = [0, 0, 0, 0, 0];
  const pose: PlotPose = { elbow: [0, 0, 0, 0], q: [0, 0] };
  /** The pen at one moment: on the line, on its way to the side (arms 0 to 1), or on its way to the new sheet (seat 0 to 1). */
  const reach = (k: number, arms: number, seat: number, out: number[]) => {
    onLine(k, out);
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

  const sim = new Sim<PlotHand>(plotHands({
    ready: () => !!line.turns,
    turns: () => line.turns,
    script: (id, t) => at(host.score, id, Math.min(t, host.score.hold)),
    camera: (shot, k, out) => camera(shot, clamp(k / (plotSlow(host.opts, line.turns) || 1)), out),
    onLine, rig: () => rig, revs: PLOT_REVS,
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
   * In the wide shot nothing moves but the pen, so ink that is dry stays in a picture of its own and only what is new
   * is added. The picture depends on nothing but how far the line has come: going back starts it again.
   */
  const dry = (upTo: number) => {
    const w = g.canvas.width, h = g.canvas.height, key = `${w} ${h} ${host.opts.hot}`;
    if (!sheet) sheet = g.target(w, h, { linear: true });
    const whole = Math.max(0, reached(upTo) - 1);
    if (key !== dryKey || whole < dried) { g.resize(sheet, w, h); g.begin(sheet); dried = 0; dryKey = key; }
    if (whole > dried) { g.begin(sheet, null); stroke(dried, whole, 1e9); dried = whole; }
    return whole;
  };

  let shown = { shot: 1 };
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
      return rig.axle.some(([ax, ay], i) => Math.hypot(x * host.width - ax, y * host.height - ay) < rig.disc[i] + 14);
    },
    draw({ t, clock, still, quality }) {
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
      const armsAt = (d: number) => (mine ? mine.aside : at(s, 'arms', clamp(t + d, 0, end)));
      const seatAt = (d: number) => (mine ? 0 : at(s, 'seat', clamp(t + d, 0, end)));
      const lift = mine ? mine.lift : at(s, 'lift', t);
      const shot = mine ? mine.shot : at(s, 'shot', t);
      const pull = mine ? 0 : at(s, 'pull', t);
      const k0 = pull >= 1 ? 0 : kAt(0);
      const drift = clamp(k0 / (plotSlow(o, turns) || 1));
      shown = { shot };
      camera(shot, drift, cam);
      const hair = Math.max(1, W * 0.0032) * px;

      /* ---- the sheet and the line on it ---- */
      g.blend('off');
      g.begin(null, paper);
      if (k0 > 0 && shot === 1) {
        const whole = dry(k0);
        g.begin(null, null);
        g.blend('over');
        if (pull > 0 && pull < 1) {
          const open = 0.5 / 24, away = Math.hypot(W, H) * 1.12;
          const go = at(s, 'pull', Math.min(t + open / 2, end)) - at(s, 'pull', Math.max(0, t - open / 2));
          const angle = -0.075 * pull;
          sheetProg.use({
            sheet: sheet!, size: [cw, ch], move: [pull * away * px, go * away * px, 6 * px], lean: [Math.sin(angle), Math.cos(angle)],
            trim: black, hair, taps: go * away < 1 ? 1 : still ? 16 : 7,
          });
          g.draw();
        } else {
          blotProg.use({ sheet: sheet! });
          g.draw();
          stroke(whole, whole + 1, k0);
        }
      } else if (k0 > 0) stroke(0, reached(k0), k0);

      /* ---- the machine, at several moments while the shutter is open ---- */
      const open = 0.5 / 24;
      reach(kAt(-open / 2), armsAt(-open / 2), seatAt(-open / 2), spot);
      const [ex, ey, fx, fy] = plotSolve(rig, spot[0], spot[1], pose).elbow;
      const [ax, ay, , , a0] = spot;
      reach(kAt(open / 2), armsAt(open / 2), seatAt(open / 2), spot);
      const spun = Math.abs(spot[4] - a0), loop = Math.hypot(spot[2], spot[3]);
      const { elbow } = plotSolve(rig, spot[0], spot[1], pose);
      const wander = Math.max(Math.hypot(spot[0] - ax, spot[1] - ay), Math.hypot(elbow[0] - ex, elbow[1] - ey), Math.hypot(elbow[2] - fx, elbow[3] - fy));
      const zoomed = Math.abs(at(s, 'shot', Math.min(end, t + open / 2)) - at(s, 'shot', Math.max(0, t - open / 2)));
      const dives = !mine && shot > 0 && shot < 1 && zoomed < 0.9;
      // The loops themselves are blurred by the shader, exactly. What is left for the copies is the way across the sheet.
      const arc = loop > 0.1 && kAt(open / 2) !== kAt(-open / 2) && spun * 2 * Math.PI * loop * cam[2] * px > 1.5;
      const way = (wander * 1.4 + (arc ? 0 : spun) * 2 * Math.PI * loop) * cam[2] * px + (dives ? zoomed * 260 * px : 0);
      const wish = way / ((still ? 1.5 : 6) * px * Math.sqrt(cam[2])), most = still ? 51 : 17;
      const n = way < 0.6 ? 1 : PLOT_COPIES.find((c) => c >= wish || c >= most)!;
      // A smear has no detail: while playing it is worked out at half the size.
      const fine = !still && way + (arc ? Math.min(spun, 1) * 2 * Math.PI * loop * cam[2] * px : 0) > 16 * px ? 0.5 : 1;
      const cam0 = cam.slice();
      let turned = 0, sweep = 1;
      const put = (i: number, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, disc: number, angle: number, first: boolean, loops = false) => {
        const z = cam[2] * px * fine, X = (x: number) => (x - cam[0]) * z + (cw * fine) / 2, Y = (y: number) => (y - cam[1]) * z + (ch * fine) / 2;
        bars.set([X(x0), Y(y0), X(x1), Y(y1)], i * 4);
        // Two parts share the list, turn about.
        for (let e = 0; e < 2 && i > 1; e++) {
          gaits[i * 2 + e] = Math.hypot(bars[i * 4 + e * 2] - bars[(i - 2) * 4 + e * 2], bars[i * 4 + e * 2 + 1] - bars[(i - 2) * 4 + e * 2 + 1]);
          if (i < 4) gaits[(i - 2) * 2 + e] = gaits[i * 2 + e];
        }
        if (n === 1) gaits.fill(0, 0, 4);
        forms.set([r0 * z, r1 * z, disc * z, angle], i * 4);
        masks.set(first ? [1, 0, 0, 0] : [0, 0, 1, 0], i * 4);
        shares.set([1 / n, loops && arc ? loop * z : 0, turned, sweep], i * 4);
      };
      const moment = (i: number, fn: () => void) => {
        const d = n > 1 ? ((i + 0.5) / n - 0.5) * open : 0;
        reach(kAt(d), armsAt(d), seatAt(d), spot);
        if (arc) {
          turned = spot[4] * 2 * Math.PI;
          if (n > 1) { onLine(kAt(d - open / n / 2), spare); onLine(kAt(d + open / n / 2), next); } else { onLine(kAt(-open / 2), spare); onLine(kAt(open / 2), next); }
          sweep = Math.max(1e-3, Math.abs(next[4] - spare[4]) * 2 * Math.PI);
          turned -= sweep / 2;
          spot[2] = spot[3] = 0;
        }
        if (dives) camera(at(s, 'shot', clamp(t + d, 0, end)), drift, cam);
        plotSolve(rig, spot[0], spot[1], pose);
        fn();
      };
      const flush = (count: number, hoop: number) => {
        part.update('bar', bars); part.update('form', forms); part.update('mask', masks); part.update('share', shares); part.update('gait', gaits);
        partProg.use({ halfs: [(cw * fine) / 2, (ch * fine) / 2], rim: Math.max(1.1, rig.thick * 0.34 * cam0[2]) * px * fine, hoop: hoop * fine });
        g.draw(part, gl.TRIANGLE_STRIP, count);
      };
      const lw = Math.ceil(cw * fine), lh = Math.ceil(ch * fine);
      g.resize(low, lw, lh); g.resize(high, lw, lh);
      const th = rig.thick;
      g.blend('off');
      g.begin(low);
      g.blend('add');
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, rig.axle[j][0], rig.axle[j][1], pose.elbow[j * 2], pose.elbow[j * 2 + 1], th * 1.5, th * 1.15, rig.rotor, spot[4] * 2 * Math.PI, !j);
      });
      flush(n * 2, rig.rotor * 0.13 * cam0[2] * px * (spun > 1 ? -1 : 1));
      g.blend('off');
      g.begin(high);
      g.blend('add');
      const nib = th * 0.62;
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, pose.elbow[j * 2] + spot[2], pose.elbow[j * 2 + 1] + spot[3], spot[0] + spot[2], spot[1] + spot[3], th, th * 0.55, nib * 1.6, 0, !j, true);
      });
      flush(n * 2, 0);

      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      const z = cam[2] * px, rail = rig.disc[0] * z;
      const geared = (k: number, i: number) => (k / Math.max(turns, 1)) * PLOT_REVS[i] * 2 * Math.PI;
      const ka = pull >= 1 && !mine ? 0 : kAt(-open / 2), kb = pull >= 1 && !mine ? 0 : kAt(open / 2);
      overProg.use({
        low, high, size: [cw, ch], ink: black, rim: Math.max(1.1, th * 0.34 * cam[2]) * px,
        disc: [0, 1].flatMap((i) => [(rig.axle[i][0] - cam[0]) * z + cw / 2, (rig.axle[i][1] - cam[1]) * z + ch / 2, rig.disc[i] * z - 0.75 * px, 0]),
        spin: [0, 1].flatMap((i) => [geared(k0, i), Math.abs(geared(kb, i) - geared(ka, i))]),
        track: [0, 1].flatMap((i) => { const R = rig.disc[i] * z; return [R - rail * 0.17, R - rail * 0.06, PLOT_SLOTS[i], 0.34, R * 0.3, R - rail * 0.25, 1, i ? 0.055 : 0.032]; }),
      });
      g.draw();

      /* ---- the pen: only a small corner of the picture is touched ---- */
      const tip = nib * (1 + 0.75 * lift);
      for (let i = 0; i < n; i++) moment(i, () => {
        const x = spot[0] + spot[2], y = spot[1] + spot[3];
        put(i * 2, x, y, x, y, tip, tip, 0, 0, true, true);
        put(i * 2 + 1, x, y, x, y, Math.max(0.001, nib * 0.62 * lift), Math.max(0.001, nib * 0.62 * lift), 0, 0, false, true);
      });
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const reachOf = ((arc ? loop : 0) + tip) * cam0[2] * px * fine * 1.4 + 24;
      for (let i = 0; i < n * 2; i++) { x0 = Math.min(x0, bars[i * 4]); x1 = Math.max(x1, bars[i * 4]); y0 = Math.min(y0, bars[i * 4 + 1]); y1 = Math.max(y1, bars[i * 4 + 1]); }
      const frame = (k: number, high: number) => gl.scissor(Math.floor((x0 - reachOf) * k), Math.floor(high - (y1 + reachOf) * k), Math.ceil((x1 - x0 + reachOf * 2) * k), Math.ceil((y1 - y0 + reachOf * 2) * k));
      gl.enable(gl.SCISSOR_TEST);
      frame(1, lh);
      g.blend('off');
      g.begin(low);
      g.blend('add');
      flush(n * 2, 0);
      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      frame(1 / fine, ch);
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
