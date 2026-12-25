import {
  GL, Shutter, Sim, at, clamp, color, define, font, linear, num, pick, quadVert, sampleKeys, scrollKit, scrollParams, stream, text,
  type CommonOptions, type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { ROLL_RATE, ROLL_STRIPES, RollInk, rollHand, type RollHand } from './ink';
import { rollEdges, rollForm, rollPlan, type RollPage } from './page';
import { rollFrag } from './shaders';

/**
 * Roll: a steel cylinder with the whole page on it in relief, mirrored, rolls over a blank sheet and prints it. Its
 * circumference is the length of the page, so type and print meet letter by letter where they touch. The ink is red
 * while it is wet. At the end the sheet moves on by one page, with the roller standing on it: that is the first frame.
 */
const params = {
  ...scrollParams,
  text: text('One turn,\none page.', '大字', { max: 60, multiline: true, hint: '一到三行最有份量；換行照你打的，放不下才自動折' }),
  items: text(
    'Cylinder | Black steel, type cut in relief\nInk | Red while wet, black when dry\nPaper | White, uncoated\nPass | One revolution, no slip',
    '小字', { max: 900, multiline: true, hint: '一行一項，用 | 分開項目和內容' },
  ),
  wet: text('', '未乾的字', { max: 40, hint: '哪個詞停在紅色；留空是最後一個詞，打不存在的字就全部乾透' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '大字字體'),
  small: font('500 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '小字字體'),
  way: pick('auto', '滾動方向', { auto: '依畫面', right: '往右', down: '往下' }, { hint: '依畫面：橫幅往右，直幅往下' }),
  dry: num(0.9, '乾燥時間', { min: 0.1, max: 3, step: 0.05, unit: '秒', hint: '紅色多久變黑；越久，滾筒後面的紅越長' }),
  fat: num(0.55, '墨量', { min: 0, max: 1, hint: '少：露出紙的紋理；多：滿版厚實' }),
  relief: num(0.5, '字的高度', { min: 0.1, max: 1, hint: '字從滾筒上凸出多少' }),
  paper: color('#f4f4f2', '紙色', { clear: true }),
  hot: color('#f0240a', '濕墨'),
  dark: color('#0a0a0a', '乾墨'),
};
type Options = Values<typeof params> & CommonOptions;

function score(): Score {
  return {
    tracks: {
      // Two shoves: it starts late, nearly stops halfway, stands on the last letter and rocks back.
      roll: { label: '滾印', count: 1, unit: '頁', keys: [
        { t: 0.2, v: 0, e: [0.45, 0, 0.5, 1] }, { t: 0.5, v: -0.014, e: [0.52, 0, 0.44, 0.9] }, { t: 1.62, v: 0.45, e: [0.35, 0.35, 0.6, 0.55] },
        { t: 1.94, v: 0.488, e: [0.5, 0.14, 0.32, 1] }, { t: 3.02, v: 1.02, e: [0.42, 0, 0.5, 1] }, { t: 3.36, v: 0.935, e: [0.42, 0, 0.5, 1] }, { t: 3.7, v: 1 },
      ] },
      leave: { label: '推開', count: 1, keys: [
        { t: 3.46, v: 0, e: [0.5, 0, 0.32, 1] }, { t: 4.26, v: 1.05, e: [0.42, 0, 0.5, 1] }, { t: 4.62, v: 0.985, e: [0.4, 0, 0.5, 1] }, { t: 4.94, v: 1 },
      ] },
      press: { label: '壓力', count: 1, unit: '×', keys: [
        { t: 2.6, v: 1, e: [0.4, 0, 0.6, 1] }, { t: 3.02, v: 1.6, e: 'linear' }, { t: 3.42, v: 1.6, e: [0.4, 0, 0.6, 1] }, { t: 3.7, v: 1 },
      ] },
      lens: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: [0.45, 0, 0.4, 1] }, { t: 3.5, v: 1, e: [0.4, 0, 0.6, 1] }, { t: 6.7, v: 1.25, e: [0.5, 0, 0.4, 1] }, { t: 8.3, v: 0 },
      ] },
      lamp: { label: '燈', count: 1, keys: [
        { t: 0, v: 0, e: [0.4, 0, 0.6, 1] }, { t: 4.1, v: 0.12, e: [0.4, 0, 0.6, 1] }, { t: 6.7, v: 0.3, e: [0.5, 0, 0.4, 1] }, { t: 8.3, v: 0 },
      ] },
      // The strip of paper is pulled on by one page. The roller stands on it and comes along.
      web: { label: '走紙', count: 1, unit: '頁', keys: [
        { t: 6.72, v: 0, e: [0.5, 0, 0.5, 1] }, { t: 6.98, v: -0.014, e: [0.5, 0.02, 0.36, 1] }, { t: 8.12, v: 1.012, e: [0.4, 0, 0.5, 1] }, { t: 8.42, v: 1 },
      ] },
    },
    marks: [{ t: 0.5, label: '起步' }, { t: 1.94, label: '再推一次' }, { t: 3.02, label: '最後一字' }, { t: 4.26, label: '停下' }, { t: 6.98, label: '換下一張' }],
    hold: 6.7,
    end: 8.6,
  };
}

