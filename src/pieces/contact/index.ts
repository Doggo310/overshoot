import {
  GL, Sim, at, clamp, color, define, font, linear, media, mediaKit, mix, pick, quadVert, rgba, scrollKit, scrollParams, smooth, stream, text,
  type Host, type Mesh, type Plate, type Renderer, type Target, type Values,
} from '../../core';
import {
  CONTACT_FRAMES, CONTACT_STEP, contactAt, contactBox, contactCross, contactGl, contactInto, contactInvert, contactItems, contactKept, contactLens, contactMove, contactMul,
  contactOnSheet, contactOut, contactPace, contactPlan, contactReach, contactRing, contactScore, type ContactItem, type ContactMat, type ContactPlan, type ContactPose, type ContactQuad, type ContactStroke,
} from './film';
import { CONTACT_CELLS, CONTACT_MONO, CONTACT_RIM, contactEdge, contactOverview, contactPage, contactTitle, type ContactPage, type ContactSheetPlan } from './type';
import { contactFilmFrag, contactPlateFrag, contactSheetFrag, contactTypeFrag, contactTypeVert, contactWaxFrag, contactWaxVert } from './shaders';

/**
 * Contact: a roll of film printed on one sheet, thirty frames at their real proportions. A loupe goes down to it, runs
 * along a strip, stops; a grease pencil marks the frame that is kept, and that frame comes up until it is the page.
 */
const params = {
  ...scrollParams,
  picture1: media('', '圖一', { hint: '第一張選片；彩色照片會印成黑白' }),
  picture2: media('', '圖二'),
  picture3: media('', '圖三'),
  picture4: media('', '圖四'),
  picture5: media('', '圖五'),
  picture6: media('', '圖六'),
  title: text('Thirty frames.\nTwo kept.', '標題', { multiline: true, max: 80 }),
  items: text([
    'Ball on a ramp | 1/125 s at f/8. One frame earlier it had not moved. By frame 11 it had left the picture.',
    'Road, nobody | Four frames spent waiting for a car. None came. The second is the one.',
  ].join('\n'), '選片', { multiline: true, max: 900, hint: '一行一張，最多四張：圖說 | 說明' }),
  edge: text('SAFETY FILM  ISO 400', '片邊字樣', { max: 22, hint: '印在齒孔外側，和格號排在一起' }),
  font: font('600 "Helvetica Neue", Arial, sans-serif'),
  sheet: pick('print', '樣張', { print: '印在相紙上', negative: '燈箱上的負片' }, { hint: '負片放大成頁時會轉成正片' }),
  red: color('#f0240a', '紅筆顏色'),
};
type Options = Values<typeof params>;
type Hand = { x: number; y: number; vx: number; vy: number; down: boolean; px: number; py: number; since: number; far: number; tap: { x: number; y: number; t: number; ox: number; oy: number }[] };
/** One instant: where the camera is, and which frame is off the sheet and how far. */
interface Moment { pose: ContactPose; frame: number; grow: number; open: number; page: ContactPage | null }

