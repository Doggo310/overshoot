import {
  Sim, at, clamp, color, define, font, num, rgba, text,
  type CommonOptions, type Host, type Key, type Renderer, type Score, type Values,
} from '../../core';
import { constructHands, type ConstructHand } from './hand';
import { constructLetters } from './letters';
import { constructFit, constructRead, type ConstructShape } from './path';
import { constructPlan, constructSide, type ConstructCut, type ConstructPlan } from './plan';

/**
 * Construct: a mark that is cut, not drawn. One black disc or slab comes in, far larger than the picture; discs and
 * half-planes are driven into it, and the last thing left standing is the mark.
 *
 * path.ts reads SVG, letters.ts reads a font. plan.ts finds the circles and lines the outline is really made of and
 * the few big cuts that leave it over. A cut runs ahead in white, the ground closes up behind it.
 */
const params = {
  mark: text('M-60 -58H-21.138A86 86 0 0 0 59.806 5.972A92 92 0 0 1 32.578 53.439L-48.882 64.843A68 68 0 0 0 -60 -34.991ZM34 24A17 17 0 1 0 0 24A17 17 0 1 0 34 24Z', '標誌', { multiline: true, hint: '貼上 SVG 路徑，或整段 <svg>' }),
  text: text('', '改用文字', { max: 30, multiline: true, hint: '填了就用這幾個字的外形，不用上面的標誌' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '只用在文字' }),
  size: num(1, '大小', { min: 0.4, max: 1.3, step: 0.01, unit: '×', hint: '完成時標誌佔畫面多少' }),
  cuts: num(16, '最多幾刀', { min: 2, max: 32, step: 1, unit: '刀', hint: '刀數不夠時，剩下的由最後一刀整片修齊' }),
  open: num(2.1, '開場放大', { min: 1, max: 4, step: 0.05, unit: '×', hint: '開場離得多近，之後邊切邊退' }),
  turn: num(-40, '鏡頭轉角', { min: -90, max: 90, step: 1, unit: '°', hint: '從這個角度轉正' }),
  pace: num(1, '節奏', { min: 0.6, max: 1.8, step: 0.05, unit: '×', hint: '刀與刀之間隔多久' }),
  blade: num(0.16, '白邊', { min: 0, max: 0.35, step: 0.01, unit: '秒', hint: '底色晚多久補上；越久，切過去的白越寬' }),
  weight: num(0.5, '重量', { min: 0, max: 1, hint: '到位時衝過頭多少，拖曳放開時也一樣' }),
  ground: color('#f0240a', '底色', { clear: true }),
  ink: color('#0a0a0a', '標誌顏色'),
  white: color('#f4f4f2', '刀的顏色'),
};
type Options = Values<typeof params> & CommonOptions;

/** Seconds between one cut and the next: phrases, not a metronome. */
const CONSTRUCT_GAPS = [0.14, 0.56, 0.24, 0.56, 0.22, 0.42];
const CONSTRUCT_BIG = 6;

