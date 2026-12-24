import {
  GL, Sim, at, clamp, color, curves, define, hash, linear, media, mediaKit, mix, num, pick, quadVert, smooth, stream,
  type Host, type InputTrack, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { shatterNoise, shatterPattern, type ShatterPattern } from './fracture';
import { SHATTER_G, shatterClone, shatterLaw, shatterSpin, shatterStart, shatterStep, type ShatterBodies, type ShatterLaw } from './body';
import {
  shatterAddFrag, shatterBlurFrag, shatterCastFrag, shatterCrumbFrag, shatterCrumbVert, shatterDepthFrag, shatterDustFrag, shatterDustVert, shatterFlowFrag, shatterFlowVert,
  shatterFilmFrag, shatterFrag, shatterPlainFrag, shatterPlaneFrag, shatterPlaneVert, shatterRockFrag, shatterSmearFrag, shatterVert,
} from './shaders';

/**
 * Shatter: the first picture is the glazed face of a slab, the second one hangs right behind it. A crack
 * starts, waits, runs; the slab stands for a breath and then lets go. Every chunk is a rigid body.
 * On the way back the chunks are drawn in along a spiral and pressed together until the seams close.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  hitX: num(0.36, '落點左右', { min: 0.02, max: 0.98, hint: '裂紋從這裡開始，放射狀跑到邊緣' }),
  hitY: num(0.4, '落點上下', { min: 0.02, max: 0.98 }),
  force: num(1, '力道', { min: 0.2, max: 2, hint: '低：原地垮下來；高：碎塊往鏡頭飛' }),
  chunks: num(110, '碎塊數量', { min: 24, max: 240, step: 1 }),
  thickness: num(0.044, '厚度', { min: 0.012, max: 0.08, step: 0.002, hint: '以畫面大小為 1' }),
  material: pick('enamel', '材質', { enamel: '釉板', glass: '玻璃' }),
  core: color('#f0240a', '斷面顏色', { hint: '只有裂開之後才看得到' }),
  slow: num(0.8, '慢動作', { min: 0, max: 1, hint: '剛鬆開時慢下來多少、停多久' }),
  gravity: num(1, '重力', { min: 0.35, max: 2, unit: 'g' }),
  dust: num(0.6, '粉塵', { min: 0, max: 1.5 }),
  light: num(-38, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來' }),
};
type Options = Values<typeof params>;

const GAP = 0.15;       // from the slab's face to the picture behind it
const FAR = 2.1;        // from the camera to the slab, in slab units
const TICK = 0.24;      // the first small crack, until the others run
const LET_GO = 0.72;    // … until the slab gives way
const POP = 0.21;       // the slab goes at full speed for an instant before time slows down
const MEND = 1.75;      // the way back
const CLOSE = 0.5;      // from the last chunk to a slab without a seam
const FULL = 1.4;       // every crack has run to its end
const SETTLE = 5.2;     // how long a take goes on: long enough to fall, stand and come back
const DT = 1 / 120;
const MOMENTS = 35;     // poses kept for one exposure: two for every sample's share, and the middle

/** Falling seconds until the last chunk has left the picture. */
const shatterFall = (gravity: number) => 0.48 + Math.sqrt((2 * 1.35) / (SHATTER_G * gravity));

function score(o: Options): Score {
  const hit = o.wait, bang = hit + TICK, free = hit + LET_GO;
  const floor = 0.13 + 0.87 * (1 - o.slow) ** 2, long = 0.04 + 0.11 * o.slow, ramp = 0.24;
  const go = free + POP + long;
  const clear = go + ramp + Math.max(0.1, shatterFall(o.gravity) - 0.15 - long * floor - ramp * 0.45);
  const hold = clear + 1.65, end = hold + MEND;
  return {
    tracks: {
      crack: { label: '裂紋', count: 1, keys: [
        { t: hit, v: 0, e: curves.snap }, { t: hit + 0.06, v: 0.15, e: 'linear' }, { t: bang, v: 0.17, e: [0.2, 0.5, 0.5, 1] },
        // Dead still, but for one late hairline.
        { t: bang + 0.1, v: 0.9, e: 'hold' }, { t: bang + 0.31, v: 0.9, e: curves.snap }, { t: bang + 0.36, v: FULL, e: 'hold' },
        { t: end - CLOSE, v: 1.08, e: [0.45, 0, 0.6, 1] }, { t: end - 0.03, v: -0.02 },
      ] },
      pace: { label: '時間流速', unit: '×', count: 1, keys: [
        { t: free, v: 1, e: [0.7, 0, 0.6, 0.9] }, { t: free + POP, v: floor, e: 'linear' }, { t: go, v: floor * 1.25, e: [0.6, 0, 0.75, 0.6] }, { t: go + ramp, v: 1 },
      ] },
      push: { label: '鏡頭推近', count: 1, keys: [
        { t: hit, v: 0, e: 'linear' }, { t: free, v: 0.02, e: curves.settle }, { t: go, v: 0.12, e: curves.swing }, { t: clear + 0.5, v: 0 },
      ] },
      focus: { label: '對焦', count: 1, keys: [{ t: go - 0.05, v: 0, e: curves.swing }, { t: go + 0.5, v: 1, e: 'hold' }, { t: hold, v: 1, e: curves.swing }, { t: hold + 0.7, v: 0 }] },
      mend: { label: '歸位', count: 1, keys: [{ t: hold, v: 0, e: 'linear' }, { t: end - CLOSE, v: 1 }] },
      seam: { label: '縫裡的光', count: 1, keys: [{ t: end - CLOSE, v: 0, e: curves.snap }, { t: end - CLOSE + 0.05, v: 1, e: 'linear' }, { t: end - 0.03, v: 0.8 }] },
    },
    marks: [{ t: hit, label: '受力' }, { t: bang, label: '裂開' }, { t: free, label: '鬆開' }, { t: hold, label: '吸回' }, { t: end - CLOSE, label: '合上' }],
    hold,
    end,
  };
}

/** The story so far. `s` is a place in the score: a hand can hold it still, send it on or start it again. */
interface Story {
  s: number;
  /** A hand has taken over from the script. */
  owned: boolean;
  /** The whole slab, waiting for the next hit. */
  whole: boolean;
  /** On the way back. */
  back: boolean;
  /** Seconds since the cracks ran. */
  since: number;
  hit: [number, number];
  force: number;
  /** The place the way back winds itself around. */
  eye: [number, number];
  bodies: ShatterBodies | null;
  /** 0..1: how firmly a hand is slowing the fall. */
  grip: number;
  down: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const shatterSlots = ['shape', 'face', 'more'] as const;

/** Seven rings of points per chunk: face, chip (two), break (three), back. */
function shatterSolid(p: ShatterPattern, thick: number) {
  const total = p.chunks.reduce((a, c) => a + c.when.length, 0) * 7;
  const shape = new Float32Array(total * 4), face = new Float32Array(total * 4), more = new Float32Array(total * 4);
  const index = new Uint32Array(p.chunks.reduce((a, c) => a + c.tris.length * 2 + c.when.length * 18, 0));
  // Faces first, then chips, then what only shows once the slab is open.
  const fronts = p.chunks.reduce((a, c) => a + c.tris.length, 0), sides = fronts + p.chunks.reduce((a, c) => a + c.when.length * 6, 0);
  let v = 0, i = 0, h = fronts, o = sides;
  const rough = thick * 0.34;
  // The glaze does not chip evenly: mostly a hair, here and there a real bite.
  const spall = (x: number, y: number) => 0.2 + 2.6 * Math.max(0, shatterNoise(x * 9, y * 9, 21)) ** 1.6 + 0.25 * (shatterNoise(x * 40, y * 40, 22) + 1);
  p.chunks.forEach((c, k) => {
    const n = c.when.length, base = v;
    // part, depth, set in by the chip, how far the break wanders
    [[0, 0, 1, 0], [1, 0, 1, 0], [1, 0, 0, 0], [2, 0, 0, 0], [2, 0.52, 0, 1], [2, 1, 0, 0.6], [3, 1, 0, 0.6]].forEach(([part, depth, inset, wander]) => {
      for (let j = 0; j < n; j++, v++) {
        const X = c.x + c.outline[j * 2], Y = c.y + c.outline[j * 2 + 1], w = wander * Math.min(rough, c.chip * 2.5);
        // Pushed aside by a field that depends on the place alone, so both sides of a crack still match.
        const dx = w * shatterNoise(X * 17, Y * 17, 11 + depth), dy = w * shatterNoise(X * 17, Y * 17, 12 + depth);
        shape.set([c.outline[j * 2] + dx, c.outline[j * 2 + 1] + dy, depth, k], v * 4);
        face.set([c.normal[j * 2], c.normal[j * 2 + 1], part, inset], v * 4);
        more.set([X, Y, c.when[j], c.chip * spall(X, Y)], v * 4);
      }
    });
    const band = (a: number, b: number, to: number) => {
      for (let j = 0; j < n; j++, to += 6) {
        const q = (j + 1) % n;
        index.set([base + a * n + j, base + b * n + j, base + a * n + q, base + a * n + q, base + b * n + j, base + b * n + q], to);
      }
      return to;
    };
    for (const t of c.tris) index[i++] = base + t;
    h = band(1, 2, h);
    for (let t = 0; t < c.tris.length; t += 3) { index[o++] = base + n * 6 + c.tris[t]; index[o++] = base + n * 6 + c.tris[t + 2]; index[o++] = base + n * 6 + c.tris[t + 1]; }
    o = band(4, 5, band(3, 4, o));
  });
  return { data: { shape: { size: 4, data: shape }, face: { size: 4, data: face }, more: { size: 4, data: more } }, index, fronts, sides };
}

/** Eight crooked faces: enough for something a few pixels wide. */
function shatterCrumb() {
  const p = [[1, 0.35, 0.1], [-0.8, -0.2, 0.3], [0.45, 0.8, -0.2], [-0.35, -0.9, -0.1], [-0.2, 0.3, 0.7], [0.1, -0.2, -0.75]];
  const corner: number[] = [], side: number[] = [];
  for (const [a, b, c] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]].map((f) => f.map((i) => p[i]))) {
    const u = [0, 1, 2].map((i) => b[i] - a[i]), w = [0, 1, 2].map((i) => c[i] - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    corner.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) side.push(n[0] / l, n[1] / l, n[2] / l);
  }
  return { corner: { size: 3, data: new Float32Array(corner) }, side: { size: 3, data: new Float32Array(side) } };
}

