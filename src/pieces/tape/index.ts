import {
  GL, Sim, at, clamp, color, control, controlParams, define, flag, font, linear, num, quadVert, rgba, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Values,
} from '../../core';
import { TAPE_DT, TAPE_GAP, TAPE_NODES, tapeValue, tapeWorld, type TapeState } from './world';
import { TAPE_SLOTS, TapeFigures, TapeReading } from './print';
import { tapeBladeFrag, tapeBladeVert, tapeFrontFrag, tapeGroundFrag, tapeLipFrag, tapeLipVert, tapeShadeFrag, tapeWireFrag, tapeWireVert } from './shaders';
import { tapeCamera, tapeStage, type TapeStage } from './stage';
import { tapeScale, type TapeScale } from './scale';
import { tapeScore } from './score';

/**
 * Tape: a steel measuring tape that is a number field. The blade runs out of a black case, the wire over its mouth
 * says how far, the case says it in large figures. A hand, a key and the page all move the same blade: it has mass,
 * clicks from step to step, coasts, hits its ends, and rushes home when nobody holds it.
 *
 * scale.ts knows what the numbers mean, world.ts moves things, stage.ts sets them up for the film or for a page,
 * print.ts prints the figures, shaders.ts lights it.
 */
const tapeParams = {
  ...controlParams,
  value: num(21.2, '數值', { min: -100000, max: 100000, step: 0.1, hint: '會自動貼齊刻度' }),
  min: num(0, '最小值', { min: -100000, max: 100000, step: 1 }),
  max: num(90, '最大值', { min: -100000, max: 100000, step: 1 }),
  step: num(0.1, '一格多少', { min: 0.001, max: 1000, step: 0.001, hint: '拖曳、方向鍵都以一格為單位' }),
  major: num(10, '幾格標一個數字', { min: 2, max: 20, step: 1 }),
  unit: text('cm', '單位', { max: 8, hint: '印在外殼的數字後面，可留空' }),
  label: text('長度', '欄位名稱', { max: 40, hint: '給螢幕報讀，畫面上不出現' }),
  pitch: num(7, '刻度疏密', { min: 4, max: 14, step: 0.5, unit: 'px', hint: '放進頁面時一格的寬度，手指操作建議 6 以上；格數少時會自動放寬' }),
  glide: num(1, '滑行', { min: 0.3, max: 1.5, unit: '×', hint: '甩出去以後滑多久' }),
  lock: flag(true, '放手後鎖住', { hint: '關掉的話，一放手就捲回最小值' }),
  font: font('600 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#f4f4f2', '底色', { clear: true, hint: '設成透明時影子會留著' }),
  shell: color('#0a0a0a', '外殼顏色', { hint: '外殼上的數字自動用黑或白' }),
  blade: color('#f4f4f2', '尺面顏色', { hint: '刻度自動用黑或白' }),
  mark: color('#f0240a', '標記色', { hint: '基準線、整數刻度與鍵盤焦點' }),
};
type TapeOptions = Values<typeof tapeParams> & CommonOptions;