/** Where the roller touches the sheet. */
const rollNip = (s: Score, page: RollPage, t: number) =>
  page.from + (page.last - page.from) * at(s, 'roll', t) + (page.park - page.last) * at(s, 'leave', t);

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const g = new GL(canvas), { gl } = g;
  const shutter = new Shutter(g);
  const program = g.program(quadVert, rollFrag);
  const form = document.createElement('canvas');
  const ink = new RollInk();
  const inkTex = g.texture({ data: ink.data, width: ROLL_STRIPES, height: 1, channels: 4 });
  const draws = stream(7), noise = g.texture({ data: Uint8Array.from({ length: 65536 }, () => draws() * 256), width: 256, height: 256, channels: 1 }, { repeat: true });
  let formTex: Tex | null = null, rimTex: Tex | null = null;
  let page!: RollPage;
  let scale = 0;
  let path = new Float32Array(0), force = new Float32Array(0), pathOf: Score | null = null;
  let sim: Sim<RollHand> | null = null;
  let way: number[] = [0];
  let lastNip = 0; // where the roller was drawn, for the hand

  const drop = (t: Tex | null) => { if (t) gl.deleteTexture(t.tex); };
  const cut = () => {
    rollForm(page, form, host.width, host.height, scale);
    drop(formTex);
    formTex = g.texture(form, { mipmap: true });
  };
  /** The way of the roller through the score, kept so that every frame can walk it again. */
  const trace = () => {
    const s = host.score, n = Math.ceil(s.hold * ROLL_RATE) + 2;
    path = new Float32Array(n);
    force = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      path[i] = rollNip(s, page, i / ROLL_RATE);
      force[i] = at(s, 'press', i / ROLL_RATE);
    }
    pathOf = s;
  };
  const nipAt = (t: number) => {
    const u = clamp(t * ROLL_RATE, 0, path.length - 1), i = Math.min(path.length - 2, Math.floor(u));
    return path[i] + (path[i + 1] - path[i]) * (u - i);
  };

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.text}國Ågj`);
      host.needFont(o.small, `${o.items}國Ågj`);
      if (['*', 'size', 'text', 'items', 'wet', 'font', 'small', 'way'].some((k) => changed.has(k))) {
        page = rollPlan(o, host.width, host.height);
        scale = 0;
      }
      pathOf = null;
      sim = null;
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!page) return false;
      const a = (page.down ? y : x) * page.long;
      return a > lastNip - page.radius * 1.1 && a < lastNip + page.radius * 1.7;
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (pathOf !== s) { trace(); sim = null; }
      const real = canvas.width / W;
      const want = Math.min(Math.ceil(real * 4) / 4, 4096 / Math.max(W, H));
      if (want !== scale) {
        const first = !scale;
        scale = want;
        cut();
        if (first) {
          drop(rimTex);
          rimTex = g.texture(rollEdges(form, W, H));
        }
      }

      /* ---- where the roller has been ---- */
      const byHand = host.input.touches.length > 0;
      if (byHand && !sim) sim = new Sim(rollHand(page, host.scrolled ? () => 0 : (c) => nipAt(Math.min(c, s.hold)), (way = [0])), host.input);
      const off = byHand ? sim!.at(clock).off : 0;
      const pose = (q: number) => nipAt(Math.min(q, s.hold)) + off;
      ink.begin(page, path[0]);
      if (host.scrolled) {
        let far = 0;
        const n = Math.min(path.length - 1, Math.floor(t * ROLL_RATE));
        for (let i = 0; i <= n; i++) { ink.to(path[i], i / ROLL_RATE - t, force[i]); far = Math.max(far, path[i]); }
        const base = nipAt(t);
        ink.to(base, 0, 1);
        if (byHand) {
          const m = Math.min(way.length - 1, Math.floor(clock * ROLL_RATE));
          for (let i = 0; i <= m; i++) ink.to(base + way[i], i / ROLL_RATE - clock, 0.7);
        }
        ink.finish(0, Math.max(far, base + off));
      } else {
        const end = Math.max(t, byHand ? clock : t), n = Math.floor(end * ROLL_RATE);
        for (let i = 0; i <= n; i++) ink.to(path[Math.min(i, path.length - 1)] + (byHand ? way[Math.min(i, way.length - 1)] : 0), i / ROLL_RATE, force[Math.min(i, path.length - 1)]);
        ink.to(pose(t), end, 1);
        ink.finish(end);
      }
      gl.bindTexture(gl.TEXTURE_2D, inkTex.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROLL_STRIPES, 1, gl.RGBA, gl.FLOAT, ink.data);

      /* ---- one moment of the shutter ---- */
      const paper = linear(o.paper === 'transparent' ? '#f4f4f2' : o.paper).slice(0, 3), hot = linear(o.hot).slice(0, 3), dark = linear(o.dark).slice(0, 3);
      const high = Math.min(page.radius * (0.012 + 0.05 * o.relief), page.wide * 0.05);
      const exposed = (n: number) => {
        let k = 0;
        return (q: number) => {
          const web = at(s, 'web', q) * page.pitch, lens = at(s, 'lens', q);
          const i = k++;
          // Spread over the pixel, so edges of the cylinder come out smooth; the sheet itself stays on the grid.
          const jitter = n > 1 ? [(((i * 0.754877 + 0.5) % 1) - 0.5) / real, (((i * 0.56984 + 0.5) % 1) - 0.5) / real] : [0, 0];
          program.use({
            form: formTex!, rim: rimTex!, ink: inkTex, noise, finish: n > 1 ? 0 : 1,
            stage: [W, H], down: page.down ? 1 : 0, web, texel: scale,
            eye: [page.long * (0.10 + 0.1 * lens) + web, page.wide * (page.down ? 0.5 : 0.56), page.long * 1.15],
            roller: [pose(q), page.radius, high],
            turn: [page.from, page.pitch], jitter,
            dry: o.dry, fat: o.fat, fresh: at(s, 'web', q), lamp: at(s, 'lamp', q), clear: o.paper === 'transparent' ? 1 : 0,
            paper, hot, dark,
          });
          g.draw();
        };
      };
      /* As many exposures as the fastest thing is wide in this frame. */
      const step = 1 / 96;
      const speed = (Math.abs(nipAt(Math.min(t, s.hold) + step) - nipAt(Math.min(t, s.hold) - step)) * 2 + Math.abs(at(s, 'web', t + step) - at(s, 'web', t - step)) * page.pitch) * real;
      const sharp = host.scrolled && still;
      const moving = !sharp && speed > 0.6;
      const n = still ? (moving ? clamp(Math.round(speed / 2.2), 6, 24) : 6) : moving ? clamp(Math.round((speed / 7) * quality), 1, 4) : 1;
      if (n > 1) shutter.expose(t, moving ? 180 : 1e-4, n, exposed(n));
      else {
        g.blend('off');
        g.begin(null);
        exposed(1)(t);
      }
      lastNip = pose(t) - at(s, 'web', t) * page.pitch;
    },
    dispose: () => g.dispose(),
  };
}

/** Share of the scroll to share of the score: the roller moves with the reader, and the page stays long enough to read. */
const rollPace = (share: number, s: Score) => {
  const k = s.tracks.roll.keys, half = k[Math.min(3, k.length - 1)].t, stop = s.tracks.leave.keys.slice(-1)[0]?.t ?? s.hold;
  return sampleKeys([
    { t: 0, v: 0 }, { t: 0.05, v: 0.4 }, { t: 0.27, v: half - 0.3, e: [0.3, 0.4, 0.6, 0.9] }, { t: 0.42, v: half + 0.08 }, { t: 0.6, v: Math.min(stop, half + 1.5) }, { t: 0.72, v: stop }, { t: 1, v: s.hold },
  ], share) / s.hold;
};

export const roll = define({
  id: 'roll',
  params,
  score,
  mount,
  scroll: scrollKit,
  pace: rollPace,
  poster: 1,
  ratio: 0.44,
  least: () => 1,
  interactive: 'press',
  settle: 3.4,
  say: (o: Options) => [o.text.replace(/\s*\n\s*/g, ' ').trim(), ...o.items.split('\n').map((l) => l.split('|').map((p) => p.trim()).filter(Boolean).join(': ')).filter(Boolean)].filter(Boolean).join('\n'),
});