function mount(host: Host<Options>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const plain = g.program(quadVert, shatterPlainFrag);
  const plane = g.program(shatterPlaneVert, shatterPlaneFrag);
  const solid = g.program(shatterVert, shatterFrag);
  const depth = g.program(shatterVert, shatterDepthFrag);
  const cast = g.program(shatterVert, shatterCastFrag);
  const blur = g.program(quadVert, shatterBlurFrag);
  const crumb = g.program(shatterCrumbVert, shatterCrumbFrag);
  const puff = g.program(shatterDustVert, shatterDustFrag);
  const add = g.program(quadVert, shatterAddFrag);
  const film = g.program(quadVert, shatterFilmFrag);
  const smear = g.program(quadVert, shatterSmearFrag);
  const rush = g.program(shatterFlowVert, shatterFlowFrag);
  const scene = g.target(8, 8, { float: true, depth: true });
  const sum = g.target(8, 8, { float: true });
  const near = g.target(8, 8, { float: true, depth: true });
  const nears = [0, 1].map(() => g.target(8, 8, { float: true }));
  const veil = g.target(8, 8, { float: true });
  const flow = g.target(8, 8, { float: true });
  const shade = g.target(720, 720, { float: true, depth: true, linear: false });
  const casts = [0, 1].map(() => g.target(8, 8));
  const rock = g.target(256, 256);
  g.begin(rock);
  g.program(quadVert, shatterRockFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, rock.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const shots: Record<string, { version: number; tex: Tex }> = {};
  const shot = (key: string): Tex => {
    const p = host.plate(key);
    if (shots[key]?.version !== p.version) {
      if (shots[key]) gl.deleteTexture(shots[key].tex.tex);
      shots[key] = { version: p.version, tex: g.texture(p.canvas) };
    }
    return shots[key].tex;
  };

  let wide = 1, tall = 1;
  /** A pointer position on the slab's face. */
  const spot = (x: number, y: number): [number, number] => [(x - 0.5) * wide, (0.5 - y) * tall];

  /* Breaking the slab depends on the hit alone, so the same hit is only worked out once. */
  const patterns = new Map<string, ShatterPattern>();
  const patternOf = (hit: readonly [number, number]): ShatterPattern => {
    const { chunks, seed } = host.opts;
    const key = [hit[0].toFixed(3), hit[1].toFixed(3), wide.toFixed(3), chunks, seed].join();
    let p = patterns.get(key);
    if (!p) {
      if (patterns.size > 7) patterns.delete(patterns.keys().next().value!);
      patterns.set(key, (p = shatterPattern({ hit: [Number(hit[0].toFixed(3)), Number(hit[1].toFixed(3))], wide, tall, chunks: Math.min(chunks, 260), seed })));
      p.key = key;
    }
    return p;
  };
  const laws = new Map<string, ShatterLaw>();
  const lawOf = (s: Story): ShatterLaw => {
    const o = host.opts, p = patternOf(s.hit), key = [p.key, s.force.toFixed(3), o.thickness, o.gravity].join();
    let l = laws.get(key);
    if (!l) {
      if (laws.size > 7) laws.clear();
      laws.set(key, (l = shatterLaw(p, { thick: o.thickness, gap: GAP, gravity: o.gravity, force: s.force, tall, seed: o.seed })));
    }
    return l;
  };

  /** Is any part of the slab still in the picture? */
  const present = (s: Story): boolean => {
    const b = s.bodies;
    if (!b) return false;
    return patternOf(s.hit).chunks.some((c, k) => {
      const z = FAR - b.x[k * 3 + 2];
      return !b.free[k] || (z > 0.12 && b.x[k * 3 + 1] + c.radius > (-tall / 2) * 1.02 * (z / FAR) && Math.abs(b.x[k * 3]) - c.radius < (wide / 2) * (z / FAR));
    });
  };

  let sim: Sim<Story> | null = null;
  let simKey = '';
  const times = () => { const k = host.score.tracks; return { hit: k.crack.keys[0].t, free: k.pace.keys[0].t, hold: host.score.hold, end: host.score.end }; };

  function advance(s: Story, t: number, input: InputTrack) {
    const o = host.opts, { hit, free, hold, end } = times();
    const q = input.at(t), press = q.down && !s.down;
    const [x, y] = spot(q.x, q.y);
    if (press) { s.x = x; s.y = y; s.vx = s.vy = 0; }
    // The hand's speed, over about a twentieth of a second.
    if (q.down) { s.vx += ((x - s.x) / DT - s.vx) * 0.16; s.vy += ((y - s.y) / DT - s.vy) * 0.16; } else { s.vx *= 0.985; s.vy *= 0.985; }
    const [dx, dy] = [x - s.x, y - s.y];
    s.x = x;
    s.y = y;
    s.grip += ((q.down ? 1 : 0) - s.grip) * 0.14;

    if (press) {
      const falling = s.s >= free && !s.back && present(s);
      if (!s.owned && s.s < hit) s.whole = true;
      s.owned = true;
      if (s.whole) { s.s = hit; s.whole = false; s.hit = [x, y]; s.force = o.force; s.since = 0; }
      else if (falling) shatterBlast(s, lawOf(s), x, y, o.force);
      else if (s.s >= free && !s.back) { s.back = true; s.s = hold; s.eye = [x, y]; }
    }
    s.down = q.down;
    if (s.whole) return;
    if (s.owned && !s.back && !q.down && o.exit && t >= input.last + SETTLE - (end - hold) - 0.05 && s.s >= free) { s.back = true; s.s = hold; s.eye = s.hit; }

    let next = s.s + DT;
    if (!s.owned) {
      next = t + DT;
      if (s.s < hit && next >= hit) { s.hit = spot(o.hitX, o.hitY); s.eye = s.hit; s.force = o.force; }
      s.back = next > hold;
    } else if (s.s < free && q.down) {
      // Held down: the slab is under load. It cannot go yet, and it will go harder.
      next = Math.min(next, free - 0.002);
      s.force = Math.min(o.force * 1.9, s.force + o.force * 0.75 * DT);
    } else if (!s.back) next = Math.min(hold, s.s + DT * (s.s >= free ? 1 - 0.95 * s.grip : 1));
    if (next > hit + TICK) s.since += DT;
    if (!s.bodies && next >= free && next < hold) s.bodies = shatterStart(lawOf(s));
    if (s.bodies && !s.back && next < hold) {
      const law = lawOf(s), pace = mix(at(host.score, 'pace', next), 0.05, s.owned ? s.grip : 0);
      if (q.down && s.owned) shatterDrag(s, law, dx, dy);
      const steps = pace > 0.55 ? 2 : 1;
      for (let i = 0; i < steps; i++) shatterStep(s.bodies, law, (DT * pace) / steps, [clamp(s.vx, -4, 4), clamp(s.vy, -4, 4)]);
    }
    s.s = next;
    if (s.back && next >= end) { s.back = false; s.whole = true; s.s = 0; s.bodies = null; s.since = 0; }
  }

  /** A tap among falling chunks: they scatter from the finger. */
  function shatterBlast(s: Story, law: ShatterLaw, x: number, y: number, force: number) {
    const b = s.bodies!;
    law.pattern.chunks.forEach((c, k) => {
      if (!b.free[k]) return;
      const z = (FAR - b.x[k * 3 + 2]) / FAR, X = b.x[k * 3] / z - x, Y = b.x[k * 3 + 1] / z - y, d = Math.hypot(X, Y) || 1, f = clamp(1 - d / 0.42) ** 1.5 * force;
      b.v[k * 3] += (X / d) * 1.7 * f;
      b.v[k * 3 + 1] += (Y / d) * 1.7 * f + 0.8 * f;
      b.v[k * 3 + 2] += 0.9 * f;
      const m = c.area * c.radius * c.radius * 3 * f;
      b.l[k * 3] -= (Y / d) * m;
      b.l[k * 3 + 1] += (X / d) * m;
    });
  }
  /** Chunks under the finger go where it goes, and keep some of its speed. */
  function shatterDrag(s: Story, law: ShatterLaw, dx: number, dy: number) {
    const b = s.bodies!;
    law.pattern.chunks.forEach((c, k) => {
      if (!b.free[k]) return;
      const z = (FAR - b.x[k * 3 + 2]) / FAR, X = s.x - b.x[k * 3] / z, Y = s.y - b.x[k * 3 + 1] / z, f = clamp(1.25 - Math.hypot(X, Y) / (0.13 + c.radius)) ** 1.5;
      if (f <= 0) return;
      const g = Math.min(1, f);
      b.x[k * 3] += dx * g * z;
      b.x[k * 3 + 1] += dy * g * z;
      const [ax, ay] = [(clamp(s.vx, -5, 5) * 0.8 - b.v[k * 3]) * g * 0.12, (clamp(s.vy, -5, 5) * 0.8 - b.v[k * 3 + 1]) * g * 0.12];
      b.v[k * 3] += ax;
      b.v[k * 3 + 1] += ay;
      b.l[k * 3 + 2] += (X * ay - Y * ax) * c.area;
      b.l[k * 3] += Y * 0.012 * c.area * g;
      b.l[k * 3 + 1] -= X * 0.012 * c.area * g;
    });
  }

  const wake = (): Sim<Story> => {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([wide.toFixed(4), o.hitX, o.hitY, o.force, o.chunks, o.thickness, o.gravity, o.seed, o.exit, s.hold, s.end, s.tracks.crack, s.tracks.pace]);
    if (sim && key === simKey) return sim;
    simKey = key;
    patterns.clear();
    laws.clear();
    return (sim = new Sim<Story>({
      dt: DT, every: 24, advance,
      init: () => ({ s: 0, owned: false, whole: false, back: false, since: 0, hit: spot(host.opts.hitX, host.opts.hitY), force: host.opts.force, eye: spot(host.opts.hitX, host.opts.hitY), bodies: null, grip: 0, down: false, x: 0, y: 0, vx: 0, vy: 0 }),
      clone: (a) => ({ ...a, hit: [...a.hit], eye: [...a.eye], bodies: a.bodies && shatterClone(a.bodies) }),
    }, host.input));
  };

  /* ---- what is on the card for the present pattern ---- */
  let mesh: Mesh | null = null;
  let crumbs: Mesh | null = null;
  let puffs: Mesh | null = null;
  let meshKey = '';
  let shown: ShatterPattern | null = null;
  let fronts = 0, sides = 0;
  const poses: Tex = { tex: gl.createTexture()!, width: MOMENTS * 3, height: 1 };
  let pose = new Float32Array(0);
  function upload(law: ShatterLaw) {
    const p = law.pattern, o = host.opts, key = [p.key, o.thickness, law.force].join('|');
    if (key === meshKey) return;
    meshKey = key;
    shown = p;
    for (const m of [mesh, crumbs, puffs]) m?.dispose();
    const made = shatterSolid(p, o.thickness);
    mesh = g.mesh(made.data, shatterSlots, made.index);
    fronts = made.fronts;
    sides = made.sides;
    if (poses.height !== p.chunks.length) {
      poses.height = p.chunks.length;
      pose = new Float32Array(12 * MOMENTS * poses.height);
      gl.bindTexture(gl.TEXTURE_2D, poses.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, poses.width, poses.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    }
    // Crumbs and dust come out of the cracks themselves, most of them near the hit.
    const rnd = stream(o.seed * 13 + 5);
    const pickSpot = () => {
      for (let i = 0; ; i++) {
        const k = Math.floor(rnd() * p.chunks.length), c = p.chunks[k];
        if (i < 12 && rnd() > 0.12 + Math.exp(-c.far * 4.5)) continue;
        const j = Math.floor(rnd() * c.when.length);
        return { k, x: c.x + c.outline[j * 2], y: c.y + c.outline[j * 2 + 1] };
      }
    };
    const n = Math.round(260 + o.chunks * 3.2), from = new Float32Array(n * 4), way = new Float32Array(n * 4), look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const early = i < n * 0.13, s = pickSpot(), e = early ? 0.03 * rnd() : 0;
      const [x, y] = early ? [p.hit[0] + (s.x - p.hit[0]) * e * 8, p.hit[1] + (s.y - p.hit[1]) * e * 8] : [s.x, s.y];
      const d = Math.hypot(x - p.hit[0], y - p.hit[1]) || 1, a = rnd() * 6.283, near = Math.exp(-d * 3), k = law.force * (0.25 + 1.7 * near) * (0.3 + rnd());
      from.set([x, y, -rnd() * o.thickness, 0.0016 + 0.011 * rnd() ** 5 * (early ? 0.6 : 1)], i * 4);
      way.set([Math.cos(a) * k * 0.5 + ((x - p.hit[0]) / d) * k * 0.9, Math.sin(a) * k * 0.5 + ((y - p.hit[1]) / d) * k * 0.7 + 0.25 * k, k * (0.5 + rnd() * 1.1), early ? -1 - rnd() * 0.035 : law.release[s.k] + rnd() ** 3 * 0.25], i * 4);
      look.set([rnd() * 6.283, rnd() * 6.283, (rnd() - 0.5) * 22, rnd()], i * 4);
    }
    crumbs = g.mesh({ ...shatterCrumb(), from: { size: 4, data: from, instanced: true }, way: { size: 4, data: way, instanced: true }, look: { size: 4, data: look, instanced: true } }, ['corner', 'side', 'from', 'way', 'look']);
    const m = 60, f = new Float32Array(m * 4), w = new Float32Array(m * 4), l = new Float32Array(m * 4);
    for (let i = 0; i < m; i++) {
      const early = i < 12, s = pickSpot(), [x, y] = early ? p.hit : [s.x, s.y], a = rnd() * 6.283, k = law.force * (early ? 0.5 : 0.3 + rnd() * 0.7), out = Math.atan2(y - p.hit[1], x - p.hit[0]) + (a - 3.14) * (early ? 1 : 0.28);
      f.set([x, y, early ? 0.01 : -0.02, early ? 0.012 + rnd() * 0.012 : 0.02 + rnd() * 0.035], i * 4);
      w.set([Math.cos(out) * k, Math.sin(out) * k * 0.9, k * (0.3 + rnd() * 0.5), early ? -1 - rnd() * 0.03 : law.release[s.k] + rnd() * 0.06], i * 4);
      l.set([rnd() * 6.283, (early ? 0.5 : 0.75) * (0.75 + rnd() * 0.6), rnd(), rnd()], i * 4);
    }
    puffs = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, from: { size: 4, data: f, instanced: true }, way: { size: 4, data: w, instanced: true }, look: { size: 4, data: l, instanced: true } }, ['corner', 'from', 'way', 'look']);
  }

  /* ---- the way back: who is due when ---- */
  let order: Float64Array = new Float64Array(0);
  let orderKey = '';
  const orderOf = (s: Story, p: ShatterPattern) => {
    const key = p.key + s.eye;
    if (key === orderKey) return order;
    orderKey = key;
    // Rings from the outside in, each one gone around: a spiral that ends under the eye.
    const rank = p.chunks.map((c, k) => {
      const dx = c.x - s.eye[0], dy = c.y - s.eye[1], turn = Math.atan2(dy, dx) / 6.2832 + 0.5;
      return { k, v: Math.hypot(dx, dy) / 0.17 + turn };
    }).sort((a, b) => b.v - a.v);
    order = new Float64Array(rank.length);
    rank.forEach((r, i) => { const u = (i + 1) / rank.length; order[r.k] = i === rank.length - 1 ? 1 : 0.28 + 0.62 * (1 - (1 - u) ** 1.35); });
    return order;
  };

  const turned = new Float64Array(4);
  /** Where every chunk is `lead` falling seconds after the simulated moment, or at one moment of the way back. Written to one slot of the exposure. */
  function place(s: Story, law: ShatterLaw, S: number, lead: number, eyeZ: number, aperture: number, slot: number) {
    const p = law.pattern, n = p.chunks.length, b = s.bodies, due = s.back ? orderOf(s, p) : null, thick = law.thick;
    const crack = at(host.score, 'crack', S), m = s.back ? at(host.score, 'mend', S) : 0;
    for (let k = 0; k < n; k++) {
      const c = p.chunks[k], i = (k * MOMENTS + slot) * 12;
      let show = 0, open = 0, glow = 0;
      let x = c.x, y = c.y, z = -thick / 2;
      let j = 0, quat: Float64Array = turned;
      turned[0] = turned[1] = turned[2] = 0;
      turned[3] = 1;
      if (due) {
        // Drawn in: slow to leave, fastest at the moment it hits its place.
        const span = 0.34, u = clamp((m - due[k] + span) / span), left = 1 - u ** 2.4, late = (m - due[k]) * (MEND - CLOSE);
        if (u <= 0) show = -1;
        if (left > 0) {
          const dx = c.x - s.eye[0], dy = c.y - s.eye[1], d = Math.hypot(dx, dy) || 1;
          const far = d + left * (1.25 + 0.5 * hash(k, 3)), a = Math.atan2(dy, dx) - left * (1.5 + 0.7 * hash(k, 4));
          x = s.eye[0] + Math.cos(a) * far;
          y = s.eye[1] + Math.sin(a) * far;
          z += left ** 0.8 * (0.35 + 0.55 * hash(k, 5));
          const w = left * (1.6 + 2.2 * hash(k, 6)), e = hash(k, 7) * 6.283;
          shatterSpin(turned, 0, Math.cos(e) * w, Math.sin(e) * w, -left * 1.2, turned);
          open = smooth(0, 0.05, left);
        } else {
          z -= 0.012 * Math.exp(-late * 34) * Math.cos(late * 60) * smooth(0, 0.004, late);
          glow = Math.exp(-late * 9) * 0.85 * smooth(0, 0.01, late);
        }
      } else if (b && S >= times().free) {
        x = b.x[k * 3]; y = b.x[k * 3 + 1]; z = b.x[k * 3 + 2];
        quat = b.q; j = k * 4;
        if (b.free[k]) {
          // What was right under the hit is powder now.
          if (c.far < 0.02) show = -1;
          x += b.v[k * 3] * lead; y += b.v[k * 3 + 1] * lead; z += b.v[k * 3 + 2] * lead;
          shatterSpin(b.q, j, b.w[k * 3] * lead, b.w[k * 3 + 1] * lead, b.w[k * 3 + 2] * lead, turned);
          quat = turned; j = 0;
        }
        open = smooth(0.0, 0.06, Math.hypot(x - c.x, y - c.y, z + thick / 2) + (Math.abs(quat[j]) + Math.abs(quat[j + 1])) * c.radius);
        if (y + c.radius < (-tall / 2 - 0.25) * Math.max(0.1, (eyeZ - z) / FAR)) show = -1;
      }
      if (z - c.radius > eyeZ - 0.1) show = -1;
      // Radius of the blur, in slab units on the film.
      if (show === 0) {
        const soft = (aperture * z * FAR) / Math.max(0.08, eyeZ - z);
        show = soft > 0.045 ? 2 : soft > 0.011 ? 1 : 0;
      }
      const passed = smooth(0, 0.09, crack - c.when[0] - 0.03);
      pose[i] = x; pose[i + 1] = y; pose[i + 2] = z; pose[i + 3] = show;
      for (let e = 0; e < 4; e++) pose[i + 4 + e] = quat[j + e];
      // Cracked plates no longer lie in one plane; each throws the room back a little differently.
      pose[i + 8] = passed * (1 - open) * (hash(k, 8) * 0.13 - 0.095) * (0.5 + Math.exp(-c.far * 3));
      pose[i + 9] = open; pose[i + 10] = glow; pose[i + 11] = 0;
    }
  }
  const send = () => {
    gl.bindTexture(gl.TEXTURE_2D, poses.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, poses.width, poses.height, gl.RGBA, gl.FLOAT, pose);
  };
  /** How far the quickest chunk travels between two slots, in slab units on the film. */
  const travel = (from: number, to: number, eyeZ: number) => {
    let most = 0;
    for (let k = 0; k < poses.height; k++) {
      const a = (k * MOMENTS + from) * 12, b = (k * MOMENTS + to) * 12;
      if (pose[a + 3] < 0) continue;
      const z = Math.max(0.3, eyeZ - pose[a + 2]);
      const dot = pose[a + 4] * pose[b + 4] + pose[a + 5] * pose[b + 5] + pose[a + 6] * pose[b + 6] + pose[a + 7] * pose[b + 7];
      const turn = 2 * Math.acos(Math.min(1, Math.abs(dot))) * shown!.chunks[k].radius;
      most = Math.max(most, (Math.hypot(pose[a] - pose[b], pose[a + 1] - pose[b + 1]) + Math.abs(pose[a + 2] - pose[b + 2]) * 0.3 + turn) * (FAR / z));
    }
    return most;
  };
  /** The part of the half-size picture that one layer of near chunks can touch while the shutter is open. */
  const boundsOf = (layer: number, samples: number, eyeZ: number, W: number, H: number): number[] | null => {
    const box = [1, 1, -1, -1], { chunks } = shown!;
    for (let k = 0; k < poses.height; k++) for (let m = 1; m <= samples + 1; m++) {
      const i = (k * MOMENTS + m) * 12;
      if (pose[i + 3] !== layer) continue;
      const z = Math.max(0.09, eyeZ - pose[i + 2]), near = Math.max(0.09, z - chunks[k].radius), R = chunks[k].radius + 0.05;
      for (const d of [z, near]) {
        const x = pose[i] * FAR * 2 / wide / d, y = pose[i + 1] * FAR * 2 / tall / d, rx = (R * FAR * 2) / wide / d, ry = (R * FAR * 2) / tall / d;
        box[0] = Math.min(box[0], x - rx); box[1] = Math.min(box[1], y - ry); box[2] = Math.max(box[2], x + rx); box[3] = Math.max(box[3], y + ry);
      }
    }
    const [x0, y0] = [Math.floor((clamp(box[0], -1, 1) * 0.5 + 0.5) * (W >> 1)), Math.floor((clamp(box[1], -1, 1) * 0.5 + 0.5) * (H >> 1))];
    const w = Math.ceil((clamp(box[2], -1, 1) * 0.5 + 0.5) * (W >> 1)) + 1 - x0, h = Math.ceil((clamp(box[3], -1, 1) * 0.5 + 0.5) * (H >> 1)) + 1 - y0;
    return w > 1 && h > 1 ? [x0, y0, w, h] : null;
  };
  /** Thin as they are, the faces alone cast the right shadow. */
  const paintFaces = () => {
    gl.bindVertexArray(mesh!.vao);
    gl.drawElements(gl.TRIANGLES, fronts, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  };
  /** Faces first, from both sides: a splinter's outline may cross itself. The rest shows its outside only. */
  const paintSolid = (flat: boolean) => {
    gl.bindVertexArray(mesh!.vao);
    gl.drawElements(gl.TRIANGLES, sides, gl.UNSIGNED_INT, 0);
    if (!flat) {
      gl.enable(gl.CULL_FACE);
      gl.drawElements(gl.TRIANGLES, mesh!.count - sides, gl.UNSIGNED_INT, sides * 4);
      gl.disable(gl.CULL_FACE);
    }
    gl.bindVertexArray(null);
  };

  const kick = (t: number, size: number, rate: number) => (t > 0 ? size * Math.exp(-t * 13) * Math.sin(t * rate) : 0);

  return {
    layout(changed) {
      host.plate('from'); // asked for at once, so that both have arrived before the first crack
      host.plate('to');
      const m = Math.sqrt(host.width * host.height);
      wide = host.width / m;
      tall = host.height / m;
      if (changed.has('size')) sim = null;
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ clock, still, quality }) {
      const { opts: o, score: sc } = host;
      const { hit, free, hold } = times();
      const a = shot('from'), b = shot('to');
      const s = wake().at(clock);
      const ahead = clock - Math.floor(clock / DT + 1e-6) * DT;
      const only = (tex: Tex) => { gl.disable(gl.DEPTH_TEST); g.blend('off'); g.begin(null); plain.use({ picture: tex }); g.draw(); };
      const S = s.whole ? 0 : s.owned && !s.back ? s.s : s.s + ahead;
      if (s.whole || S <= hit || (S >= sc.end - 1e-4 && s.back)) return only(a);
      if (!s.back && S >= hold - 1e-4) return only(b);
      const pushed = at(sc, 'push', S), focused = at(sc, 'focus', S);
      const falling = S >= free && !s.back;
      if (falling && s.bodies && s.bodies.tau > 0.7 && pushed < 1e-5 && focused > 0.99999 && !present(s) && s.bodies.tau > 1.3) return only(b);

      const law = lawOf(s);
      upload(law);
      const W = g.canvas.width, H = g.canvas.height;
      const eye = [
        kick(S - hit - TICK, 0.0035, 70) + (falling ? kick(s.bodies?.tau ?? 0, 0.004, 55) : 0),
        kick(S - hit - TICK, 0.003, 83) + (s.back ? kick(S - sc.tracks.mend.keys[1].t, 0.003, 80) : 0), FAR - pushed,
      ];
      const focus = -GAP * focused, aperture = 0.023;
      const half = [wide / 2, tall / 2];
      const lamp = (o.light * Math.PI) / 180;
      const L = [Math.sin(lamp) * 0.95, 0.56, 0.72], Ll = Math.hypot(...L);
      const toLight = L.map((v) => v / Ll);
      const lightU = [toLight[2], 0, -toLight[0]].map((v) => v / Math.hypot(toLight[0], toLight[2]));
      const lightV = [toLight[1] * lightU[2], toLight[2] * lightU[0] - toLight[0] * lightU[2], -toLight[1] * lightU[0]];
      const wall = [half[0] * 1.12, half[1] * 1.12, GAP, 0];
      const core = linear(o.core).slice(0, 3);
      const light = { rock, shade, toLight, lightU, lightV, core, glass: o.material === 'glass' ? 1 : 0, loose: S >= free ? 1 : 0 };
      const hair = (still ? 0.85 : 1.15) / Math.min(W / wide, 900);
      const rate = falling ? mix(at(sc, 'pace', S), 0.05, s.owned ? s.grip : 0) : 0;
      const tau = s.bodies?.tau ?? 0;
      const moment = (d: number) => (falling ? (ahead + d) * rate : 0);

      /* Shadows first, from the middle of the exposure. */
      gl.disable(gl.BLEND);
      const shared = { poses, thick: o.thickness, hair, toLight, lightU, lightV, wall, eye, lens: [FAR / half[0], FAR / half[1], 0, 0], focus, jitter: [0, 0], slot: [0, 0] };
      const allBack = s.back && S >= sc.tracks.mend.keys[1].t + 0.12;
      const loose = S >= free;
      const open = still ? 1 / 60 : 1 / 110; // a screen shows more pictures a second than film
      const put = (d: number, slot: number) => place(s, law, s.back ? S + d : S, moment(d), eye[2], aperture, slot);
      put(0, 0);
      put(-open / 2, 1);
      put(open / 2, 2);
      const blurred = loose ? travel(1, 2, eye[2]) * (W / wide) : 0;
      const samples = !loose ? (still ? 6 : 3) : still ? Math.round(clamp(blurred / 2, 7, MOMENTS - 3)) : Math.round(mix(3, clamp(blurred / 9, 3, 4), quality));
      for (let i = 0; i <= samples; i++) put((i / samples - 0.5) * open, i + 1);
      send();
      const flat = !loose || allBack; // nothing has moved: only faces and chips are in sight
      gl.cullFace(gl.BACK);
      if (loose) {
        const fine = still ? 720 : 420;
        g.resize(shade, fine, fine);
        gl.enable(gl.DEPTH_TEST);
        g.begin(shade, [-9, 0, 0, 1]);
        depth.use({ ...shared, pass: 1, only: [0, 9] });
        paintFaces();
        gl.disable(gl.DEPTH_TEST);
      }
      const cw = Math.round((still ? 230 : 150) * wide), ch = Math.round((still ? 230 : 150) * tall);
      casts.forEach((t) => g.resize(t, cw, ch));
      if (loose) {
        g.begin(casts[0]);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MAX);
        gl.blendFunc(gl.ONE, gl.ONE);
        cast.use({ ...shared, pass: 2, only: [0, 9] });
        paintFaces();
        gl.blendEquation(gl.FUNC_ADD);
        gl.disable(gl.BLEND);
        for (const [from, to, dir] of [[0, 1, [0.5 / wall[0], 0]], [1, 0, [0, 0.5 / wall[1]]]] as const) {
          gl.bindTexture(gl.TEXTURE_2D, casts[from].tex);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          g.begin(casts[to]);
          blur.use({ src: casts[from], dir });
          g.draw();
        }
      }

      const nw = Math.max(4, W >> 1), nh = Math.max(4, H >> 1);
      g.resize(scene, W, H);
      g.resize(sum, W, H);
      g.resize(near, nw, nh);
      nears.forEach((t) => g.resize(t, nw, nh));
      g.begin(sum);
      const boxes = [1, 2].map((n) => boundsOf(n, samples, eye[2], W, H));
      const fall = SHATTER_G * o.gravity;
      for (let i = 0; i < samples; i++) {
        const d = ((i + 0.5) / samples - 0.5) * open, slot = [i + 1, loose ? i + 2 : i + 1];
        const r = Math.sqrt(((i * 5) % samples + 0.5) / samples) * aperture, turn = i * 2.399963;
        const jx = (((i * 0.754877 + 0.5) % 1) - 0.5) * 2 / W, jy = (((i * 0.56984 + 0.5) % 1) - 0.5) * 2 / H;
        const view = { eye, lens: [FAR / half[0], FAR / half[1], Math.cos(turn) * r, Math.sin(turn) * r], focus, jitter: [jx, jy] };
        const frame = [wide, tall, -jx * half[0], -jy * half[1]];
        gl.enable(gl.DEPTH_TEST);
        g.begin(scene, [0, 0, 0, 1]);
        const paint = { ...shared, ...light, ...view, slot, spin: i * 2.4 + 0.6, pass: 0, picture: a, frame, crack: at(sc, 'crack', S), glowAt: at(sc, 'seam', S) * (s.back ? 1.2 : 0) };
        solid.use({ ...paint, only: [0, 1] });
        paintSolid(flat);
        // Behind them: the wall, or before anything has moved the slab itself, so that no seam shows early.
        const k = flat ? 1 : (FAR + GAP) / FAR;
        plane.use({ ...view, plane: [half[0] * k, half[1] * k, flat ? -0.0006 : -GAP, 1.05], picture: flat ? a : b, fallen: casts[0], frame, wall, dark: flat ? 0 : 1 });
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        g.blend('over');
        crumb.use({ ...light, ...view, lens: shared.lens, iris: aperture, spin: i * 2.4, clocks: s.back ? [-1, -1] : [falling ? tau + moment(d) : -1, s.since > 0 ? s.since + d : -1], fall, early: open / samples, shut: (open / samples) * (s.back ? 1 / (MEND - CLOSE) : rate), drawIn: s.back ? at(sc, 'mend', S + d) : -1 });
        g.draw(crumbs!);
        g.blend('off');
        gl.disable(gl.DEPTH_TEST);
        g.blend('add');
        g.begin(sum, null);
        add.use({ src: scene, weight: 1 / samples });
        g.draw();
        boxes.forEach((box, n) => {
          if (!box) return;
          if (!i) g.begin(nears[n]);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(box[0], box[1], box[2], box[3]);
          g.blend('off');
          gl.enable(gl.DEPTH_TEST);
          g.begin(near);
          solid.use({ ...paint, only: [n + 1, n + 2] });
          paintSolid(false);
          gl.disable(gl.DEPTH_TEST);
          g.blend('add');
          g.begin(nears[n], null);
          add.use({ src: near, weight: 1 / samples });
          g.draw();
          gl.disable(gl.SCISSOR_TEST);
        });
        g.blend('off');
      }
      const dusty = o.dust > 0.01 && !s.back && s.since > 0 && tau < 1.6;
      if (dusty) {
        g.resize(veil, Math.max(4, W >> (still ? 1 : 2)), Math.max(4, H >> (still ? 1 : 2)));
        g.begin(veil);
        g.blend('over');
        puff.use({ eye, lens: [FAR / half[0], FAR / half[1], 0, 0], focus, jitter: [0, 0], clocks: [falling ? tau + moment(0) : -1, s.since], fall, rock, core, toLight, amount: o.dust });
        g.draw(puffs!, gl.TRIANGLE_STRIP);
        g.blend('off');
      }
      // What passes the lens comes last. The gaps between its few samples are closed by one more blur.
      gl.enable(gl.SCISSOR_TEST);
      boxes.forEach((box, n) => {
        if (!box) return;
        const r = (n ? 0.062 : 0.02) / Math.sqrt(samples);
        gl.scissor(box[0] * 2, box[1] * 2, box[2] * 2, box[3] * 2);
        g.begin(sum, null);
        g.blend('over');
        smear.use({ src: nears[n], round: [r / wide, r / tall] });
        g.draw();
      });
      g.blend('off');
      gl.disable(gl.SCISSOR_TEST);
      const moving = loose && (blurred / samples > 0.7 || focused > 0);
      if (moving) {
        g.resize(flow, Math.round(120 * wide), Math.round(120 * tall));
        g.begin(flow);
        g.blend('add');
        const stamps = still ? 5 : 2;
        for (let j = 0; j < stamps; j++) {
          rush.use({ iris: aperture, poses, thick: o.thickness, eye, lens: shared.lens, focus, jitter: [0, 0], slots: [1, samples + 1, 1 + Math.round((j / (stamps - 1)) * samples)] });
          if (still) g.draw(mesh!); else paintFaces();
        }
        g.blend('off');
        gl.bindTexture(gl.TEXTURE_2D, flow.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      g.begin(null);
      film.use({ sharp: sum, dust: veil, veil: dusty ? 1 : 0, flow, round: [(FAR / half[0]) * 2.2 / Math.sqrt(samples), (FAR / half[1]) * 2.2 / Math.sqrt(samples)], gap: moving ? [still ? Math.min(0.4, 7 / samples) : 1.5 / samples, still ? 12 : 5] : [0, 0] });
      g.draw();
    },
    dispose() { gl.deleteTexture(poses.tex); g.dispose(); },
  };
}

export const shatter = define({
  id: 'shatter',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.465,
  ratio: 0.625,
  least: () => 0.7, // the cracks are hairlines
  interactive: 'press',
  settle: SETTLE,
  say: () => '畫面裂開、碎落，露出後面的另一個畫面',
});
