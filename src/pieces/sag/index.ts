import {
  GL, Sim, at, clamp, color, define, font, linear, mix, num, pick, quadVert, rgba, text,
  type Host, type Mesh, type Renderer, type Tex, type Values,
} from '../../core';
import { sagSetting, type SagSetting } from './setting';
import { SAG_DT, sagWorld, type SagCue, type SagState, type SagWorld } from './world';
import { sagScore } from './score';
import {
  sagBallFrag, sagBallVert, sagBandFrag, sagBandShadeFrag, sagBandVert, sagBlurFrag, sagCastFrag, sagIronFrag, sagIronShadeFrag, sagIronVert, sagWallFrag,
} from './shaders';

/**
 * Sag: a rubber band across the frame, dead straight. Castings drop on it one by one, each with the weight of its own
 * area, and it gives. When all is quiet something that weighs nothing lands, and everything sinks by one more centimetre.
 * Then one end is let go.
 */
const sagParams = {
  text: text('HEAVY', '文字', { max: 40, multiline: true, hint: '可換行，每行一條橡皮筋；留空就只有橡皮筋' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  iron: color('#0a0a0a', '鑄鐵顏色'),
  rubber: color('#f0240a', '橡皮筋顏色'),
  ground: color('#f4f4f2', '牆面', { clear: true, hint: '設成透明時影子會留著' }),
  last: pick('ball', '最後落下的', { ball: '小白球', letter: '最後一個字，白色細體', none: '沒有' }),
  order: pick('left', '落下順序', { left: '從左到右', right: '從右到左', middle: '從中間往外' }),
  size: num(1, '字的大小', { min: 0.45, max: 1.1, unit: '×' }),
  sag: num(1, '鬆緊', { min: 0.35, max: 1.35, unit: '×', hint: '低：繃得緊；高：垂得深' }),
  gravity: num(1, '重力', { min: 0.35, max: 1.8, unit: 'g', hint: '低的時候像慢動作' }),
  bounce: num(0.5, '回彈', { min: 0, max: 1, hint: '落下後還要晃多久' }),
  depth: num(1, '鐵的厚度', { min: 0.15, max: 1.6, unit: '×' }),
  light: num(-38, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來；影子往反方向' }),
};
type SagOptions = Values<typeof sagParams>;

const SAG_FAR = 3.4;          // from the lens to the plane of the letters; the frame is one unit high
const SAG_AXIS = 0.98;        // height of the lens
const SAG_OPEN = 0.5 / 24;    // the shutter

/** A plane at depth z, seen through the lens: scale, shift. */
const sagPlane = (z: number, side: number): [number, number, number] => { const a = 1 + z / SAG_FAR; return [a, side * (1 - a), SAG_AXIS * (1 - a)]; };

const sagIronSlots = ['corner', 'rect', 'pose', 'rush', 'tile', 'cell'] as const;
const sagBandSlots = ['seat', 'made', 'lies', 'thin'] as const;

function sagMount(host: Host<SagOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const wall = g.program(quadVert, sagWallFrag);
  const irons = g.program(sagIronVert, sagIronFrag);
  const ironShade = g.program(sagIronVert, sagIronShadeFrag);
  const band = g.program(sagBandVert, sagBandFrag);
  const bandShade = g.program(sagBandVert, sagBandShadeFrag);
  const orb = g.program(sagBallVert, sagBallFrag);
  const blur = g.program(quadVert, sagBlurFrag);
  const casting = g.program(quadVert, sagCastFrag);
  const shade = g.target(8, 8), half = g.target(8, 8), pool = g.target(8, 8), pool2 = g.target(8, 8);
  const cast = g.target(256, 256);
  let raw = true;
  const square = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const quad = g.mesh({ corner: { size: 2, data: square } }, ['corner']);

  let set: SagSetting | null = null, world: SagWorld | null = null, sim: Sim<SagState> | null = null;
  let laid = 0, simKey = '', leaving = true, shown = 0;
  let atlas: Tex | null = null;
  const tiles = new Map<unknown, [number, number]>();
  let iron: Mesh | null = null, strap: Mesh | null = null;
  let rect = new Float32Array(0), pose = rect, rush = rect, tile = rect, cell = rect;
  let seat = rect, made = rect, lies = rect, slim = rect;
  let cols = 0, fine = 3;
  /** From the outside in, row by row: a side may only be hidden by a front that is nearer to the middle. */
  let queue: number[] = [];
  const even = new Float64Array(1024), felt = new Float64Array(1024);

  const cue = (t0: number): SagCue => {
    const s = host.score, t = leaving ? t0 : Math.min(t0, s.hold - 1e-3);
    return { drop: at(s, 'drop', t), ball: at(s, 'ball', t), give: at(s, 'give', t), pluck: at(s, 'pluck', t), snap: at(s, 'snap', t), left: t >= s.hold ? Math.max(0, s.end - t) : -1 };
  };
  const spot = (x: number, y: number): [number, number] => [(x - 0.5) * set!.wide, 0.5 - y];

  function lay() {
    const o = host.opts;
    set = sagSetting(host.width, host.height, { ...o, tracking: 0 });
    laid++;
    /* every casting once, side by side on one sheet */
    const wide = 2048;
    let x = 0, y = 0, row = 0;
    tiles.clear();
    for (const s of set.shapes) {
      if (x + s.w > wide) { x = 0; y += row; row = 0; }
      tiles.set(s, [x, y]);
      x += s.w;
      row = Math.max(row, s.h);
    }
    const W = Math.max(1, y ? wide : x), Ht = Math.max(1, y + row), data = new Float32Array(W * Ht * 4);
    for (const s of set.shapes) {
      const [tx, ty] = tiles.get(s)!, f = s.field;
      for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
        const k = j * s.w + i, l = i ? k - 1 : k, r = i < s.w - 1 ? k + 1 : k, u = j ? k - s.w : k, d = j < s.h - 1 ? k + s.w : k, q = ((ty + j) * W + tx + i) * 4;
        data[q] = f[k]; data[q + 1] = (f[r] - f[l]) * s.res * 0.5; data[q + 2] = (f[u] - f[d]) * s.res * 0.5;
      }
    }
    if (atlas) gl.deleteTexture(atlas.tex);
    atlas = g.texture({ data, width: W, height: Ht, channels: 4 });

    const n = set.parts.length, parts = set.parts;
    queue = parts.map((_, i) => i).sort((a, b) => parts[a].row - parts[b].row || Math.abs(parts[b].x) - Math.abs(parts[a].x));
    [rect, pose, rush, tile, cell] = [0, 1, 2, 3, 4].map(() => new Float32Array(Math.max(1, n) * 4));
    iron?.dispose();
    iron = g.mesh({ corner: { size: 2, data: square }, ...Object.fromEntries([rect, pose, rush, tile, cell].map((d, i) => [sagIronSlots[i + 1], { size: 4, data: d, instanced: true }])) }, sagIronSlots);
    cols = 0;
  }

  /** The strip of the band: five points across for every column. */
  function strip(sub: number) {
    const s = set!, need = s.rows.reduce((a, r) => a + (r.nodes - 1) * sub + 1, 0);
    if (need === cols && sub === fine) return;
    cols = need;
    fine = sub;
    [seat, made, lies] = [0, 1, 2].map(() => new Float32Array(need * 5 * 4));
    slim = new Float32Array(need * 5);
    const index: number[] = [];
    let c = 0;
    for (const r of s.rows) {
      const m = (r.nodes - 1) * sub + 1;
      for (let i = 0; i < m - 1; i++) for (let j = 0; j < 4; j++) { const a = (c + i) * 5 + j, b = a + 5; index.push(a, b, a + 1, a + 1, b, b + 1); }
      c += m;
    }
    strap?.dispose();
    strap = g.mesh({ seat: { size: 4, data: seat }, made: { size: 4, data: made }, lies: { size: 4, data: lies }, thin: { size: 1, data: slim } }, sagBandSlots, new Uint32Array(index));
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([laid, o.gravity, o.bounce, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    world = sagWorld(set!, { gravity: o.gravity, bounce: o.bounce, grip: 0.6, seed: o.seed }, cue, spot);
    sim = new Sim<SagState>({ dt: SAG_DT, every: 24, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  /** Where every letter shows between two planes. */
  function place(s: SagState, dt: number, a: readonly number[], b: readonly number[], spare: number, blurred: boolean, only?: (i: number) => boolean) {
    const S = set!;
    queue.forEach((i, slot) => {
      const q = slot * 4, p = S.parts[i];
      if (s.live[i] !== 1 || (only && !only(i))) { rect.fill(9, q, q + 4); return; }
      const e = S.rows[p.row].em, x = s.bx[i] + s.bu[i] * dt, y = s.by[i] + s.bv[i] * dt, w = s.ba[i] + s.bw[i] * dt, c = Math.cos(w) * e, n = Math.sin(w) * e, B = p.shape.box;
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
      for (let k = 0; k < 4; k++) {
        const lx = B[k & 1 ? 2 : 0], ly = B[k & 2 ? 3 : 1], wx = x + c * lx - n * ly, wy = y + n * lx + c * ly;
        for (const f of [a, b]) { const X = wx * f[0] + f[1], Y = wy * f[0] + f[2]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      }
      const speed = blurred ? Math.hypot(s.bu[i], s.bv[i]) : 0, moves = speed * SAG_OPEN * host.height * host.dpr > 1.2 || (blurred && Math.abs(s.bw[i]) * p.reach * SAG_OPEN * host.height * host.dpr > 1.2);
      const mx = spare + (moves ? (Math.abs(s.bu[i]) + Math.abs(s.bw[i]) * p.reach) * SAG_OPEN * 0.6 : 0), my = spare + (moves ? (Math.abs(s.bv[i]) + Math.abs(s.bw[i]) * p.reach) * SAG_OPEN * 0.6 : 0);
      rect[q] = x0 - mx; rect[q + 1] = y0 - my; rect[q + 2] = x1 + mx; rect[q + 3] = y1 + my;
      pose[q] = x; pose[q + 1] = y; pose[q + 2] = w; pose[q + 3] = e;
      rush[q] = moves ? s.bu[i] : 0; rush[q + 1] = moves ? s.bv[i] : 0; rush[q + 2] = moves ? s.bw[i] : 0; rush[q + 3] = p.light ? 1 : 0;
      const [tx, ty] = tiles.get(p.shape)!;
      tile[q] = tx; tile[q + 1] = ty; tile[q + 2] = p.shape.w; tile[q + 3] = p.shape.h;
      cell[q] = p.shape.cx; cell[q + 1] = p.shape.cy; cell[q + 2] = p.shape.res; cell[q + 3] = i * 0.37;
    });
    iron!.update('rect', rect); iron!.update('pose', pose); iron!.update('rush', rush); iron!.update('tile', tile); iron!.update('cell', cell);
  }

  /** The band between two planes: the far edge in one, the near edge in the other. */
  function stretch(s: SagState, dt: number, plane: (z: number) => readonly number[], px: number, tremble: number, past: number) {
    const S = set!, sub = fine, mid = (f: Float64Array, i: number, lo: number, hi: number, u: number) => {
      const a = f[Math.max(lo, i - 1)], b = f[i], c = f[Math.min(hi, i + 1)], d = f[Math.min(hi, i + 2)];
      return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    };
    let v = 0;
    // Rubber has a thickness: it does not follow every corner.
    even.set(s.y);
    felt.set(s.load);
    S.rows.forEach((r, q) => {
      for (let pass = 0; pass < 6; pass++) for (let i = world!.starts[q] + 1, e = world!.starts[q] + r.nodes - 1, was = even[i - 1], wl = felt[i - 1]; i < e; i++) {
        const own = even[i], l = felt[i];
        if (pass < 3) even[i] = own * 0.5 + (was + even[i + 1]) * 0.25;
        felt[i] = l * 0.5 + (wl + felt[i + 1]) * 0.25;
        was = own; wl = l;
      }
    });
    S.rows.forEach((r, q) => {
      const lo = world!.starts[q], hi = lo + r.nodes - 1, ds = (r.right - r.left) / (r.nodes - 1), m = (r.nodes - 1) * sub;
      let strain = 0, first = true;
      for (let c = 0; c <= m; c++) {
        const i = Math.min(hi - 1, lo + Math.floor(c / sub)), u = (c - (i - lo) * sub) / sub;
        const x = mid(s.x, i, lo, hi, u) + mix(s.u[i], s.u[i + 1], u) * dt + (c === 0 ? -past : c === m ? past : 0), y = mid(even, i, lo, hi, u) + mix(s.v[i], s.v[i + 1], u) * dt;
        const dx = s.x[i + 1] - s.x[i], dy = s.y[i + 1] - s.y[i];
        const a = Math.max(lo, i - 1), b = Math.min(hi, i + 2);
        const slope = mix((even[i + 1] - even[a]) / (s.x[i + 1] - s.x[a] || 1), (even[b] - even[i]) / (s.x[b] - s.x[i] || 1), u);
        const now = clamp((Math.hypot(dx, dy) / ds - 1) / 0.12), load = mix(felt[i], felt[i + 1], u);
        // Neighbours share what one place feels.
        const ease = first ? 1 : 0.3 / sub * 1.6;
        strain += (now - strain) * ease; first = false;
        const drawn = strain * (1 - 0.45 * clamp(load * 9)), thin = 1 / (1 + 1.05 * drawn), deep = (S.strap / 2) * thin, thick = S.gauge * thin, steep = Math.sqrt(1 + slope * slope);
        const curl = Math.min(0.006, load * 0.10), turn = clamp(mix(s.turn[i], s.turn[i + 1], u), -0.4, 0.4) * 0.5;
        const top = y + (S.gauge / 2) * steep, F = plane(-deep), N = plane(deep);
        const far = (top + curl - turn * deep) * F[0] + F[2], edge = (top + curl + turn * deep) * N[0] + N[2], low = (top + curl + turn * deep - thick * steep) * N[0] + N[2];
        const xf = x * F[0] + F[1], xn = x * N[0] + N[1], shake = Math.abs(mix(s.v[i], s.v[i + 1], u)) * SAG_OPEN + tremble * Math.sin((Math.PI * c) / m);
        const more = (Math.max(shake, px * steep) / 2 + px * 1.5 * steep);
        for (let j = 0; j < 5; j++, v += 4) {
          seat[v] = j < 2 ? xf : xn; seat[v + 1] = j === 0 ? far + more : j === 1 ? far : j === 2 ? edge : j === 3 ? low : low - more; seat[v + 2] = far; seat[v + 3] = edge;
          made[v] = low; made[v + 1] = (i - lo + u) * ds; made[v + 2] = drawn; slim[v / 4] = thin; made[v + 3] = shake;
          lies[v] = x; lies[v + 1] = y; lies[v + 2] = slope; lies[v + 3] = load;
        }
      }
    });
    strap!.update('seat', seat); strap!.update('made', made); strap!.update('lies', lies); strap!.update('thin', slim);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!set || ['*', 'size', 'font', 'text', 'seed', 'last', 'order', 'sag', 'depth'].some((k) => changed.has(k))) lay();
      return Math.max(1, set!.parts.length);
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!sim || !world) return false;
      const [px, py] = spot(x, y);
      return !!world.find(sim.at(shown), px, py);
    },
    draw({ t, clock, quality }) {
      const o = host.opts, score = host.score, S = set!, Hh = g.canvas.height;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > score.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(score.hold); }
      shown = clock;
      const s = sim!.at(clock), dt = clock - Math.floor(clock / SAG_DT + 1e-6) * SAG_DT, n = S.parts.length;
      const side = at(score, 'camera', t) * 0.35, px = 1 / Hh;
      const a = (o.light * Math.PI) / 180, lamp = [Math.sin(a) * 2.3, Math.cos(a) * 1.75, 1.55];
      const k = [Math.sin(a) * 1.02, Math.cos(a) * 1.02];         // how far the light moves sideways for every step towards the wall
      if (raw) {
        raw = false;
        g.blend('off');
        g.begin(cast); casting.use(); g.draw();
        gl.bindTexture(gl.TEXTURE_2D, cast.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
      }

      const view = (z: number) => sagPlane(z, side);
      const A = 1 - S.gap / SAG_FAR, onWall = (z: number) => [A, side * (1 - A) - k[0] * (z + S.gap) * A, SAG_AXIS * (1 - A) - k[1] * (z + S.gap) * A];
      const front = view(S.depth / 2), back = view(-S.depth / 2), wide = S.wide;
      strip(quality > 0.6 ? 3 : 2);

      /* the small map: on the wall in red and green, in the plane of the letters in blue and alpha */
      const mh = clamp(Math.round(Hh / 3.6), 72, 200), mw = Math.round(mh * wide), soft = 1.5 / mh;
      g.resize(shade, mw, mh);
      g.resize(half, mw, mh);
      g.begin(shade);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      const ball = S.ball && s.live[n] === 1 ? S.ball : null;
      const bx = ball ? s.bx[n] + s.bu[n] * dt : 0, by = ball ? s.by[n] + s.bv[n] * dt : 0;
      for (const plane of [0, 1]) {
        const f = plane ? view(S.depth / 2) : onWall(S.depth / 2), b = plane ? view(-S.depth / 2) : onWall(-S.depth / 2);
        gl.colorMask(!plane, false, !!plane, false);
        if (n) { place(s, dt, f, b, soft * 2, false); ironShade.use({ atlas: atlas!, atlasSize: [atlas!.width, atlas!.height], front: f, back: b, soft: soft * 1.5, wide }); g.draw(iron!, gl.TRIANGLE_STRIP); }
        if (ball) {
          const m = plane ? view(0) : onWall(0), cx = bx * m[0] + m[1], cy = by * m[0] + m[2], R = ball.r + soft * 2;
          orb.use({ rect: [cx - R, cy - R, cx + R, cy + R], ball: [cx, cy, ball.r, 0], rush: [0, 0], wide, pixel: soft, soft, flat_: 1, shots: 1 });
          g.draw(quad, gl.TRIANGLE_STRIP);
        }
        gl.colorMask(false, !plane, false, !!plane);
        stretch(s, dt, plane ? view : onWall, soft, 0, plane ? 0 : 1);
        bandShade.use({ wide, soft: soft * 1.5 });
        g.draw(strap!);
      }
      gl.colorMask(true, true, true, true);
      g.blend('off');
      /* the wall is far away: its half of the map goes on into a smaller one and gets much softer */
      const ph = clamp(Math.round(mh / 2), 48, 100), pw = Math.round(ph * wide);
      g.resize(pool, pw, ph);
      g.resize(pool2, pw, ph);
      let from: typeof shade = shade;
      const far = clamp(S.gap / 0.17, 0.55, 1);
      for (const reach of [0.0060 * far, 0.0105 * far]) {
        g.begin(pool2, null); blur.use({ src: from, way: [reach / wide, 0] }); g.draw();
        g.begin(pool, null); blur.use({ src: pool2, way: [0, reach] }); g.draw();
        from = pool;
      }
      for (const reach of [0.0042, 0.0070]) {
        g.begin(half, null); blur.use({ src: shade, way: [reach / wide, 0] }); g.draw();
        g.begin(shade, null); blur.use({ src: half, way: [0, reach] }); g.draw();
      }

      /* the picture */
      const [gr, gg, gb, ga] = rgba(o.ground), red = linear(o.rubber).slice(0, 3), own = linear(o.iron).slice(0, 3), pale = linear('#f2f2ee').slice(0, 3);
      g.begin(null);
      wall.use({ pool, ground: [gr, gg, gb], wide, bare: ga < 0.5 ? 1 : 0, lamp: lamp.slice(0, 2) });
      g.draw();
      g.blend('over');
      stretch(s, dt, view, px, at(score, 'hum', t) * 0.012, 0);
      /* on its way to a lower band a letter passes in front of what is above */
      const later = (i: number) => { const p = S.parts[i], r = S.rows[p.row]; return p.row > 0 && s.by[i] - p.reach > r.y - r.sag + 0.02 && s.by[i] + p.reach > S.rows[p.row - 1].y - S.rows[p.row - 1].sag - S.rows[p.row - 1].sink - S.strap * 0.4; };
      let some = false;
      for (let i = 0; i < n && S.rows.length > 1; i++) some ||= s.live[i] === 1 && later(i);
      if (n) place(s, dt, front, back, px * 2, true, some ? (i) => !later(i) : undefined);
      const look = { grit: cast, shade, red, lampAt: lamp, pixel: px, wide, foot: S.depth / S.strap / 2, glass: 1, side };
      const shots = quality > 0.75 ? 10 : 7;
      band.use({ ...look, only: 0 }); g.draw(strap!);
      const cast_ = () => {
        irons.use({ atlas: atlas!, atlasSize: [atlas!.width, atlas!.height], front, back, grit: cast, shade, iron: own, light_: pale, red, lampAt: lamp, pixel: px, open_: SAG_OPEN, wide, rough: 0.55, grainAt: 1, shots });
        g.draw(iron!, gl.TRIANGLE_STRIP);
      };
      if (n) cast_();
      if (ball) {
        const go = [s.bu[n] * SAG_OPEN, s.bv[n] * SAG_OPEN], R = ball.r + px * 2;
        orb.use({ rect: [bx - R - Math.abs(go[0]), by - R - Math.abs(go[1]), bx + R + Math.abs(go[0]), by + R + Math.abs(go[1])], ball: [bx, by, ball.r, 0], rush: go, light_: pale, red, lampAt: lamp, pixel: px, soft: px, flat_: 0, shade, wide, shots });
        g.draw(quad, gl.TRIANGLE_STRIP);
      }
      band.use({ ...look, only: 1 }); g.draw(strap!);
      if (some) { place(s, dt, front, back, px * 2, true, later); cast_(); }
      g.blend('off');
    },
    dispose: () => g.dispose(),
  };
}

export const sag = define({
  id: 'sag',
  params: sagParams,
  score: sagScore,
  mount: sagMount,
  poster: 0.93,
  ratio: 0.5,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.6,
  say: (o) => o.text,
});