const contactPictures = ['picture1', 'picture2', 'picture3', 'picture4', 'picture5', 'picture6'] as const;
const contactIdentity: ContactMat = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function mount(host: Host<Options>): Renderer {
  const g = new GL(host.canvas(), { alpha: false });
  const { gl } = g;
  const develop = g.program(quadVert, contactPlateFrag);
  const sheet = g.program(quadVert, contactSheetFrag);
  const wax = g.program(contactWaxVert, contactWaxFrag);
  const type = g.program(contactTypeVert, contactTypeFrag);
  const film = g.program(quadVert, contactFilmFrag);
  const scene: Target = g.target(4, 4);

  const noise = (() => {
    const r = stream(77), n = 256, data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { data[i * 4] = ((r() + r()) / 2) * 255; data[i * 4 + 3] = 255; }
    // The second channel is coarser: clumps of the first.
    for (let i = 0; i < n * n; i++) { let s = 0; for (let k = 0; k < 9; k++) s += data[(((i % n) + (k % 3)) % n + ((((i / n) | 0) + ((k / 3) | 0)) % n) * n) * 4]; data[i * 4 + 1] = clamp((s / 9 - 127) * 2.2 + 127, 0, 255); }
    return g.texture({ data, width: n, height: n, channels: 4 }, { repeat: true, mipmap: true });
  })();

  /* Six plates in shades of grey, one behind the other. */
  const roll = gl.createTexture()!, raw = gl.createTexture()!, dark = gl.createFramebuffer()!;
  let rollW = 0, rollH = 0;
  const seen = [-1, -1, -1, -1, -1, -1];
  gl.bindTexture(gl.TEXTURE_2D, raw);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const plateSize = () => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const high = Math.min(Math.max(host.height, host.width / 1.5) * 1.04, 1360 / ratio);
    return [Math.round(high * 1.5), Math.round(high)] as const;
  };
  const load = () => {
    const [w, h] = plateSize();
    const plates: Plate[] = contactPictures.map((k) => host.plate(k, w, h));
    const { width, height } = plates[0].canvas;
    if (width !== rollW || height !== rollH) {
      [rollW, rollH] = [width, height];
      seen.fill(-1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, roll);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, width, height, 6, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    }
    let fresh = false;
    plates.forEach((p, i) => {
      if (seen[i] === p.version || p.canvas.width !== rollW) return;
      seen[i] = p.version;
      fresh = true;
      gl.bindTexture(gl.TEXTURE_2D, raw);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, roll, 0, i);
      gl.viewport(0, 0, rollW, rollH);
      g.blend('off');
      develop.use({ src: { tex: raw, width: rollW, height: rollH } });
      g.draw();
    });
    if (!fresh) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, roll);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  };

  /* Words: coverage only, one byte a pixel. */
  const ink = (mip: boolean) => {
    const tex = gl.createTexture()!, c = document.createElement('canvas');
    let key = '';
    return {
      tex: { tex, width: 1, height: 1 }, c, dispose: () => gl.deleteTexture(tex),
      /** Set again only when what it depends on has changed. */
      make(k: string, paint: (c: HTMLCanvasElement) => void) {
        if (k === key) return;
        key = k;
        paint(c);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        if (mip) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      },
    };
  };
  const rim = ink(true), heading = ink(false), words = ink(false);

  /* What the pencil can draw: three hands' worth of each, so no two marks beside each other are the same. */
  type Line = ContactStroke & { mesh: Mesh };
  const line = (s: ContactStroke): Line => ({ ...s, mesh: g.mesh({ at: { size: 2, data: s.at }, edge: { size: 2, data: s.out }, info: { size: 3, data: s.info } }, ['at', 'edge', 'info']) });
  const boxes = [1, 2, 3].map((n) => line(contactBox(1.25, n)));
  const crosses = [1, 2, 3].map((n) => contactCross(1.05, n).map(line));
  let rings: Line[] = [];

  let plan: ContactPlan = contactPlan(1), over!: ContactSheetPlan, items: ContactItem[] = [], pages: ContactPage[] = [], big: ContactPage;
  let near = 10, focal = 1000, stamp = 0;
  const strips = new Float32Array(24), shots = new Float32Array(120), shuts = new Float32Array(120);

  /* ---- the hand ---- */
  const step = 1 / 120;
  let sim: Sim<Hand> | null = null;
  const still_ = (): Hand => ({ x: 0, y: 0, vx: 0, vy: 0, down: false, px: 0, py: 0, since: 9, far: 0, tap: [] });
  const makeSim = () => {
    sim = new Sim<Hand>({
      dt: step, every: 40, init: still_, clone: (s) => ({ ...s, tap: s.tap.slice() }),
      advance(s, t, input) {
        const q = input.at(t + step), x = q.x * host.width, y = q.y * host.height;
        if (q.down) {
          if (!s.down) { s.px = x; s.py = y; s.far = 0; s.since = 0; s.vx = s.vy = 0; }
          // The sheet has some weight: it follows the finger a few hundredths behind.
          const k = 1 - Math.exp(-step / 0.03), dx = x - s.px, dy = y - s.py;
          s.x += dx; s.y += dy;
          s.vx = mix(s.vx, dx / step, k); s.vy = mix(s.vy, dy / step, k);
          s.far = Math.max(s.far, s.far + Math.hypot(dx, dy));
          s.px = x; s.py = y; s.since += step;
        } else {
          if (s.down) { if (s.far < 7 && s.since < 0.45) s.tap.push({ x: x - host.width / 2, y: y - host.height / 2, t, ox: s.x, oy: s.y }); s.since = 0; }
          s.since += step;
          // Let go: it slides on, slows down, and is drawn back to where the loupe wants it.
          const pull = 46 * smooth(0.2, 0.9, s.since), drag = mix(2.6, 2 * Math.sqrt(46), smooth(0.2, 0.9, s.since));
          s.vx += (-pull * s.x - drag * s.vx) * step; s.vy += (-pull * s.y - drag * s.vy) * step;
          s.x += s.vx * step; s.y += s.vy * step;
          if (s.since > 0.9 && Math.hypot(s.x, s.y) < 0.15 && Math.hypot(s.vx, s.vy) < 1) s.x = s.y = s.vx = s.vy = 0;
        }
        s.down = q.down;
      },
    }, host.input);
  };

  /* ---- where everything is ---- */
  const poseAt = (t: number, grow: number, ox: number, oy: number): ContactPose => {
    const s = host.score, n = at(s, 'near', t), lean = at(s, 'lean', t) * smooth(0, 0.7, n);
    const fx = at(s, 'x', t) * CONTACT_STEP + CONTACT_STEP / 2, fy = at(s, 'y', t);
    const r = clamp(Math.floor(fy), 0, plan.strips.length - 1), r2 = Math.min(r + 1, plan.strips.length - 1), f = clamp(fy - r);
    const a = contactOnSheet(plan.strips[r], fx, 17.5), b = contactOnSheet(plan.strips[r2], fx, 17.5);
    const [mx, my] = [mix(a[0], b[0], f), mix(a[1], b[1], f)];
    const scale = Math.exp(mix(Math.log(over.scale), Math.log(near), n));
    // Going down to a point: it stays put on the stage's way, everything else leaves.
    const k = (1 / scale - 1 / near) / (1 / over.scale - 1 / near);
    const back = scale * (1 - 0.2 * grow);
    return { x: mix(mx, over.x, k) - ox / back, y: mix(my, over.y, k) - oy / back, scale: back, tilt: 0.42 * lean, pan: -0.2 * lean, roll: -0.085 * lean };
  };
  /** Tapped frames: when each comes up and when it may go back down. */
  const tapped = (hand: Hand | null, t: number, clock: number) => {
    const list: { frame: number; t: number; from: number; back: number }[] = [];
    const s = host.score, scrolled = host.scrolled;
    const when = (c: number) => (scrolled ? t : Math.min(c, s.hold));
    for (const q of hand?.tap ?? []) {
      const last = list[list.length - 1];
      if (q.t > clock || (last && q.t < last.back + 0.45)) continue;
      const tt = when(q.t);
      if (at(s, 'grow', tt) > 0) continue;
      const spot = contactMove(contactLens(poseAt(tt, 0, q.ox, q.oy), focal), q.x, q.y);
      const frame = contactAt(plan, spot[0], spot[1]);
      if (frame < 0) continue;
      // It goes back when the sheet is there to receive it.
      let back = q.t + 2.3;
      while (back < q.t + 9 && !scrolled && (at(s, 'grow', when(back)) > 0 || at(s, 'grow', when(back + 0.45)) > 0)) back += 0.05;
      list.push({ frame, t: q.t, from: q.t + 0.4, back });
    }
    return list;
  };
  type Taps = ReturnType<typeof tapped>;
  const momentAt = (t: number, clock: number, hand: Hand | null, taps: Taps, dt: number): Moment => {
    const s = host.score, tap = taps.find((q) => clock >= q.t && clock < q.back + 0.45);
    const ox = hand ? hand.x + hand.vx * dt : 0, oy = hand ? hand.y + hand.vy * dt : 0;
    if (tap) {
      const c = clock + dt, up = smooth(0, 1, (c - tap.from) / 0.5) ** 1.4, down = smooth(0, 1, (c - tap.back) / 0.42);
      const grow = clamp(Math.min(up, 1 - down));
      // The sheet waits while a frame is picked from it; under the opened page time goes on.
      const tt = host.scrolled ? t : clock < tap.from + 0.52 ? Math.min(tap.t, s.hold) : t;
      return { pose: poseAt(tt, grow, ox, oy), frame: tap.frame, grow, open: 0, page: null };
    }
    const u = clamp(t + dt, 0, s.end), grow = at(s, 'grow', u);
    const k = clamp(Math.ceil(at(s, 'pencil', t) / 2 - 1e-6) - 1, 0, items.length - 1);
    return { pose: poseAt(u, grow, ox, oy), frame: grow > 0 ? contactKept[k] : -1, grow, open: at(s, 'open', u), page: pages[k] };
  };
  /** The loose frame at one instant: its corners on the stage and its window on the plate. */
  const looseAt = (m: Moment, ox: number, oy: number) => {
    const shot = plan.shots[m.frame], r = Math.floor(m.frame / CONTACT_FRAMES), a = (m.frame % CONTACT_FRAMES) * CONTACT_STEP + 1;
    const flat = contactInvert(contactLens({ ...m.pose, scale: m.pose.scale / (1 - 0.2 * m.grow) }, focal));
    const ring = shot.turned ? [[0, 24], [0, 0], [36, 0], [36, 24]] : [[0, 0], [36, 0], [36, 24], [0, 24]];
    const [w, h] = [host.width, host.height];
    const pic = (m.page ?? big).picture;
    const [x, y, pw, ph] = [mix(0, pic[0], m.open), mix(0, pic[1], m.open), mix(w, pic[2], m.open), mix(h, pic[3], m.open)];
    const full = [x, y, x + pw, y, x + pw, y + ph, x, y + ph];
    const quad: ContactQuad = [];
    let k0 = 1;
    ring.forEach(([fx, fy], i) => {
      const s = contactOnSheet(plan.strips[r], a + fx, 5.5 + fy), p = contactMove(flat, s[0], s[1]);
      quad.push(mix(p[0], full[i * 2] - w / 2, m.grow), mix(p[1], full[i * 2 + 1] - h / 2, m.grow));
      if (i === 3) { const q = contactOnSheet(plan.strips[r], a + ring[0][0], 5.5 + ring[0][1]), o = contactMove(flat, q[0], q[1]); k0 = Math.hypot(o[0] - p[0], o[1] - p[1]) / shot.size; }
    });
    const wide = Math.hypot(quad[2] - quad[0], quad[3] - quad[1]), high = Math.hypot(quad[6] - quad[0], quad[7] - quad[1]);
    // Px per height of the plate: from its size on the sheet to the one that fills the stage, never less than the frame needs.
    const k = Math.max(Math.exp(mix(Math.log(k0), Math.log(Math.max(h, w / 1.5) * 1.02), m.grow)), high, wide / 1.5);
    const pane = [wide / k / 1.5, high / k];
    const place = (c: number, size: number, off: number) => clamp(c - size / 2 - off, 0, Math.max(0, 1 - size));
    return {
      quad, k,
      into: contactGl(contactInto(quad)),
      side: [wide, high, shot.size, 0],
      pane: [place(mix(shot.x, 0.5, m.grow), pane[0], (ox / k / 1.5) * m.grow), place(mix(shot.y, 0.5, m.grow), pane[1], (oy / k) * m.grow), pane[0], pane[1]],
      layer: shot.picture,
    };
  };

  return {
    layout(changed) {
      const { opts: o, width: w, height: h } = host;
      for (const f of [o.font, CONTACT_MONO]) host.needFont(f, `${o.title}${o.items}${o.edge}0123456789A`);
      if (!sim || changed.has('*') || changed.has('size')) makeSim();
      items = contactItems(o.items);
      over = contactOverview(w, h);
      near = Math.min((h * 0.93) / 35, (w * 0.8) / 36);
      focal = Math.max(w, h) * 1.9;
      stamp++;
      const at_ = contactPage(w, h, { name: '', text: '' }, 1, o.font);
      big = { ...at_, picture: [0, 0, w, h] };
      rings.forEach((r) => r.mesh.dispose());
      pages = items.map((item, i) => contactPage(w, h, item, contactKept[i] + 1, o.font));
      rings = pages.map((p, i) => line(contactRing(p.ring[2], p.ring[3], Math.max(2.1, p.ring[3] * 0.13), i + 2)));
      plan = contactPlan(o.seed);
      plan.strips.forEach((s, i) => strips.set([s.x, s.y, s.cos, s.sin], i * 4));
      plan.shots.forEach((s, i) => { shots.set([s.x, s.y, s.size, s.picture], i * 4); shuts.set([s.turned ? 1 : 0, s.ev, 0, 0], i * 4); });
      return items.length;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: w, height: h } = host;
      load();
      const W = g.canvas.width, H = g.canvas.height, ratio = W / w;
      const neg = o.sheet === 'negative' ? 1 : 0;
      const hand = host.input.touches.length ? sim!.at(clock) : null;
      const taps = tapped(hand, t, clock);
      // Reading along, nothing is ever caught in motion: whoever stops sees a sharp page.
      const open = host.scrolled && !hand ? 0 : 1 / 96;
      const now = momentAt(t, clock, hand, taps, 0);
      const [a, b] = open ? [momentAt(t, clock, hand, taps, -open), momentAt(t, clock, hand, taps, open)] : [now, now];
      const lens = contactLens(now.pose, focal), flat = contactInvert(lens);

      const off: [number, number] = hand ? [hand.x, hand.y] : [0, 0];
      const loose = now.frame >= 0 && now.grow > 0;
      // Both ends of the exposure must know the same frame.
      const hold = (m: Moment): Moment => (m.frame === now.frame ? m : { ...now, pose: m.pose });
      const l0 = loose ? looseAt(hold(a), off[0], off[1]) : null, l1 = loose ? looseAt(hold(b), off[0], off[1]) : null, lm = loose ? looseAt(now, off[0], off[1]) : null;
      const paged = now.grow >= 0.9999 && a.grow >= 0.9999 && b.grow >= 0.9999 && !!now.page;
      const covered = now.grow >= 0.9999 && a.grow >= 0.9999 && b.grow >= 0.9999;

      /* How far does anything travel while the shutter is open? */
      const way = [a, b].map((m) => contactMul(flat, contactLens(m.pose, focal)));
      let run = 0;
      if (!covered) for (const x of [-w / 2, 0, w / 2]) for (const y of [-h / 2, 0, h / 2]) {
        const p = contactMove(way[0], x, y), q = contactMove(way[1], x, y);
        run = Math.max(run, Math.hypot(p[0] - q[0], p[1] - q[1]));
      }
      if (l0 && l1) for (let i = 0; i < 8; i += 2) run = Math.max(run, Math.hypot(l0.quad[i] - l1.quad[i], l0.quad[i + 1] - l1.quad[i + 1]));
      run *= ratio;
      const samples = run < 0.7 ? 1 : Math.round(clamp(run / (still ? 1.6 : 3.5) + 2, 3, still ? 40 : 6 + 8 * quality));

      /* The sheet, a little larger than the stage when it moves. */
      const margin = run > 0.7 ? Math.ceil(Math.max(W, H) * 0.08) : 0;
      const full = Math.ceil(Math.max(W, H) * 0.08);
      const [sw, sh] = [W + margin * 2, H + margin * 2];
      const view = [W / 2, H / 2, ratio, focal], inner = [sw / 2, sh / 2, ratio, focal];
      const red = linear(o.red);
      const waxed = (l: Line, place: ContactMat, u: number, v: number[], size: number[], tooth: number, width: number, seed: number, fat = 1, share = 1) => {
        if (u <= 0) return;
        wax.use({ place: contactGl(place), view: v, size, ink: [red[0], red[1], red[2], tooth], reach: [contactReach(l, u), width, seed, share], fat, noise });
        g.draw(l.mesh, gl.TRIANGLE_STRIP);
      };
      const drawn = at(s, 'pencil', t);
      const peel = at(s, 'peel', t);
      if (!covered) {
        g.resize(scene, W + full * 2, H + full * 2);
        rim.make(`${stamp} ${o.edge} ${Math.round(near * ratio)}`, (c) => contactEdge(c, Math.min(near * ratio * 1.05, 4090 / (CONTACT_CELLS[0] * CONTACT_STEP), 4090 / (CONTACT_CELLS[1] * CONTACT_RIM)), o.edge));
        heading.make(`${stamp} ${W}x${H}`, (c) => contactTitle(c, w, h, ratio, over, o.title, items, o.font));
        for (let i = 0; i < 30; i++) shuts[i * 4 + 2] = loose && i === now.frame ? 1 : 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
        gl.viewport(0, 0, sw, sh);
        g.blend('off');
        const slipAt = (p: number): [number, number, number] => [(p * w * 1.32) / over.scale, (-p * h * 0.1) / over.scale, -0.13 * p];
        const slip = slipAt(peel), fast = open ? Math.abs(at(s, 'peel', t + open) - at(s, 'peel', t - open)) * (slipAt(1)[0]) : 0;
        const clear = [over.x, over.y, (w / over.scale) * 0.54, fast * 0.5];
        sheet.use({
          lens: contactGl(lens), view: inner, strip: strips, shot: shots, shut: shuts, roll: { tex: roll, width: rollW, height: rollH }, edge: rim.tex, noise,
          plateSize: [rollW, CONTACT_CELLS[0], CONTACT_CELLS[1], CONTACT_RIM], mood: [neg, 0.022, 1, 1], lean: [now.pose.pan * 1.6 - now.pose.x * 0.0006, now.pose.tilt * 0.9, 1, 0],
          peel: [...slip, smooth(0, 0.07, peel)], clear,
        });
        g.draw();
        g.blend('over');
        const place = (i: number, on = 0): ContactMat => {
          const p = plan.strips[Math.floor(i / CONTACT_FRAMES)], [x, y] = contactOnSheet(p, (i % CONTACT_FRAMES) * CONTACT_STEP + 1, 5.5);
          let m: ContactMat = [p.cos, -p.sin, x, p.sin, p.cos, y, 0, 0, 1];
          if (on > 0) {
            const q = slipAt(on), [c, n] = [Math.cos(q[2]), Math.sin(q[2])];
            m = contactMul([c, -n, clear[0] + q[0] - c * clear[0] + n * clear[1], n, c, clear[1] + q[1] - n * clear[0] - c * clear[1], 0, 0, 1], m);
          }
          return contactMul(flat, m);
        };
        const size = [sw, sh], fat = clamp(4.6 / now.pose.scale, 1, 2);
        contactOut.forEach((i, n) => crosses[n % 3].forEach((l, k) => waxed(l, place(i), 1, inner, size, 0.09, 1.05, n * 0.37 + k * 0.2, fat)));
        // The marks lie on the clear film and leave with it, smeared as far as it moves.
        const parts = fast > 1 ? (still ? 20 : 8) : 1;
        for (let k = 0; k < parts; k++) {
          const on = parts > 1 ? at(s, 'peel', t + ((k + 0.5) / parts - 0.5) * 2 * open) : peel, share = parts > 1 ? 1.5 / parts : 1;
          items.forEach((_, n) => waxed(boxes[n % 3], place(contactKept[n], on), clamp(drawn - n * 2), inner, size, 0.09, 1.25, n * 0.41, fat, share));
          taps.forEach((q, n) => waxed(boxes[(n + 1) % 3], place(q.frame, on), clamp((clock - q.t - 0.02) / 0.34), inner, size, 0.09, 1.25, n * 0.73, fat, share));
        }
        const paint = rgba(neg ? '#0a0a0a' : '#f4f4f2');
        type.use({ place: contactGl(flat), view: inner, size, words: heading.tex, ink: paint.slice(0, 3), rect: [over.x - w / 2 / over.scale, over.y - h / 2 / over.scale, w / over.scale, h / over.scale] });
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        g.blend('off');
      }

      /* The exposure. */
      const k = paged ? pages.indexOf(now.page!) : -1;
      if (k >= 0) words.make(`${stamp} ${k} ${W}x${H}`, (c) => contactPage(w, h, items[k], contactKept[k] + 1, o.font, c, ratio));
      g.begin(null, null);
      const q = lm?.quad ?? [0, 0, 0, 0, 0, 0, 0, 0];
      const [x0, x1, y0, y1] = [Math.min(q[0], q[6]), Math.max(q[2], q[4]), Math.min(q[1], q[3]), Math.max(q[5], q[7])];
      const lift = now.grow;
      film.use({
        view, size: [W, H], scene, field: [1 / scene.width, 1 / scene.height, margin, margin], roll: { tex: roll, width: rollW, height: rollH }, noise, words: words.tex,
        way0: contactGl(way[0]), way1: contactGl(way[1]), into0: l0?.into ?? contactGl(contactIdentity), into1: l1?.into ?? contactGl(contactIdentity),
        pane0: l0?.pane ?? [0, 0, 1, 1], pane1: l1?.pane ?? [0, 0, 1, 1], side0: l0?.side ?? [1, 1, 1, 0], side1: l1?.side ?? [1, 1, 1, 0],
        loose: [lm?.layer ?? 0, lm ? Math.max(0, Math.log2(rollH / (lm.k * ratio)) - 0.25) : 0, lm ? 1 : 0, neg * (1 - smooth(0.15, 0.85, lift))],
        shade: [(neg ? 0.55 : 0.92) * smooth(0, 0.25, lift), 6 + lift * 0.3 * w, lift * w * 0.05, lift * w * 0.04],
        pit: [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2],
        page: [covered ? 1 : 0, samples, samples > 1 ? 1 : 0, 1], paper: rgba(neg ? '#f4f4f2' : '#0a0a0a').slice(0, 3), ink: rgba(neg ? '#0a0a0a' : '#f4f4f2').slice(0, 3),
      });
      g.draw();

      /* The number of the frame gets its ring, as far as the picture has made room. */
      if (k >= 0 && drawn > k * 2 + 1) {
        const p = pages[k], [rx, ry] = p.ring;
        gl.enable(gl.SCISSOR_TEST);
        const ex = Math.round((x0 + w / 2) * ratio), ey = Math.round((y1 + h / 2) * ratio);
        if (p.picture[0] > 0) gl.scissor(0, 0, Math.max(0, ex), H);
        else gl.scissor(0, 0, W, Math.max(0, H - ey));
        g.blend('over');
        waxed(rings[k], [1, 0, rx - w / 2, 0, 1, ry - h / 2, 0, 0, 1], clamp(drawn - k * 2 - 1), view, [W, H], 0.0085, Math.max(2.1, p.ring[3] * 0.13), 0.3);
        gl.disable(gl.SCISSOR_TEST);
        g.blend('off');
      }
    },
    dispose() {
      gl.deleteTexture(roll);
      gl.deleteTexture(raw);
      gl.deleteFramebuffer(dark);
      [rim, heading, words].forEach((x) => x.dispose());
      g.dispose();
    },
  };
}

export const contact = define({
  id: 'contact',
  params,
  score: (o) => contactScore(contactItems(o.items)),
  mount,
  media: mediaKit,
  scroll: scrollKit,
  pace: contactPace,
  poster: 1,
  ratio: 0.625,
  least: () => 1,
  interactive: 'press',
  settle: 3.6,
  say: (o) => [o.title.trim(), ...contactItems(o.items).filter((i) => i.name || i.text).map((i, n) => `${contactKept[n] + 1}. ${i.name}${i.text ? `\n${i.text}` : ''}`)].join('\n\n'),
});
