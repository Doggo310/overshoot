import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, pick, quadVert, smooth, text,
  type Host, type Renderer, type Score, type Tex, type Touch, type Values,
} from '../../core';
import { MIRROR_EDGE, MIRROR_TOP, mirrorBlock, mirrorBreaks, mirrorLook, mirrorPlan, mirrorPlate, type MirrorPlan, type MirrorView } from './optics';
import { mirrorFieldFrag, mirrorFrag, mirrorToothFrag } from './shaders';

/**
 * Mirror: a cylindrical anamorphosis. The smear on the paper is the word, sent backwards through a steel cylinder from
 * one point in space. Only a camera at that point sees it straight; nothing is ever morphed, the camera just gets there.
 */
const params = {
  text: text('ONLY HERE', '文字', { max: 30, multiline: true, hint: '一到三個短詞最好，會自動分行；可自己換行' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  first: color('#f0240a', '第一色'),
  second: color('#0a0a0a', '第二色'),
  split: pick('last', '第二色印在', { last: '最後一行', first: '第一行', all: '整個詞', none: '不印' }),
  paper: color('#f4f4f2', '紙色'),
  angle: num(26, '閱讀俯角', { min: 22, max: 52, step: 1, unit: '°', hint: '字在這個高度才會正；越低，紙上拖得越長' }),
  spread: num(0.88, '繞柱寬度', { min: 0.5, max: 0.93, hint: '字佔柱面多寬；越寬，紙上的扇形張得越開' }),
  way: pick('right', '繞行方向', { right: '順時針', left: '逆時針' }),
  sway: num(2, '停留晃動', { min: 0, max: 4, step: 0.1, unit: '°', hint: '對準之後鏡頭左右飄多少，字會跟著彎' }),
  brush: num(0.12, '拉絲', { min: 0, max: 1, hint: '0 = 鏡面；越高，倒影越糊，直向的光帶越寬' }),
  lamp: num(-60, '主燈方位', { min: -180, max: 180, step: 5, unit: '°', hint: '0 = 鏡頭這邊，負值在左，±180 在柱子後面' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(): Score {
  const land = 0.86, almost = 2.86, push = 3.2, lock = 3.78, hold = 6.05;
  const lift = hold + 0.14, end = hold + 2;
  return {
    tracks: {
      drop: { label: '鋼柱高度', unit: 'R', count: 1, keys: [
        { t: 0, v: 30, e: curves.fall }, { t: land, v: 0, e: curves.toss }, { t: land + 0.07, v: 0.05, e: curves.fall }, { t: land + 0.14, v: 0, e: 'hold' },
        { t: hold, v: 0, e: curves.swing }, { t: lift, v: 0.05, e: [0.34, 0.03, 0.9, 0.5] }, { t: lift + 0.86, v: 24, e: 'linear' }, { t: lift + 0.94, v: 50 },
      ] },
      // Round the top quickly; then slower and slower while there is something to watch in the steel; a stop just short of it.
      orbit: { label: '繞行', unit: '°', count: 1, keys: [
        { t: 0, v: 188, e: 'linear' }, { t: 1.08, v: 180, e: [0.55, 0.04, 0.72, 0.74] }, { t: 1.86, v: 84, e: [0.28, 0.42, 0.42, 1] }, { t: almost, v: 27, e: 'linear' }, { t: push, v: 24.5, e: [0.68, 0, 0.22, 1] },
        { t: lock - 0.1, v: -1.6, e: curves.swing }, { t: lock + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.24, v: 0, e: [0.56, 0, 0.35, 1] }, { t: end, v: -172 },
      ] },
      fall: { label: '鏡頭下降', count: 1, keys: [
        { t: 1.02, v: 0, e: [0.5, 0, 0.6, 0.72] }, { t: 1.96, v: 0.6, e: [0.25, 0.5, 0.4, 1] }, { t: almost + 0.12, v: 0.935, e: 'linear' }, { t: push + 0.05, v: 0.945, e: [0.68, 0, 0.22, 1] }, { t: lock + 0.04, v: 1, e: 'hold' },
        { t: hold + 0.2, v: 1, e: [0.5, 0, 0.2, 1] }, { t: end - 0.3, v: 0 },
      ] },
      near: { label: '推近', count: 1, keys: [
        { t: 0, v: 0.04, e: 'linear' }, { t: 1.1, v: 0, e: [0.6, 0, 0.3, 1] }, { t: almost + 0.2, v: 0.9, e: 'linear' }, { t: push, v: 0.91, e: [0.7, 0, 0.2, 1] }, { t: lock, v: 1, e: 'linear' },
        { t: hold + 0.16, v: 1.05, e: [0.4, 0, 0.25, 1] }, { t: end - 0.2, v: 0.04 },
      ] },
      sway: { label: '晃動', count: 1, keys: [{ t: lock + 0.3, v: 0, e: curves.swing }, { t: lock + 1.1, v: 1, e: 'linear' }, { t: hold - 0.3, v: 1, e: curves.swing }, { t: hold + 0.5, v: 0 }] },
    },
    marks: [{ t: land, label: '落下' }, { t: lock, label: '對準' }, { t: lift, label: '抽走' }],
    hold,
    end,
  };
}

const MIRROR_DT = 1 / 240;
interface MirrorHand { live: boolean; /** 0 nobody, 1 the camera, 2 the cylinder. */ held: number; x: number; y: number; az: number; el: number; daz: number; del: number; cx: number; cy: number; vx: number; vy: number; ox: number; oy: number; /** Height at which the cylinder was taken. */ grip: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = g.program(quadVert, mirrorFrag);
  const cast = g.program(quadVert, mirrorFieldFrag);
  const field = g.target(384, 160, { float: true });
  gl.bindTexture(gl.TEXTURE_2D, field.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const tooth = g.target(512, 512);
  g.begin(tooth);
  g.program(quadVert, mirrorToothFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, tooth.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.REPEAT);
  const plate: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  const sheet = document.createElement('canvas');

  let plan: MirrorPlan = mirrorPlan(1.4, 1.6, 0.6, 0.84);
  let cut: string[] = [];
  let lit = '';                       // what the light on the paper was last worked out for

  /** The scripted camera, plus whatever a hand has added. Everything the pointer means depends on this and on time only. */
  const camera = (t: number, az = 0, el = 0): MirrorView => {
    const { score: s, opts: o } = host;
    const p = plan;
    const lock = s.marks?.[1]?.t ?? 0, q = t - lock - 0.3, sway = at(s, 'sway', t) * o.sway;
    const turn = ((o.way === 'left' ? -1 : 1) * at(s, 'orbit', t) + sway * Math.sin(q * 2.1)) * (Math.PI / 180) + p.lie * (1 - smooth(0, 1, at(s, 'fall', t)));
    const low = at(s, 'fall', t), near = at(s, 'near', t);
    const rise = clamp(MIRROR_TOP + (p.angle - MIRROR_TOP) * low + sway * 0.35 * Math.sin(q * 1.3 + 0.4) * (Math.PI / 180) + el, 0.3, 1.5);
    const far = p.far * Math.exp(Math.log(p.away / p.far) * near);
    const lens = [0, 1].map((k) => p.farLens[k] + (p.nearLens[k] - p.farLens[k]) * near);
    // On the way down the frame follows the middle of the print, which turns with the camera.
    return mirrorLook(turn + az, rise, far, p.turn, [...lens, p.tan[0], p.tan[1]]);
  };
  const lifted = (t: number) => Math.max(0, at(host.score, 'drop', t));
  const clip = (t: number) => Math.min(t, host.score.hold);
  /** Where the pointer touches a level plane. */
  const touch = (v: MirrorView, x: number, y: number, z: number): [number, number] => {
    const a = (x * 2 - 1) * v.lens[2] + v.lens[0], b = (1 - y * 2) * v.lens[3] + v.lens[1];
    const d = [0, 1, 2].map((i) => v.front[i] + v.right[i] * a + v.up[i] * b);
    const k = (z - v.eye[2]) / Math.min(d[2], -0.05);
    return [v.eye[0] + d[0] * k, v.eye[1] + d[1] * k];
  };
  /** Does the pointer lie on the cylinder? Then it comes back with the height at which it was taken. */
  const caught = (v: MirrorView, x: number, y: number, cx: number, cy: number): number => {
    for (let i = 0; i <= 12; i++) {
      const z = (plan.tall * (12 - i)) / 12, [px, py] = touch(v, x, y, z);
      if (Math.hypot(px - cx, py - cy) < 1.04) return z;
    }
    return -1;
  };

  const hands = new Sim<MirrorHand>({
    dt: MIRROR_DT,
    every: 60,
    init: () => ({ live: false, held: 0, x: 0, y: 0, az: 0, el: 0, daz: 0, del: 0, cx: 0, cy: 0, vx: 0, vy: 0, ox: 0, oy: 0, grip: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const finger: Touch = input.at(t);
      if (!s.live && !finger.down) return;
      s.live = true;
      const now = clip(t);
      if (finger.down && !s.held) {
        const v = camera(now, s.az, s.el), z = lifted(now) < 0.2 ? caught(v, finger.x, finger.y, s.cx, s.cy) : -1;
        s.held = z >= 0 ? 2 : 1;
        s.x = finger.x;
        s.y = finger.y;
        if (s.held === 2) { s.grip = z; const p = touch(v, finger.x, finger.y, z); s.ox = s.cx - p[0]; s.oy = s.cy - p[1]; }
        else { s.ox = s.az; s.oy = s.el; }
      } else if (!finger.down) s.held = 0;

      if (s.held === 1) {
        const k = 26;
        const az = s.ox - (finger.x - s.x) * 2.6, el = clamp(s.oy + (finger.y - s.y) * 1.3, -0.3, 0.8);
        s.daz += (k * k * (az - s.az) - 2 * k * s.daz) * MIRROR_DT;
        s.del += (k * k * (el - s.el) - 2 * k * s.del) * MIRROR_DT;
      } else {
        // Let go, the camera swings on and is drawn back to the one place that reads.
        const k = 4.6, d = 0.62;
        s.daz += (-k * k * s.az - 2 * d * k * s.daz) * MIRROR_DT;
        s.del += (-k * k * s.el - 2 * 0.8 * k * s.del) * MIRROR_DT;
      }
      s.az += s.daz * MIRROR_DT;
      s.el += s.del * MIRROR_DT;

      if (s.held === 2) {
        const p = touch(camera(now, s.az, s.el), finger.x, finger.y, s.grip);
        let x = p[0] + s.ox, y = p[1] + s.oy;
        const far = Math.hypot(x, y), most = 1.9;
        if (far > 0.001) { const k = (most * Math.tanh(far / most)) / far; x *= k; y *= k; }
        const k = 34;                                  // steel on paper: it follows, a little late
        s.vx += (k * k * (x - s.cx) - 2 * k * s.vx) * MIRROR_DT;
        s.vy += (k * k * (y - s.cy) - 2 * k * s.vy) * MIRROR_DT;
      } else {
        const k = 5.6, d = 0.7;
        s.vx += (-k * k * s.cx - 2 * d * k * s.vx) * MIRROR_DT;
        s.vy += (-k * k * s.cy - 2 * d * k * s.vy) * MIRROR_DT;
      }
      s.cx += s.vx * MIRROR_DT;
      s.cy += s.vy * MIRROR_DT;
      if (!s.held && Math.abs(s.az) + Math.abs(s.el) + Math.hypot(s.cx, s.cy) < 1e-5 && Math.abs(s.daz) + Math.hypot(s.vx, s.vy) < 1e-4) s.az = s.el = s.cx = s.cy = s.daz = s.del = s.vx = s.vy = 0;
    },
  }, host.input);

  function set() {
    const o = host.opts;
    const stage = clamp(host.width / Math.max(1, host.height), 0.3, 3.4), angle = (o.angle * Math.PI) / 180;
    let best = 0;
    let made = mirrorBlock([], o.font);
    for (const lines of mirrorBreaks(o.text)) {
      const block = mirrorBlock(lines, o.font);
      const p = mirrorPlan(block.aspect, stage, angle, o.spread, o.way === 'left' ? -1 : 1);
      // Prefer the setting whose smallest line ends up largest on screen.
      const wide = Math.max(1, ...block.lines.map((l) => l.width * l.size));
      const size = ((p.word[2] / wide) * Math.min(...block.lines.map((l) => l.size), 9)) / Math.max(p.tan[0], p.tan[1]);
      if (size > best * 1.05) { best = size; made = block; cut = lines; }
    }
    plan = mirrorPlan(made.aspect, stage, angle, o.spread, o.way === 'left' ? -1 : 1);
    mirrorPlate(made, o.font, (i, n) => o.split === 'all' || (o.split === 'last' && i === n - 1) || (o.split === 'first' && i === 0), sheet);
    gl.bindTexture(gl.TEXTURE_2D, plate.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    plate.width = sheet.width;
    plate.height = sheet.height;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'split', 'angle', 'spread', 'way'].some((k) => changed.has(k))) set();
      hands.forget(0);
      return Math.max(1, cut.length);
    },
    onInput: (t) => hands.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const p = plan;
      const half = o.shutter / 360 / 24 / 2;
      const h = host.input.touches.length ? hands.at(clock) : null;
      const lead = h ? clock - Math.floor(clock / MIRROR_DT + 1e-6) * MIRROR_DT : 0;
      const moment = (d: number) => {
        const q = h ? clip(t + d) : t + d, k = lead + d;
        return { v: camera(q, h ? h.az + h.daz * k : 0, h ? h.el + h.del * k : 0), z: lifted(q), x: h ? h.cx + h.vx * k : 0, y: h ? h.cy + h.vy * k : 0 };
      };
      const a = moment(0), b = moment(half);

      /* The lamp: a large pane, some way off, tipped towards the table. */
      const turn = (o.lamp * Math.PI) / 180, dir = [Math.sin(turn), -Math.cos(turn)];
      const key = [dir[0] * 12.5, dir[1] * 12.5, 14], long = Math.hypot(...key), pane = [4.2, 3.4];
      const right = [-dir[1], dir[0], 0], up = [(-dir[0] * key[2]) / long, (-dir[1] * key[2]) / long, 12.5 / long];
      const steel = 0.62;
      const need = `${o.lamp},${p.tall},${a.z}`;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (need !== lit) {
        lit = need;
        g.begin(field);
        cast.use({ key, pane, body: [a.z, a.z + p.tall], steel });
        g.draw();
      }
      g.begin(null);
      film.use({
        word: plate, tooth, field,
        eye0: a.v.eye, right0: a.v.right, up0: a.v.up, front0: a.v.front, lens0: a.v.lens,
        eye1: b.v.eye, right1: b.v.right, up1: b.v.up, front1: b.v.front, lens1: b.v.lens,
        body0: [a.x, a.y, a.z, a.z + p.tall], body1: [b.x, b.y, b.z, b.z + p.tall],
        px: [1 / g.canvas.width, 1 / g.canvas.height],
        stand: [-p.eye[1], p.eye[2], Math.cos(p.angle), Math.sin(p.angle)],
        plate: [p.word[0], p.word[1], 1 / p.word[2], 1 / p.word[3]],
        look: [MIRROR_EDGE, Math.max(plate.width, plate.height) * (1 - 2 * MIRROR_EDGE), 0.0006 + o.brush * o.brush * 0.05, p.reach + 0.05],
        paper: linear(o.paper).slice(0, 3), first: linear(o.first).slice(0, 3), second: linear(o.second).slice(0, 3), steel: [steel, steel * 1.005, steel * 1.01],
        key, keyRight: right, keyUp: up, pane: [pane[0], pane[1], 5, 0.95], room: [0.29, 0.55], rim: [0.01, p.edge],
        loose: 0.06 + 2.5 * Math.hypot(b.v.eye[0] - a.v.eye[0], b.v.eye[1] - a.v.eye[1], b.v.eye[2] - a.v.eye[2], b.x - a.x, b.y - a.y) + 2 * Math.abs(b.z - a.z),
        mirrored: o.way === 'left' ? -1 : 1,
        taps: still ? 14 : Math.round(5 + 5 * quality),
      });
      g.draw();
    },
    dispose() {
      gl.deleteTexture(plate.tex);
      g.dispose();
    },
  };
}

export const mirror = define({
  id: 'mirror',
  params,
  score,
  mount,
  poster: 0.66,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.8,
  say: (o) => o.text,
});