const TAPE_BLACK = '#0a0a0a', TAPE_WHITE = '#f4f4f2', TAPE_FIGURE = 0.37;
const tapeLight = (css: string) => { const [r, g, b] = linear(css); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const tapeOn = (css: string) => (tapeLight(css) > 0.22 ? TAPE_BLACK : TAPE_WHITE);

function tapeMount(host: Host<Values<typeof tapeParams>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const table = g.program(quadVert, tapeGroundFrag), front = g.program(quadVert, tapeFrontFrag);
  const dusk = g.program(quadVert, tapeShadeFrag), shade = g.target(8, 8, { float: true });
  const steel = g.program(tapeBladeVert, tapeBladeFrag), hook = g.program(tapeLipVert, tapeLipFrag), string = g.program(tapeWireVert, tapeWireFrag);
  const figures = new TapeFigures(g), reading = new TapeReading(g);
  const nodes = new Float32Array(TAPE_NODES * 4);
  const profile = g.texture({ data: nodes, width: TAPE_NODES, height: 1, channels: 4 });
  const quad = g.mesh({ corner: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]) } }, ['corner']);

  const COLS = 144, ROWS = 8, grid = new Float32Array((COLS + 1) * (ROWS + 1) * 2), index: number[] = [];
  for (let i = 0, k = 0; i <= COLS; i++) for (let j = 0; j <= ROWS; j++) {
    grid[k++] = i / COLS; grid[k++] = (j / ROWS) * 2 - 1;
    if (i < COLS && j < ROWS) { const a = i * (ROWS + 1) + j, b = a + ROWS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const strip: Mesh = g.mesh({ corner: { size: 2, data: grid } }, ['corner'], new Uint16Array(index));

  let scale!: TapeScale, stage!: TapeStage, sim!: Sim<TapeState>, texels = 100, dense = 1;

  const build = () => {
    const o = host.opts;
    scale = tapeScale(o);
    stage = tapeStage(host.width, host.height, host.live, o.pitch, host.live ? Math.max(1, Math.min(2, host.dpr)) : 1, scale.total);
    const span = stage.upright ? host.height : host.width, goal = scale.steps(o.value);
    sim = new Sim<TapeState>(tapeWorld({
      scale, pitch: stage.pitch, upright: stage.upright, mouth: stage.mouth, firm: host.live ? 520 : 0, glide: o.glide, locks: o.lock,
      reach: span / (stage.scale * stage.pitch), wire: stage.at[stage.upright ? 1 : 0],
      start: host.live ? goal : 0, home: 34, bounce: host.live ? 5.5 : 6.6, jolt: host.live ? 6 : 13, heave: host.live ? 0.075 : 0.03,
      cue: host.live ? null : (t) => {
        const s = host.score, far = clamp(goal * clamp(at(s, 'pull', t)) + at(s, 'creep', t) * Math.min(1, scale.total / 20), 0, scale.total);
        return { hand: far, holds: at(s, 'grip', t) > 0.5, home: at(s, 'let', t) > 0.5 };
      },
    }), host.input);
  };

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `0123456789−.${o.unit}`);
      if (['*', 'value', 'size', 'min', 'max', 'step', 'major', 'pitch', 'live', 'lock', 'glide', 'score', 'take'].some((k) => changed.has(k))) build();
      texels = stage.near * host.dpr;
      const stretch = scale.major * stage.pitch * texels, long = Math.max(16, Math.min(512, 2 ** Math.ceil(Math.log2(stretch))));
      dense = Math.min(stretch, long) / scale.major;
      figures.size(long, Math.ceil(texels * (stage.upright ? 0.66 : TAPE_FIGURE * 1.12)));
      reading.forget();
      return 1;
    },
    onInput: (t) => sim.forget(t),
    grab: () => true,
    value: (t) => tapeValue(sim.at(t), scale),
    running: (t) => { const s = sim.at(t); return s.mode !== 'step' || Math.abs(s.u - s.target) > 0.01; },
    draw({ t, clock, quality }) {
      const { opts: o, live, dpr, score } = host, W = g.canvas.width, H = g.canvas.height, st = stage;
      const s = sim.at(clock), dt = clock - Math.floor(clock / TAPE_DT + 1e-6) * TAPE_DT;
      const u = s.u + (s.mode === 'home' || s.mode === 'coast' ? s.v * dt : 0), length = Math.max(0, u) * st.pitch, open = live ? 1 / 110 : 0.5 / 24;
      // a hard blow goes through the table into the camera
      const late = clock - s.hit, blow = live ? 0 : clamp((s.force - 0.72) / 0.28) * Math.exp(-late / 0.06) * Math.sin(late * 115) * host.height * 0.012;
      const cam = tapeCamera(st, host.width, host.height, live ? 1 : at(score, 'close', t), live ? 0 : at(score, 'tilt', t), live ? 0 : at(score, 'yaw', t), blow, live);

      /* the short end that still sticks out after a blow rattles */
      const high = (i: number) => s.z[i] + s.w[i] * dt + s.r * i * TAPE_GAP * Math.exp(-i * TAPE_GAP);
      for (let i = 0; i < TAPE_NODES; i++) { nodes[i * 4] = high(i); nodes[i * 4 + 1] = s.w[i]; }
      gl.bindTexture(gl.TEXTURE_2D, profile.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TAPE_NODES, 1, gl.RGBA, gl.FLOAT, nodes);

      /* a point of the world in pixels, y up */
      const spot = (x: number, y: number, z: number): [number, number, number] => {
        const v = cam.view, w = v[3] * x + v[7] * y + v[11] * z + v[15];
        return [((v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5) * W, ((v[1] * x + v[5] * y + v[9] * z + v[13]) / w * 0.5 + 0.5) * H, w];
      };
      const off = o.disabled, bare = o.ground === 'transparent', shell = off ? '#8f908e' : o.shell, shift = s.c;
      const rush = s.v * open / 2, far = Math.min(length + Math.abs(rush) * st.pitch + 0.06, (TAPE_NODES - 1) * TAPE_GAP, st.roll[0] + st.roll[1] * 1.5708), near = Math.min(st.deep + 0.12, st.roll[2] + st.roll[3] * 1.5708);

      /* figures on the blade that can be seen */
      const first = Math.floor((u - scale.origin) / scale.red), base = scale.origin + first * scale.red, per = scale.red / scale.major;
      const from = Math.floor((u - (far + 0.2) / st.pitch - base) / scale.major) - 1, to = Math.ceil((u + (near + 0.1) / st.pitch - base) / scale.major) + 1;
      const room = scale.major * dense * 0.8;
      for (let c = Math.max(from, to - TAPE_SLOTS + 1); c <= to; c++) figures.print(c + first * per, scale, o.font, texels, dense / (st.pitch * texels), room / (dense / (st.pitch * texels)), st.upright ? 0.34 : TAPE_FIGURE, st.upright, scale.major * dense / 2);

      /* the number: all it was while the shutter was open */
      const many = Math.abs(rush) > 0.3 ? clamp(Math.round(Math.abs(rush) * 2) + 1, 2, 12) : 1, rests = s.mode === 'step' && Math.abs(u - s.target) < 1.5;
      const seen = Array.from({ length: many }, (_, i) => scale.read(many > 1 ? u + rush * (((i + 0.5) / many) * 2 - 1) : rests ? s.target : u));
      const across = st.upright, bx = across ? st.box[3] - st.box[2] : st.box[1] - st.box[0], by = across ? st.box[1] - st.box[0] : st.box[3] - st.box[2];
      reading.draw(Math.round(bx * texels), Math.round(by * texels), seen.every((w) => w === seen[0]) ? [seen[0]] : seen, [scale.read(0), scale.read(scale.total)], o.unit, o.font, st.stack);

      const lens = { eye: cam.eye, R: cam.R, U: cam.U, F: cam.R.map((_, i, r) => r[(i + 1) % 3] * cam.U[(i + 2) % 3] - r[(i + 2) % 3] * cam.U[(i + 1) % 3]), mid: [cam.mid[0] * dpr, cam.mid[1] * dpr], far: cam.far, scale: cam.scale * dpr, east: st.upright ? [0, 1] : [1, 0], north: st.upright ? [-1, 0] : [0, 1] };
      const mark = linear(off ? '#8f908e' : o.mark).slice(0, 3);
      const body = {
        body_: [-0.13, st.right, st.half, st.top], notch: [st.deep, st.slot, shift, live && host.focused && !off ? 1 : 0], box: st.box, number_: reading.tex!,
        shell: linear(shell).slice(0, 3), digits: linear(tapeOn(shell)).slice(0, 3), mark, upright: st.upright ? 1 : 0,
      };
      const less = clamp(Math.round(texels / 45), 1, 5);
      g.blend('off');
      g.resize(shade, Math.ceil(W / less), Math.ceil(H / less));
      g.begin(shade, null);
      dusk.use({ ...lens, ...body, profile, less: W / shade.width, blade: [st.mouth, Math.min(length, st.roll[0] + st.roll[1]), Math.abs(rush) * st.pitch * 2, TAPE_NODES * TAPE_GAP] });
      g.draw();
      g.begin(null, null);
      table.use({ ...lens, shade, ground: rgba(bare ? '#ffffff' : o.ground).slice(0, 3), bare: bare ? 1 : 0, soft: live ? 0 : 1 });
      g.draw();

      g.blend('over');
      /** The case, no more of the picture than it needs: out to x, as wide as ±y, from z up, and only what is higher than `above`. */
      const box = (x: number, y: number, z: number, above: number) => {
        let [x0, y0, x1, y1] = [W, H, 0, 0];
        for (let k = 0; k < 8; k++) {
          const p = spot((k & 1 ? x : -0.16) + shift, k & 2 ? y : -y, k & 4 ? st.top : z);
          x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
        }
        x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
        if (x1 <= x0 || y1 <= y0) return;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        front.use({ ...lens, ...body, above });
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      };
      box(st.right + 0.03, st.half + 0.03, 0, -1);
      const ink = tapeOn(o.blade);
      steel.use({
        ...lens, profile, view: cam.view, figures: figures.tex!, nodes: TAPE_NODES,
        roll: st.roll, span: [-near, far, st.mouth, TAPE_GAP], make: [0.12, s.lock, 0.05, 1 / st.pitch], out_: length, offset: u - base,
        sheet: [figures.long, figures.high, figures.high / texels, (st.upright ? -1 : 1) * -0.055], count: [scale.major, scale.red, -base, scale.total - base],
        lines: [st.line / st.pitch, st.line * 1.35 / st.pitch, (((first * per) % TAPE_SLOTS) + TAPE_SLOTS) % TAPE_SLOTS, st.upright ? -1 : 1], dense,
        enamel: linear(o.blade).slice(0, 3), ink: linear(ink).slice(0, 3), mark, rush: [rush, open], gloss: live ? 0.01 : 0.014, lock: s.lock, faded: off ? 1 : 0, wireAt: shift,
        shots: Math.abs(rush) * st.pitch * texels > 0.7 || Math.max(...s.w.map(Math.abs)) * open * texels > 1 ? (quality > 0.75 ? 9 : 6) : 1,
      });
      g.draw(strip);

      /* the hook's lip, when it is in the picture */
      if (length < (TAPE_NODES - 1) * TAPE_GAP) {
        const e = length / TAPE_GAP, i = Math.min(TAPE_NODES - 2, Math.floor(e)), slope = -(high(i + 1) - high(i)) / TAPE_GAP;
        /* round the edge the lip points outwards, then is gone behind it */
        const round = Math.max(0, (length - st.roll[0]) / st.roll[1]), past = Math.sin(Math.min(round, 1.5708)), over = Math.max(0, Math.cos(round));
        const inner = Math.min(length, st.roll[0]) + st.roll[1] * past, z = st.mouth + high(i) + (high(i + 1) - high(i)) * (e - i) - st.roll[1] * (1 - Math.cos(Math.min(round, 1.5708)));
        const outer = Math.min(length, st.roll[0]) + st.roll[1] * Math.sin(round) + (live ? 0.21 : 0.15) * over + 0.15 * Math.sin(round);
        const way = -s.v * open * st.pitch, thick = round > 3 ? 0 : outer - inner, size = [thick, 0.47, 0.15, 0.27];
        if (thick > 0.004) {
        let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
        for (let k = 0; k < 8; k++) {
          const p = spot(-inner + (k & 1 ? 0.06 + Math.abs(way) : -thick - 0.1 - Math.abs(way)), k & 2 ? 0.5 : -0.5, z + (k & 4 ? 0.2 : -0.37));
          x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
        }
        hook.use({ ...lens, rect: [x0 / W * 2 - 1, y0 / H * 2 - 1, x1 / W * 2 - 1, y1 / H * 2 - 1], lip: [-inner, z, round > 0 ? 0 : slope, way], size, shades: (off ? 0.8 : 1) * (1 - 0.6 * past), shots: Math.abs(way) * texels > 1 ? (quality > 0.75 ? 9 : 6) : 1 });
        g.draw(quad, gl.TRIANGLE_STRIP);
        }
      }

      /* what of it stands in front of the blade */
      box(st.deep + 0.35, 0.72, 0.2, st.mouth);

      /* the wire, from edge to edge; plucked by every click */
      const since = clock - s.hit, lift = st.top + 0.015, a = spot(shift, -st.half + 0.004, lift), b = spot(shift, st.half - 0.004, lift);
      const thick = Math.max(1.6 * dpr, 0.019 * cam.scale * dpr), swing = s.force * Math.exp(-since / 0.085) * (s.force > 0.9 ? 0.085 : 0.05) * cam.scale * dpr;
      string.use({ line: [a[0], a[1], b[0], b[1]], stage: [W, H], wide: thick / 2 + swing + 1.5, thick, swing: swing < 0.15 ? 0 : swing, round_: 0.5 - 0.56 / (2 * st.half), mark });
      g.draw(quad, gl.TRIANGLE_STRIP);
      g.blend('off');
    },
    dispose: () => g.dispose(),
  };
}

export const tape = define({
  id: 'tape',
  params: tapeParams,
  score: tapeScore,
  mount: tapeMount,
  control: control<TapeOptions>({
    kind: 'range',
    label: (o) => o.label,
    range: (o) => { const k = tapeScale(o); return { min: k.min, max: k.max, step: k.step }; },
    spoken: (v, o) => { const k = tapeScale(o); return `${k.read(k.steps(Number(v)))} ${o.unit}`.trim(); },
  }),
  poster: 0.8,
  ratio: 0.3,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => { const k = tapeScale(o); return `${o.label} ${k.read(k.steps(o.value))} ${o.unit}`.trim(); },
});