function score(o: Options, units: number): Score {
  const n = Math.max(2, units), p = o.pace, over = 0.008 + 0.034 * o.weight;
  const beats: Key[] = [{ t: 0, v: 0 }];
  let s = 0;
  for (let i = 1; i <= Math.min(CONSTRUCT_BIG, n - 2); i++) beats.push({ t: (s += CONSTRUCT_GAPS[i - 1] * p), v: i });
  if (n - 2 > CONSTRUCT_BIG) beats.push({ t: (s += Math.min(1.1, 0.07 * (n - 2 - CONSTRUCT_BIG)) * p), v: n - 2 });
  const cut = beats[1]?.t ?? 0, nick = beats[CONSTRUCT_BIG + 1] ? beats[CONSTRUCT_BIG].t + 0.05 : 0;
  const last = s + (n > 2 ? 0.52 : 0.5) * p, slam = last + 0.92, open = slam + 0.3;
  const hold = open + 1.95, go = hold + 0.2, end = go + 1.1;
  return {
    tracks: {
      first: { label: '第一刀', count: 1, keys: [
        { t: 0, v: 0.5, e: [0.3, 0.3, 0.16, 1] }, { t: 0.86, v: 1 + over * 0.5, e: [0.4, 0, 0.4, 1] }, { t: 1.12, v: 1, e: 'hold' },
        { t: end - 0.62, v: 0, e: [0.4, 0.1, 0.75, 0.7] }, { t: end, v: 0.5 },
      ] },
      beat: { label: '下刀', unit: '刀', count: 1, keys: beats },
      cut: { label: '大刀', count: 1, keys: [{ t: cut, v: 0, e: [0.34, 0.05, 0.1, 1] }, { t: cut + 0.74, v: 1 + over, e: [0.4, 0, 0.4, 1] }, { t: cut + 1.0, v: 1 }] },
      nick: { label: '細部', count: 1, keys: [{ t: nick, v: 0, e: [0.3, 0.1, 0.1, 1] }, { t: nick + 0.5, v: 1 + over * 0.6, e: [0.4, 0, 0.4, 1] }, { t: nick + 0.68, v: 1 }] },
      last: { label: '最後一刀', count: 1, keys: [
        { t: last, v: 0, e: [0.2, 0.3, 0.1, 1] }, { t: last + 0.55, v: 0.8, e: [0.4, 0, 0.6, 1] }, { t: slam - 0.13, v: 0.785, e: [0.6, 0, 0.7, 0.8] },
        { t: slam, v: 1 + over, e: [0.3, 0, 0.4, 1] }, { t: slam + 0.2, v: 1 },
      ] },
      open: { label: '開口', count: 1, keys: [{ t: slam + 0.16, v: 0, e: [0.7, 0, 0.12, 1] }, { t: open + 0.16, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 1, e: [0.5, 0, 0.3, 1] }, { t: last * 0.45, v: 0.62, e: [0.6, 0, 0.3, 1] }, { t: last + 0.35, v: 0.12, e: 'linear' },
        { t: slam - 0.02, v: 0.1, e: [0.1, 0.9, 0.3, 1] }, { t: slam + 0.3, v: 0.07, e: [0.3, 0.3, 0.6, 0.8] }, { t: hold, v: 0 },
      ] },
      through: { label: '穿過去', count: 1, keys: [{ t: go, v: 0, e: [0.4, 0, 0.5, 1] }, { t: go + 0.36, v: -0.05, e: [0.36, 0.06, 0.8, 0.6] }, { t: end - 0.12, v: 1 }] },
    },
    marks: [{ t: slam, label: '最後一刀' }, { t: open, label: '完成' }, { t: go, label: '穿過去' }],
    hold,
    end,
  };
}

/** Plans already made: the same mark is not taken apart twice. */
const constructDrawer = new Map<string, ConstructPlan>();
function constructPlanFor(o: Options, aspect: number, fresh: boolean): ConstructPlan {
  const key = JSON.stringify([o.text.trim() ? [o.text, o.font, aspect] : o.mark, o.cuts, o.seed]);
  if (fresh) constructDrawer.delete(key);
  let plan = constructDrawer.get(key);
  if (!plan) {
    const fit = (s: ConstructShape | null) => s && constructFit(s);
    const got = fit(o.text.trim() ? constructLetters(o.text, o.font, aspect) : constructRead(o.mark)) ?? fit(constructRead(params.mark.default))!;
    plan = constructPlan(got.shape, got.width, got.height, Math.round(o.cuts), o.seed);
    if (constructDrawer.size > 24) constructDrawer.clear();
    constructDrawer.set(key, plan);
  }
  return plan;
}

