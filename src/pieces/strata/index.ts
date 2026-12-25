import {
  GL, Sim, at, clamp, color, define, font, linear, num, quadVert, smooth, stream, text,
  type CommonOptions, type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { strataWord, type StrataWord } from './field';
import { strataHand, type StrataHand } from './hand';
import { strataFrag } from './paint';
import { STRATA_MAX, strataFalls, strataGive, strataScore } from './plan';

/**
 * Strata: a stack of heavy paper seen from straight above. The word is cut through all of it, in every sheet a little
 * wider than in the one below, so that the cuts are contour lines and the word is the floor of a pit. It opens sheet
 * by sheet, downwards, and at the very bottom it is red.
 */
const params = {
  text: text('DIG', '文字', { max: 30, multiline: true, hint: '一到四個粗體字最深；換行會疊成幾排' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paper: color('#f4f4f2', '紙的顏色'),
  ground: color('#f0240a', '底色', { hint: '只在最深處看得到' }),
  core: color('#ffffff', '切口顏色', { hint: '紙芯；和紙不同色時，等高線會變成線稿' }),
  size: num(1, '字的大小', { min: 0.5, max: 1.4, step: 0.01, unit: '×' }),
  sheets: num(14, '張數', { min: 6, max: STRATA_MAX, step: 1, unit: '張' }),
  reach: num(0.36, '坑口寬度', { min: 0.12, max: 0.8, step: 0.01, hint: '最上面那張比字寬出多少' }),
  bowl: num(1.15, '坑壁弧度', { min: 0.6, max: 2, step: 0.05, hint: '1 = 等寬；大：底下陡、上面緩' }),
  drop: num(0.9, '每張落差', { min: 0.1, max: 1.4, step: 0.05, unit: '× 階寬', hint: '紙和紙之間的高度，影子和視差都跟著變' }),
  sun: num(36, '光的高度', { min: 18, max: 75, step: 1, unit: '°', hint: '低：影子長，坑看起來更深' }),
  soft: num(0.35, '影子柔度', { min: 0, max: 1, hint: '燈的大小；落得越深，影子邊緣越散' }),
  stiff: num(0.6, '紙的硬度', { min: 0, max: 1, hint: '軟：慢慢讓開；硬：一下彈開還會抖' }),
};
type Options = Values<typeof params> & CommonOptions;

const sheetsOf = (o: Options) => clamp(Math.round(o.sheets), 6, STRATA_MAX);
const score = (o: Options): Score => strataScore({ sheets: sheetsOf(o), stiff: o.stiff });

const STRATA_LENS = 0.36; // one over the height of the eye

/** Slopes of a sheet of cotton paper: short bent fibres, one over the other. Tiles. */
function strataFibre(seed: number): { data: Uint8Array; size: number } {
  const N = 512, next = stream(seed + 11);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) {
    const x = next() * N, y = next() * N, a = next() * Math.PI * 2, l = 5 + next() * 20, bend = (next() - 0.5) * 1.6;
    ctx.strokeStyle = next() > 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.13)';
    ctx.lineWidth = 0.8 + next() * 1.6;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const u = x + ox, v = y + oy;
      if (u < -30 || v < -30 || u > N + 30 || v > N + 30) continue;
      ctx.beginPath();
      ctx.moveTo(u, v);
      ctx.quadraticCurveTo(u + Math.cos(a) * l * 0.5, v + Math.sin(a) * l * 0.5, u + Math.cos(a + bend) * l, v + Math.sin(a + bend) * l);
      ctx.stroke();
    }
  }
  const px = ctx.getImageData(0, 0, N, N).data, data = new Uint8Array(N * N * 2);
  const h = (x: number, y: number) => px[(((y + N) % N) * N + ((x + N) % N)) * 4];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    data[(y * N + x) * 2] = clamp(128 + (h(x + 1, y) - h(x - 1, y)) * 1.4, 0, 255);
    data[(y * N + x) * 2 + 1] = clamp(128 - (h(x, y + 1) - h(x, y - 1)) * 1.4, 0, 255);
  }
  return { data, size: N };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lying = g.program(quadVert, strataFrag(false)), pulled = g.program(quadVert, strataFrag(true));
  const blank = g.texture({ data: new Float32Array([1]), width: 1, height: 1, channels: 1 });
  const f = strataFibre(3);
  const fibre = g.texture({ data: f.data, width: f.size, height: f.size, channels: 2 }, { repeat: true, mipmap: true });
  gl.bindTexture(gl.TEXTURE_2D, fibre.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
  const STAIR = 1024;
  const list = new Float32Array(STAIR);
  const stair = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, stair);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, STAIR, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  let word: StrataWord | null = null;
  let field: Tex | null = null;
  let half: [number, number] = [1.6, 1];
  let home: [number, number] = [0, 0]; // the middle of the word
  let reach = 0.36;
  let falls: number[] = [];
  let fallKey = '';

  const slope = () => 1 / Math.tan((host.opts.sun * Math.PI) / 180);
  /** The way to the lamp, sideways, for every unit of height. */
  const lamp = (t: number): [number, number] => {
    const a = (at(host.score, 'light', t) * Math.PI) / 180, l = slope() * at(host.score, 'low', t);
    return [Math.cos(a) * l, Math.sin(a) * l];
  };
  const sim = new Sim<StrataHand>(strataHand({ half: () => half, lamp: (t) => lamp(Math.min(t, host.score.hold)), slope, stiff: () => host.opts.stiff }), host.input);
  let simKey = '', cold = true;

  const sheets = new Float32Array((STRATA_MAX + 1) * 4);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'reach'].some((k) => changed.has(k))) {
        const { width: W, height: H } = host, short = Math.min(W, H) / 2;
        half = [W / 2 / short, H / 2 / short];
        // Letters as large as the page: the rim of the pit stays on it above and to the right, and runs off it elsewhere.
        const tall = smooth(1.15, 1.7, half[1]); // a tall page has room for a wider pit
        reach = o.reach * (1 + 0.7 * tall);
        const edge = 0.17, spare = edge + reach * 0.62;
        const fit = [half[0] - (edge + (half[0] > 1.25 ? spare : edge)) / 2, half[1] - (edge + spare) / 2];
        const room = fit.map((v, i) => clamp(v * o.size, 0.25, half[i] * 0.96)) as [number, number];
        if (field) gl.deleteTexture(field.tex);
        field = null;
        word = strataWord(o.text, o.font, room, reach * 1.25 + 0.05, short * 2);
        const rest = word ? half.map((v, i) => Math.max(0, v - word!.ink[i] - edge * Math.min(1, o.size ** -2))) : [0, 0];
        home = [-rest[0] * (1 - 0.45 * smooth(0.5, 1.2, rest[0])), -rest[1]]; // a narrow word comes in from the edge
        if (word) field = g.texture({ data: word.field, width: word.width, height: word.height, channels: 1 });
      }
      return sheetsOf(o);
    },
    onInput: (t) => sim.forget(t),
    draw({ t: told, clock, still: calm }) {
      const { opts: o, score: s } = host;
      const n = sheetsOf(o), step = reach / n, gap = step * o.drop;
      const key = JSON.stringify([s.tracks, n, half, o.sun, o.stiff]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const hand = host.input.touches.length ? sim.at(clock) : null;
      // A pointer that only lies there is recorded too, but it does not keep the sheets from being pulled.
      const t = hand && !hand.owned && o.exit ? Math.min(clock, s.end) : told;
      const dig = JSON.stringify([s.tracks.dig, n]);
      if (dig !== fallKey) { fallKey = dig; falls = strataFalls(s, n); }

      const rim = (k: number) => (k <= 0 ? 0 : reach * (k / n) ** o.bowl);
      const redAt = s.tracks.red.keys[0]?.t ?? 1e9;
      const open = 1 / 48;
      const turned = at(s, 'fan', t, n - 1) >= 1; // the last sheet lies: this is the first page again
      const T = turned ? 0 : t;
      const lag = 0.016 + 0.02 * (1 - o.stiff);
      /** Half width of hole j: one ring wider for every sheet that has given way below it, the news travelling upwards. */
      const wide = (j: number, time: number) => {
        let r = 0;
        for (let k = j + 2; k <= n; k++) r += (rim(k - 1 - j) - rim(k - 2 - j)) * strataGive(time - falls[k - 1] - lag * (k - 2 - j), o.stiff);
        const q = time - redAt - 0.03 - lag * 0.8 * (n - 1 - j);
        if (q > 0) r += step * 0.9 * (0.4 + o.stiff) * Math.exp(-q * 9) * Math.sin(q * 26);
        return r;
      };
      const pitch = half[0] * 2 + reach + 0.1; // far enough for one page to be gone when the next one lies
      let still = n;
      for (let j = 0; j <= STRATA_MAX; j++) {
        const i = j * 4;
        if (j >= n) { sheets.fill(0, i, i + 4); continue; }
        const a = wide(j, T - open / 2), b = wide(j, T + open / 2);
        // From the bottom up; the sheets follow each other faster and faster, and the page comes last, by itself.
        const turn = j ? (n - 1.8) * ((n - 1 - j) / (n - 1)) ** 0.75 : n - 1;
        const slip = (time: number) => {
          if (turned) return 0;
          const k = at(s, 'fan', time, turn);
          return k * pitch;
        };
        sheets[i] = wide(j, T); sheets[i + 1] = Math.abs(b - a);
        sheets[i + 2] = slip(t); sheets[i + 3] = Math.abs(slip(t + open / 4) - slip(t - open / 4)); // a short shutter: these are edges, not a smear
        if (sheets[i + 2] !== 0) still = Math.min(still, j);
      }
      let deep = at(s, 'loose', T);
      for (const at0 of falls) deep += strataGive(T - at0, o.stiff * 0.7);
      const red = at(s, 'red', T);
      const ajar = at(s, 'loose', 0), depth = clamp(deep, 0.02, n);
      const tilt = turned ? 0 : (at(s, 'lean', t) * reach * -0.95) / (n * gap);

      /* The staircase turned round: from a distance to the letter to the sheet one meets there. */
      const ledge = red >= 1 ? still - 1 : Math.ceil(depth) - 1, span = Math.max(sheets[0] * 1.05, 1e-3);
      for (let i = 0, j = Math.min(ledge, still - 1); i < STAIR; i++) {
        const at0 = (i / (STAIR - 1)) * span;
        while (j > 0 && at0 >= sheets[(j - 1) * 4]) j--;
        const r = sheets[Math.max(j, 0) * 4], up = j > 0 ? sheets[(j - 1) * 4] : r + 1;
        list[i] = at0 < r || j < 0 ? still : j - Math.min(0.999, (at0 - r) / Math.max(1e-6, up - r));
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, stair);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, STAIR, 1, gl.RED, gl.FLOAT, list);

      const sun = hand?.owned ? [hand.x, hand.y] : lamp(turned ? 0 : t);
      const zoom = at(s, 'camera', t), px = (2 * zoom) / Math.min(g.canvas.width, g.canvas.height);
      g.blend('off');
      g.begin(null, null);
      if (cold) { // a program is only finished by its first drawing: one pixel now, not a hitch in the middle
        cold = false;
        gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
        pulled.use({ sheet: sheets, field: field ?? blank, fibre, stair: { tex: stair, width: STAIR, height: 1 } });
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }
      (still < n ? pulled : lying).use({
        sheet: sheets, halfs: half, home, box: word?.box ?? [1, 1], sun, pull: [1, 0],
        // The eye drifts to where the light comes from, so that it looks into the lit side.
        eye: [sun[0] * 0.55 - home[0], sun[1] * 0.55 - home[1]], lens: STRATA_LENS,
        finger: hand ? [hand.px - home[0], hand.py - home[1]] : [0, 0], press: hand?.push ?? 0,
        px, zoom, count: n, gap,
        thick: gap * 0.42, bevel: Math.min(Math.max(step * 0.16, px * 1.3), step * 0.4), soft: 0.02 + 0.5 * o.soft,
        block: red >= 1 ? -1 : depth * gap, open_: red > 0 ? -0.86 * (word?.core ?? 0) * (1 - red) : -9,
        pitch, ajar, slope: Math.hypot(sun[0] + tilt, sun[1]), lying: still, ledge,
        // Every sheet a little further to the side than the one above: the shaft leans.
        shear: [tilt, 0], tooth: 0.1, every: calm ? 1 : 0, hasWord: field ? 1 : 0,
        paper: linear(o.paper).slice(0, 3), ground: linear(o.ground).slice(0, 3), core: linear(o.core).slice(0, 3),
        field: field ?? blank, fibre, stair: { tex: stair, width: STAIR, height: 1 }, reach: [(STAIR - 1) / span, STAIR - 1],
      });
      g.draw();
    },
    dispose: () => { gl.deleteTexture(stair); g.dispose(); },
  };
}

export const strata = define({
  id: 'strata',
  params,
  score,
  mount,
  poster: 0.78,
  ratio: 0.625,
  interactive: 'hover',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