const CONSTRUCT_WIDE = 80; // half the size of a plane without end, in units of the mark

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  // Graphics cards smooth an edge in four steps, which shows on a screen of plain resolution. Flat colour is cheap
  // enough to fill without the card there, in 256 steps.
  const ctx = canvas.getContext('2d', { willReadFrequently: host.dpr < 1.5 })!;
  let plan!: ConstructPlan;
  let units = 2;
  let sim: Sim<ConstructHand> | null = null;
  let starts: number[] = [];

  /** Pixels per unit of the finished mark, and how far the corners of the picture are from its middle. */
  const scale = () => Math.min((host.width * 0.76) / plan.width, (host.height * 0.78) / plan.height) * host.opts.size;
  const far = () => Math.hypot(host.width, host.height) / 2 / scale();

  const camera = (t: number) => {
    const v = at(host.score, 'camera', t);
    return { zoom: host.opts.open ** v, angle: (host.opts.turn * Math.PI / 180) * Math.sign(v) * Math.abs(v) ** 1.6 };
  };

  /** How far cut i has come at time t, 0..1. The first one is on its way before the loop begins. */
  const reach = (i: number, t: number) => {
    const s = host.score;
    if (i === 0) {
      if (t >= 0) return at(s, 'first', Math.min(t, s.hold));
      const k = s.tracks.first.keys; // the end of the loop runs into its beginning
      return s.end + t > (k[k.length - 2]?.t ?? s.end) ? at(s, 'first', s.end + t) : 0;
    }
    if (i === units - 1) return at(s, 'last', t);
    const id = i > CONSTRUCT_BIG ? 'nick' : 'cut';
    return at(s, id, t - starts[i] + s.tracks[id].keys[0].t);
  };

  /** Lay the pen where a cut is when it still has `u` of its way to go. */
  const carry = (i: number, u: number, x: number, y: number) => {
    // Just out of sight at the moment it sets off: the whole way is seen.
    const c = plan.cuts[i], R = far() / camera(i ? starts[i] : 0).zoom, away = Math.hypot(c.x, c.y);
    let k = 1, a = 0, shift = 0, dx = c.dx, dy = c.dy;
    if (!i) {
      // The block itself: it is the black that comes in, not the cut.
      const out = c.kind === 'plane' ? (R + away) / Math.cos(0.6) : R + away + c.reach * 1.2;
      k = c.kind === 'plane' ? 1 : 1.2 ** u;
      a = c.kind === 'plane' ? c.turn * 0.6 * u : 0;
      shift = (c.kind === 'plane' ? -out : out) * u;
    } else if (c.kind === 'plane') {
      a = c.turn * 1.15 * u;
      shift = ((R + away) / Math.cos(1.15)) * (u > 0 ? u ** 1.5 : u * 0.35);
    } else if (c.kind === 'body') {
      k = Math.max(1.2, (R * 2.1 + away) / c.reach) ** u;
      shift = R * u;
    } else {
      const big = c.kind === 'disc' ? (c.reach > 0.3 ? 1.5 : 8) : c.area > 0 ? 2.4 : 1;
      k = big ** u;
      if (c.area > 0 && c.kind === 'cell') a = c.turn * 0.9 * u;
      shift = (R + away + c.reach * big) * u;
      const swing = c.kind === 'disc' ? c.turn * (c.reach > 0.3 ? 0.4 : 1.1) * Math.max(0, u) : 0;
      [dx, dy] = [dx * Math.cos(swing) - dy * Math.sin(swing), dx * Math.sin(swing) + dy * Math.cos(swing)];
    }
    ctx.translate(c.x + dx * shift + x, c.y + dy * shift + y);
    ctx.rotate(a);
    ctx.scale(k, k);
    ctx.translate(-c.x, -c.y);
  };
  const outline = (p: ConstructCut['prims'][number]) => {
    const B = CONSTRUCT_WIDE;
    ctx.beginPath();
    if (p.kind === 'line') {
      const x = p.nx * p.d, y = p.ny * p.d;
      ctx.moveTo(x - p.ny * B, y + p.nx * B);
      ctx.lineTo(x - p.ny * B + p.nx * B, y + p.nx * B + p.ny * B);
      ctx.lineTo(x + p.ny * B + p.nx * B, y - p.nx * B + p.ny * B);
      ctx.lineTo(x + p.ny * B, y - p.nx * B);
      ctx.closePath();
    } else {
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      if (p.out) ctx.rect(-B, -B, B * 2, B * 2);
    }
  };
  /** Fill what a cut takes away. */
  const stamp = (i: number, u: number, x: number, y: number) => {
    const { prims } = plan.cuts[i];
    ctx.save();
    carry(i, u, x, y);
    prims.forEach((p, k) => { outline(p); if (k < prims.length - 1) ctx.clip('evenodd'); else ctx.fill('evenodd'); });
    ctx.restore();
  };

  /** What cut 0 leaves standing: the block. */
  const block = (u: number, x: number, y: number) => {
    const p = plan.cuts[0].prims[0], B = CONSTRUCT_WIDE;
    ctx.save();
    carry(0, u, x, y);
    ctx.beginPath();
    if (p.kind === 'disc') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    else {
      const ex = p.nx * p.d, ey = p.ny * p.d;
      ctx.moveTo(ex - p.ny * B, ey + p.nx * B);
      ctx.lineTo(ex - p.ny * B - p.nx * B, ey + p.nx * B - p.ny * B);
      ctx.lineTo(ex + p.ny * B - p.nx * B, ey - p.nx * B - p.ny * B);
      ctx.lineTo(ex + p.ny * B, ey - p.nx * B);
    }
    ctx.fill();
    ctx.restore();
  };

  const ground = () => {
    const clear = host.opts.ground === 'transparent';
    ctx.globalCompositeOperation = clear ? 'destination-out' : 'source-over';
    ctx.fillStyle = clear ? '#000' : host.opts.ground;
  };
  const solid = (css: string) => { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = css; };
  /** The blade, thinning out into the ground when it is no wider than a hair. */
  const blade = (px: number) => {
    const o = host.opts;
    if (px >= 1 || o.ground === 'transparent') return solid(o.white);
    const a = rgba(o.white), b = rgba(o.ground), k = px * px;
    solid(`rgb(${[0, 1, 2].map((i) => Math.round((b[i] + (a[i] - b[i]) * k) * 255)).join(' ')})`);
  };
  const flood = () => ctx.fillRect(-CONSTRUCT_WIDE, -CONSTRUCT_WIDE, CONSTRUCT_WIDE * 2, CONSTRUCT_WIDE * 2);

  const frame = (zoom: number, angle: number, x = 0, y = 0) => {
    const px = canvas.width / host.width, s = scale() * zoom * px;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(canvas.width / 2 + x * px, canvas.height / 2 + y * px);
    ctx.rotate(angle);
    ctx.scale(s, s);
  };

  const spot = (fx: number, fy: number, t: number): [number, number] => {
    const { zoom, angle } = camera(Math.min(t, host.score.hold)), s = scale() * zoom;
    const x = (fx - 0.5) * host.width / s, y = (fy - 0.5) * host.height / s;
    return [x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) + y * Math.cos(angle)];
  };
  const pick = (x: number, y: number, t: number, h: ConstructHand) => {
    let best = -1, near = Infinity;
    plan.cuts.forEach((c, i) => {
      if (reach(i, t) < 0.9) return;
      const d = Math.min(...c.prims.map((p) => constructSide(p, x - h.x[i], y - h.y[i])));
      // In the open: the smallest cut that is here. On the mark: the one whose edge is closest, discs first.
      const v = d > 0 ? Math.abs(c.area) * 1e-6 + (c.area < 0 ? 0.5 : 0) - 10 : -d * (c.kind === 'disc' || c.kind === 'body' ? 0.7 : 1);
      if (v < near) { near = v; best = i; }
    });
    return best;
  };

  return {
    layout(changed) {
      const o = host.opts;
      const letters = !!o.text.trim();
      if (letters) host.needFont(o.font, o.text);
      const aspect = Math.round(clamp(host.width / host.height, 0.5, 2.5) * 4) / 4;
      const before = plan;
      plan = constructPlanFor(o, aspect, letters && changed.has('font'));
      units = Math.max(2, plan.cuts.length + (plan.trim || plan.cuts.length < 2 ? 1 : 0));
      if (plan !== before) sim = null;
      sim?.forget(0);
      return units;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      const { opts: o, score: s, width: W, height: H } = host;
      const lag = o.blade;
      // When cut i goes in: the moment the staircase of the beat track reaches its number.
      const keys = s.tracks.beat.keys;
      starts = Array.from({ length: units }, (_, i) => {
        const k = keys.findIndex((q) => q.v >= i);
        if (k <= 0) return keys[0].t;
        const a = keys[k - 1], b = keys[k];
        return a.t + ((b.t - a.t) * (i - a.v)) / (b.v - a.v || 1);
      });
      const hand = host.input.touches.length ? (sim ??= new Sim(constructHands({ count: plan.cuts.length, spot, pick, weight: () => host.opts.weight, trail: () => host.opts.blade }), host.input)).at(clock) : null;
      const moved = (i: number) => !!hand && (hand.held === i || !!hand.x[i] || !!hand.y[i] || !!hand.tx[i] || !!hand.ty[i]);
      const view = camera(Math.min(t, s.hold));
      const size = scale();

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const exact = () => { ground(); flood(); solid(o.ink); ctx.fill(plan.path, plan.shape.rule); };
      const cut = (i: number, now: number, first = i === 0) => {
        const u = 1 - reach(i, now), v = 1 - reach(i, now - lag);
        const x = hand?.x[i] ?? 0, y = hand?.y[i] ?? 0, tx = hand?.tx[i] ?? 0, ty = hand?.ty[i] ?? 0;
        if (hand?.held === i) {
          solid(o.white);
          if (first) { flood(); solid(o.ink); block(u, x, y); } else stamp(i, u, x, y);
          return;
        }
        const px = (Math.abs(u - v) * (far() + 1) + Math.hypot(x - tx, y - ty)) * size;
        if (first) {
          if (u < 1 && px > 0.02) { blade(px); block(u, x, y); }
          if (v < 1) { solid(o.ink); block(v, tx, ty); }
          return;
        }
        if (u < 1 && px > 0.02) { blade(px); stamp(i, u, x, y); }
        if (v < 1) { ground(); stamp(i, v, tx, ty); }
      };

      const opened = at(s, 'open', t);
      const through = at(s, 'through', t), ahead = t > s.hold ? Math.max(through, at(s, 'through', t + Math.max(0.03, lag * 0.5))) : 0;
      if (opened >= 1) {
        if (t > s.hold && (through || ahead)) {
          // Through the opening, until its edge has passed all four corners. White is where the edge has been or will be.
          const [dx, dy, dr] = plan.gate, need = Math.max(1.5, (Math.hypot(W, H) / 2 / (dr * size)) * 1.06);
          const go = (p: number) => {
            const k = need ** p, stay = 1 - (1 - 1 / k) / (1 - 1 / need), a = o.turn * -0.012 * p;
            const c = Math.cos(a), q = Math.sin(a);
            frame(view.zoom * k, view.angle + a, size * view.zoom * (dx * stay - (dx * c - dy * q) * k), size * view.zoom * (dy * stay - (dx * q + dy * c) * k));
          };
          const { path, shape: { rule } } = plan;
          frame(1, 0); ground(); flood();
          if (through < 1) {
            solid(o.white);
            go(ahead); ctx.fill(path, rule);
            go(through); ctx.fill(path, rule);
            ctx.save();
            ctx.clip(path, rule);
            go(ahead); solid(o.ink); ctx.fill(path, rule);
            ctx.restore();
          }
          const start = camera(0);
          frame(start.zoom, start.angle);
          cut(0, t - s.end);
          return;
        }
        frame(view.zoom, view.angle);
        const away = plan.cuts.map((_, i) => i).filter(moved);
        if (!away.length) { exact(); return; }
        // The rest stays exact: only what the moved cuts had taken away is black again.
        solid(o.ink); flood();
        ctx.save();
        for (const i of away) {
          const c = plan.cuts[i];
          // Not inside this cut. For a cell that is: outside any of its sides, which even-odd cannot say in one go.
          if (c.prims.length === 1) { outline(c.prims[0]); ctx.rect(-CONSTRUCT_WIDE - 1, -CONSTRUCT_WIDE - 1, CONSTRUCT_WIDE * 2 + 2, CONSTRUCT_WIDE * 2 + 2); ctx.clip('evenodd'); }
        }
        ground(); flood();
        solid(o.ink); ctx.fill(plan.path, plan.shape.rule);
        ctx.restore();
        for (const i of away) if (plan.cuts[i].prims.length > 1) { solid(o.ink); stamp(i, 0, 0, 0); }
        plan.cuts.forEach((_, i) => { if (!moved(i)) { ground(); stamp(i, 0, 0, 0); } });
        for (const i of away) cut(i, t, false);
        return;
      }

      frame(view.zoom, view.angle);
      ground(); flood();
      const whole = plan.cuts.length === units;
      for (let i = 0; i < plan.cuts.length - (whole ? 1 : 0); i++) cut(i, t);
      const u = 1 - reach(units - 1, t);
      if (u >= 1) return;
      if (whole) {
        const i = units - 1, c = plan.cuts[i], x = hand?.x[i] ?? 0, y = hand?.y[i] ?? 0;
        solid(o.white);
        stamp(i, u, x, y);
        if (opened <= 0) return;
        // The ground slides in under it, and the opening is open.
        ctx.save();
        carry(i, u, x, y);
        for (const p of c.prims) { outline(p); ctx.clip('evenodd'); }
        const l = (1 - opened) * c.reach * 2.1;
        ctx.translate(-c.dx * l, -c.dy * l);
        ground();
        flood();
        ctx.restore();
        return;
      }
      // One straight edge right through the picture, and behind it the mark as it was given.
      const R = far() * 1.02, side = (p: number) => {
        ctx.beginPath();
        ctx.save();
        ctx.rotate(-0.38 - view.angle);
        ctx.rect(-CONSTRUCT_WIDE, -CONSTRUCT_WIDE, CONSTRUCT_WIDE - R + 2 * R * p, CONSTRUCT_WIDE * 2);
        ctx.restore();
      };
      // It waits at the edge of the picture, then goes across in one stroke.
      const v = 1 - u;
      solid(o.white); side(v < 0.8 ? v * 0.24 : 0.19 + (v - 0.8) * 4.05); ctx.fill();
      ctx.save();
      side(opened); ctx.clip();
      exact();
      ctx.restore();
    },
  };
}

export const construct = define({
  id: 'construct',
  params,
  score,
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 2,
  say: (o) => o.text.trim().replace(/\s*\n\s*/g, ' ') || '標誌',
});
