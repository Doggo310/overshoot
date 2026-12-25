import {
  GL, Sim, at, clamp, color, curves, define, font, graphemes, num, pick, quadVert, text,
  type CommonOptions, type Host, type Key, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import {
  NEST_DT, nestAt, nestFlow, nestHands, nestInto, nestOutOf, nestView,
  type NestHand, type NestState, type NestView,
} from './camera';
import { nestAgain, nestOpen, nestRoom, type NestKind, type NestOpening } from './hole';
import { NEST_TAPS, nestFrag } from './shutter';
import { NEST_SLACK, nestFont, nestForget, nestLarge, nestPath, nestSet, nestWords, type NestGuest, type NestLetter } from './word';

/**
 * Nest: a poster with one word, and in the counter, the dot or the stroke of one of its letters the next poster, whole.
 * The camera falls from one into the other; the last one holds the first.
 *
 * word.ts sets the words and reads their outlines, hole.ts finds the place in a letter where a poster fits largest,
 * camera.ts is the way between them. Every poster has its own coordinates, so depth costs no precision.
 */
const params = {
  text: text('WIDE, SHUT, OPEN', '文字', { max: 80, multiline: true, hint: '用逗號或換行分開，一段一張海報；只有一個詞時套在自己裡面' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  way: pick('auto', '入口', { auto: '輪流', counter: '字谷', dot: '句點、圓點', stroke: '筆畫裡', door: '字母開門' }, { hint: '下一張藏在哪；找不到指定的地方就換一種，最後是字母開門' }),
  size: num(1, '字的大小', { min: 0.45, max: 1, step: 0.01, hint: '1 = 撐到邊距' }),
  fill: num(1, '撐滿', { min: 0, max: 1, step: 0.01, hint: '字谷撐開到貼齊邊距，筆畫粗細不變；0 = 字體原樣' }),
  small: num(0.68, '下一張多小', { min: 0.12, max: 0.95, step: 0.01, unit: '×', hint: '1 = 剛好塞滿入口；越小，俯衝越深' }),
  turn: num(90, '轉向', { min: -180, max: 180, step: 15, unit: '°', hint: '穿過字谷的那一次，畫面轉多少' }),
  stay: num(1.7, '停留', { min: 0.4, max: 4, step: 0.05, unit: '秒', hint: '最後一張停多久；第一張短一些，中間的只停一口氣' }),
  dive: num(0.72, '俯衝時間', { min: 0.25, max: 1.6, step: 0.01, unit: '秒' }),
  over: num(0.5, '衝過頭', { min: 0, max: 1, hint: '到位時多衝多少、歪多少，再修正回來' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '放射拖影的長度，0 = 關閉' }),
  white: color('#f4f4f2', '白'),
  black: color('#0a0a0a', '黑'),
  red: color('#f0240a', '紅'),
};
type Options = Values<typeof params> & CommonOptions;

/** 0: through a counter, with a turn. 1: a letter opens like a door. 2: into a stroke, straight down. */
const nestStyle = (i: number, n: number) => (n === 2 ? i * 2 : i % 3);

function score(o: Options): Score {
  const n = nestWords(o.text).length;
  const depth: Key[] = [{ t: 0, v: 0 }], turn: Key[] = [{ t: 0, v: 0 }], door: Key[] = [{ t: 0, v: 0 }], roll: Key[] = [{ t: 0, v: 0 }], fit: Key[] = [{ t: 0, v: 0 }];
  const marks: Score['marks'] = [];
  const add = (keys: Key[], e: Key['e'], ...next: Key[]) => { keys[keys.length - 1].e = e; keys.push(...next); };
  const D = o.dive, w = o.over;
  // Never two holds alike: the first stands, the next is only a breath, the last stays longest.
  const first = Math.max(0.6, o.stay * 0.5), stands = (i: number) => (i === n - 1 ? o.stay : !i ? first * 0.5 : i % 2 ? Math.max(0.06, o.stay * 0.06) : o.stay * 0.4);
  let t = 0, hold = 0;
  for (let i = 0; i < n; i++) {
    const stand = stands(i);
    const style = nestStyle(i, n), creep = i + 0.004 * stand;
    if (i === n - 1) hold = t + stand;
    const lean = t + stand;
    add(depth, 'linear', { t: lean, v: creep, e: [0.5, 0.02, 0.7, 0.45] });
    if (style === 0) {
      const go = lean + 0.46, land = go + D, back = land + 0.2, rest = back + 0.26;
      depth.push({ t: go, v: i + 0.1, e: [0.5, 0.16, 0.24, 1] }, { t: land, v: i + 1 + 0.03 * w, e: [0.4, 0, 0.35, 1] }, { t: back, v: i + 1 - 0.008 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(turn, 'hold', { t: lean + 0.16, v: i, e: [0.45, 0, 0.6, 0.6] }, { t: go + D * 0.12, v: i + 0.1, e: [0.4, 0.22, 0.2, 1] }, { t: land + 0.04, v: i + 1 });
      add(roll, 'hold', { t: go + D * 0.45, v: 0, e: [0.4, 0, 0.3, 1] }, { t: land + 0.06, v: -6 * w, e: [0.4, 0, 0.35, 1] }, { t: back + 0.1, v: 1.6 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.1, v: 0 });
      marks.push({ t: go, label: '轉進去' });
      t = rest;
    } else if (style === 1) {
      // First a crack, then wide open, and the next word stands in the door before anybody walks through.
      const ajar = lean + 0.04, go = ajar + 0.86, land = go + D, back = land + 0.22, rest = back + 0.32;
      depth.push({ t: go, v: i + 0.1, e: [0.5, 0.14, 0.24, 1] }, { t: land, v: i + 1 + 0.024 * w, e: [0.4, 0, 0.35, 1] }, { t: back, v: i + 1 - 0.005 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(door, 'hold', { t: ajar, v: i, e: [0.3, 0, 0.5, 1] }, { t: ajar + 0.2, v: i + 0.2, e: [0.6, 0, 0.2, 1] }, { t: ajar + 0.6, v: i + 1 });
      add(roll, 'hold', { t: go, v: 0, e: curves.swing }, { t: land - 0.06, v: 3.4 * w, e: [0.4, 0, 0.35, 1] }, { t: back + 0.06, v: -0.7 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.1, v: 0 });
      marks.push({ t: ajar, label: '開門' });
      t = rest;
    } else {
      // The stroke becomes the ground of the next: straight down, no turn, and it hits the bottom.
      const go = lean + 0.44, land = go + D * 0.9, back = land + 0.18, rest = back + 0.34;
      depth.push({ t: go, v: i + 0.1, e: [0.56, 0.12, 0.3, 1] }, { t: land, v: i + 1 + 0.045 * w, e: [0.4, 0, 0.3, 1] }, { t: back, v: i + 1 - 0.012 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(roll, 'hold', { t: go + D * 0.2, v: 0, e: [0.5, 0, 0.5, 1] }, { t: land - 0.1, v: -3.2 * w, e: [0.4, 0, 0.3, 1] }, { t: back, v: 0.8 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.08, v: 0 });
      marks.push({ t: land, label: '撞到底' });
      // It arrives as the font has it. Then the letters give way, and the word takes the whole sheet.
      const wide = land + 0.02;
      add(fit, 'hold', { t: wide, v: i, e: [0.6, 0, 0.2, 1] }, { t: wide + 0.34, v: i + 1 + 0.07 * w, e: [0.4, 0, 0.35, 1] }, { t: wide + 0.62, v: i + 1 });
      t = rest;
    }
    if (style !== 0) add(turn, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
    if (style !== 2) add(fit, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
    if (style !== 1) add(door, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
  }
  const end = t + first * 0.5;
  return {
    tracks: {
      depth: { label: '深度', unit: '張', count: 1, keys: depth },
      turn: { label: '轉向', unit: '張', count: 1, keys: turn },
      door: { label: '開門', unit: '張', count: 1, keys: door },
      fit: { label: '撐開', unit: '張', count: 1, keys: fit },
      roll: { label: '側傾', unit: '°', count: 1, keys: roll },
    },
    marks,
    hold,
    end,
  };
}

interface NestPoster extends NestOpening {
  letters: NestLetter[];
  ground: string;
  ink: string;
  /** The letter with the dot, without its dot; and the opening itself. */
  rest: Path2D | null;
  gap: Path2D;
  /** As the font has the letters: how the word arrives before it takes the sheet. */
  loose?: NestPoster;
}

const nestDress = (open: NestOpening, letters: NestLetter[], ground: string, ink: string): NestPoster => {
  const type = open.dot < 0 ? null : letters[open.letter].type;
  return { ...open, letters, ground, ink, rest: type ? nestPath(type.lines.filter((_, k) => k !== open.dot)) : null, gap: nestPath(open.region) };
};

/** Between two cuts of one word. Letters give way in proportion, so this is exact and not a morph. */
function nestBetween(a: NestPoster, b: NestPoster, f: number): NestPoster {
  const mix = (p: number, q: number) => p + (q - p) * f, all = (p: number[], q: number[]) => p.map((v, i) => mix(v, q[i]));
  const letters = a.letters.map((g, i): NestLetter => {
    const to = b.letters[i], lines = g.type.lines.map((l, k) => all(l, to.type.lines[k]));
    return { type: { ...g.type, lines, box: all(g.type.box, to.type.box) as NestLetter['type']['box'], path: nestPath(lines), cut: true }, x: mix(g.x, to.x), y: mix(g.y, to.y), size: g.size };
  });
  return nestDress({ ...a, region: a.region.map((l, k) => all(l, b.region[k])), x: mix(a.x, b.x), y: mix(a.y, b.y), scale: mix(a.scale, b.scale) }, letters, a.ground, a.ink);
}

/** Grounds in turn, never the same twice in a row, not even round the loop. */
function nestColours(n: number, o: Options): { ground: string; ink: string }[] {
  const { white, black, red } = o;
  const turn = o.way === 'stroke' ? [white, black, red] : n === 2 ? [white, red] : [white, red, black];
  const ground = Array.from({ length: n }, (_, i) => (i === n - 1 && n % 3 === 1 ? turn[1] : turn[i % turn.length]));
  return ground.map((g, i) => {
    const next = ground[(i + 1) % n];
    if (o.way === 'stroke') return { ground: g, ink: next };
    if (o.way === 'auto') return { ground: g, ink: g === white ? black : white };
    return { ground: g, ink: [black, white, red].find((c) => c !== g && c !== next) ?? black };
  });
}

const nestStill: NestView = { ar: 1, ai: 0, bx: 0, by: 0 };

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const g = new GL(canvas);
  const { gl } = g;
  const blend = g.program(quadVert, nestFrag);
  /** One instant is drawn here, as curves; a little larger than the stage when something moves. It stays off the card: large flat shapes are quick to fill. */
  const sheet = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const single = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const film = g.texture({ data: new Uint8Array(4), width: 1, height: 1, channels: 4 });
  const half = g.target(4, 4);
  const taps = new Float32Array(NEST_TAPS * 4), heft = new Float32Array(NEST_TAPS);
  let posters: NestPoster[] = [];
  let stale = true;

  const build = () => {
    const { opts: o, width: W, height: H } = host;
    const words = nestWords(o.text), n = words.length;
    const paint = nestColours(n, o);
    const turn = (o.turn * Math.PI) / 180;
    posters = words.map((word, i) => {
      const { ground, ink } = paint[i], merges = ink === paint[(i + 1) % n].ground;
      const style = nestStyle(i, n);
      const kinds: NestKind[] = merges ? ['stroke', 'hole', 'door'] : o.way === 'door' || (o.way === 'auto' && style === 1) ? ['door'] : o.way === 'dot' ? ['dot', 'hole', 'door'] : ['hole', 'dot', 'door'];
      let guest: NestGuest | undefined;
      const set = (fill: number) => nestSet(word, o.font, W, H, o.size, fill, i, guest);
      const look = () => { const letters = set(o.fill); return { letters, open: nestOpen(letters, kinds, W, H, o.small, style ? 0 : turn) }; };
      let { letters, open } = look();
      if (open.kind === 'hole' && !letters[open.letter].type.picture) {
        // A bold letter has a slit for a counter. It moves over a little, or nobody could read what waits inside.
        const slit = (open.scale / o.small ** 0.6) * (Math.abs(Math.sin(turn)) * H + Math.abs(Math.cos(turn)) * W) / letters[open.letter].size;
        const by = clamp(0.18 - slit, 0, 0.08) * o.fill;
        if (by > 0.002) { guest = { letter: open.letter, by }; ({ letters, open } = look()); }
      }
      const poster = nestDress(open, letters, ground, ink);
      if (o.fill && nestStyle((i + n - 1) % n, n) === 2) {
        const loose = set(0);
        poster.loose = nestDress(nestAgain(open, loose, W, H, o.small), loose, ground, ink);
      }
      return poster;
    });
  };

  /* ---- one instant ---- */

  /** Draw what the camera sees into a sheet whose middle is the middle of the stage. */
  const scene = (c: CanvasRenderingContext2D, k: number, view: NestView, door: number, fit: number, px: number) => {
    const see = (i: number): NestPoster => {
      const p = nestAt(posters, i), f = Math.max(0, Math.min(1.2, fit - i + 1));
      return !p.loose || Math.abs(f - 1) < 1e-4 || fit > i + 0.5 ? p : f < 1e-4 ? p.loose : nestBetween(p.loose, p, f);
    };
    const w = c.canvas.width, h = c.canvas.height, hw = w / 2 / px, hh = h / 2 / px;
    const lay = (v: NestView) => c.setTransform(v.ar * px, v.ai * px, -v.ai * px, v.ar * px, v.bx * px + w / 2, v.by * px + h / 2);
    // Go outwards until one ground fills the picture.
    let from = k, v = view;
    for (let i = 0; i < 4; i++) {
      const o = see(from - 1), out = nestOutOf(v, o), m = out.ar * out.ar + out.ai * out.ai, z = Math.sqrt(m);
      const x = -(out.bx * out.ar + out.by * out.ai) / m, y = -(out.by * out.ar - out.bx * out.ai) / m;
      if ((o.kind !== 'door' || door >= from) && nestRoom(o.region, x, y, -Math.atan2(out.ai, out.ar), hw / z, hh / z) >= 1) break;
      from--;
      v = out;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = nestAt(posters, from).ground;
    c.fillRect(0, 0, w, h);
    c.font = nestFont(host.opts.font);
    c.lineJoin = 'round';

    const poster = (i: number, v: NestView, left: number) => {
      const p = see(i), next = nestAt(posters, i + 1), zoom = Math.hypot(v.ar, v.ai), dot = zoom * px;
      if (!left || dot * Math.min(host.width, host.height) < 0.5) return;
      const open = p.kind === 'door' ? clamp(door - i) : 0;
      lay(v);
      const ink = (g: NestLetter, path = g.type.path) => {
        const { box, picture, ch } = g.type, big = g.size * dot;
        // Leave out what lies outside the picture.
        const x = g.x + ((box[0] + box[2]) / 2) * g.size, y = g.y + ((box[1] + box[3]) / 2) * g.size, r = Math.hypot(box[2] - box[0], box[3] - box[1]) * 0.5 * g.size * zoom;
        const sx = v.ar * x - v.ai * y + v.bx, sy = v.ar * y + v.ai * x + v.by;
        if (Math.abs(sx) > hw + r || Math.abs(sy) > hh + r) return;
        c.save();
        c.translate(g.x, g.y);
        if (picture || (!g.type.cut && path === g.type.path && nestLarge(big))) { c.scale(g.size / 200, g.size / 200); c.fillText(ch, 0, 0); }
        else { c.scale(g.size, g.size); c.fill(path); }
        c.restore();
      };
      if (p.kind === 'hole' || p.kind === 'bare') {
        // The colour goes a hair under the ink, so that no light comes through the joint.
        c.fillStyle = c.strokeStyle = next.ground;
        c.fill(p.gap, 'evenodd');
        if (p.kind === 'hole') { c.lineWidth = 1.4 / dot + p.letters[p.letter].size * NEST_SLACK * 2; c.stroke(p.gap); }
      }
      c.fillStyle = p.ink;
      p.letters.forEach((g, q) => {
        if (q !== p.letter) ink(g);
        else if (p.rest) ink(g, p.rest);
        else if (!open) ink(g);
      });
      if (p.kind === 'dot' || open) { c.fillStyle = next.ground; c.fill(p.gap); }
      if (p.kind !== 'door' || open) poster(i + 1, nestInto(v, p), left - 1);
      if (open && open < 0.999) {
        // The leaf is a piece of this poster, letter and ground, hung on its left edge and swinging away from us.
        const a = (open * Math.PI) / 2, l = p.region[0], g = p.letters[p.letter], w = l[4] - l[0], my = (l[1] + l[5]) / 2, e = 1 / dot;
        const swing = (line: readonly number[]) => line.map((_, i) => {
          const j = i - (i % 2), d = line[j] - l[0], far = 1 + (Math.sin(a) * d) / (w * 2.2);
          return i % 2 ? my + (line[i] - my) / far : l[0] + (d * Math.cos(a)) / far;
        });
        lay(v);
        c.fillStyle = p.ground;
        c.fill(nestPath([swing([l[0], l[1] + e, l[4] - e, l[1] + e, l[4] - e, l[5] - e, l[0], l[5] - e])])); // a hair less than the letter, or its edge gets a fringe
        c.fillStyle = p.ink;
        c.fill(nestPath(g.type.lines.map((line) => swing(line.map((q, i) => q * g.size + (i % 2 ? g.y : g.x))))));
      }
    };
    poster(from, v, 6);
  };

  /* ---- the open shutter ---- */

  const expose = (k: number, from: NestView, to: NestView, middle: NestView, shape: (p: number) => readonly [number, number], most: number) => {
    const w = canvas.width, h = canvas.height, px = w / host.width;
    // Work from the wider of the two views: then every other instant is an enlargement of what is there.
    if (Math.hypot(from.ar, from.ai) > Math.hypot(to.ar, to.ai)) [from, to] = [to, from];
    const flow = nestFlow(from, to), last = flow(1);
    let run = 0;
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
      const a = x * host.width, b = y * host.height;
      run = Math.max(run, Math.hypot(last.ar * a - last.ai * b + last.bx - a, last.ar * b + last.ai * a + last.by - b) * px);
    }
    const moves = run > 0.8;
    const W = moves ? Math.ceil(w * 0.035) * 2 + w : w, H = moves ? Math.ceil(h * 0.05) * 2 + h : h;
    if (sheet.canvas.width !== W || sheet.canvas.height !== H) { sheet.canvas.width = W; sheet.canvas.height = H; }
    // Doors and letters do not move with the camera: they are drawn at several instants, by eye as many as it takes.
    const [d0, f0] = shape(-0.5), [d1, f1] = shape(0.5), turns = Math.min(most > 12 ? 14 : run < 20 ? 9 : 4, Math.ceil(Math.max(Math.abs(d1 - d0) * 0.4, Math.abs(f1 - f0) * 0.25) * w / 2.5));
    if (turns < 2) scene(sheet, k, moves ? from : middle, ...shape(0), px);
    else {
      if (single.canvas.width !== W || single.canvas.height !== H) { single.canvas.width = W; single.canvas.height = H; }
      sheet.setTransform(1, 0, 0, 1, 0, 0);
      for (let j = 0; j < turns; j++) {
        scene(single, k, moves ? from : middle, ...shape((j + 0.5) / turns - 0.5), px);
        sheet.globalAlpha = 1 / (j + 1);
        sheet.drawImage(single.canvas, 0, 0);
      }
      sheet.globalAlpha = 1;
    }
    gl.bindTexture(gl.TEXTURE_2D, film.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (film.width === W && film.height === H) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      film.width = W;
      film.height = H;
    }
    // Copies of copies: first over a short piece of the way, then over all of it in steps of that piece.
    const fine = moves ? Math.min(most > 12 ? 8 : 5, Math.ceil(run) + 1) : 1, coarse = run > 8 ? Math.min(most, Math.ceil(run / 9)) : 1, total = fine * coarse;
    // While it plays, a long streak does not need every pixel on the way.
    const rough = most > 12 || run < 40 ? 1 : 0.7;
    const pass = (src: Tex, dst: Target | null, n: number, step: number, shift: number, soft: boolean) => {
      const here = src === half ? rough : 1, grow = here / (dst ? rough : 1);
      for (let j = 0; j < n; j++) {
        const m = moves ? flow(-(j * step + shift) / total) : nestStill;
        // The shutter opens and closes softly: a streak that fades out has no edges one could count.
        heft[j] = soft && n > 1 ? 0.12 + Math.sin((Math.PI * (j + 0.5)) / n) : 1;
        taps[j * 4] = m.ar * grow; taps[j * 4 + 1] = m.ai * grow; taps[j * 4 + 2] = m.bx * px * here; taps[j * 4 + 3] = m.by * px * here;
      }
      g.begin(dst, null);
      blend.use({ src, size: [src.width, src.height], half_: dst ? [dst.width / 2, dst.height / 2] : [w / 2, h / 2], up: dst ? 1 : -1, taps, heft, count: n });
      g.draw();
    };
    g.blend('off');
    if (coarse > 1) {
      g.resize(half, Math.round(W * rough), Math.round(H * rough));
      pass(film, half, fine, 1, 0.5, false);
      pass(half, null, coarse, fine, 0, true);
    } else pass(film, null, fine, 1, 0.5, true);
  };

  /* ---- time ---- */

  const script = (t: number): NestState => {
    const s = host.score;
    return { depth: at(s, 'depth', t), turn: at(s, 'turn', t), door: at(s, 'door', t), fit: at(s, 'fit', t), roll: (at(s, 'roll', t) * Math.PI) / 180, ox: 0, oy: 0 };
  };
  const sim = new Sim<NestHand>(nestHands({
    size: () => [host.width, host.height],
    steps: () => posters,
    script: (t) => script(Math.min(t, host.score.hold)),
  }), host.input);
  let simKey = '';
  const drift = ['depth', 'turn', 'door', 'fit', 'roll', 'ox', 'oy'] as const;

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text || 'A');
      if (changed.has('font')) nestForget(o.font);
      if ([...changed].some((k) => k !== 'take')) stale = true;
      return Math.max(1, graphemes(o.text.replace(/\s/g, '')).length);
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      if (stale) { build(); stale = false; }
      const { opts: o, score: s } = host;
      const key = JSON.stringify([host.width, host.height, s.hold, s.tracks, o]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const open = (o.shutter / 360 / 24) * 1.35; // softly opened, the same exposure takes longer
      let now: NestState, speed: Record<(typeof drift)[number], number>;
      if (hand?.owned) {
        now = { ...hand };
        const lead = clock - Math.floor(clock / NEST_DT + 1e-6) * NEST_DT;
        now.depth += hand.v * lead;
        // The turn follows the depth, so its speed is read off the same curve.
        speed = { depth: hand.v, turn: hand.turn > Math.floor(hand.turn) + 1e-6 ? hand.v : 0, door: 0, fit: 0, roll: 0, ox: hand.vx, oy: hand.vy };
      } else {
        now = script(t);
        // Of the speeds just before and just after take the smaller: a cut is not a movement.
        const e = 1 / 500, a = script(Math.max(0, t - e)), b = script(Math.min(s.end, t + e));
        const slope = (q: (typeof drift)[number]) => { const x = (now[q] - a[q]) / e, y = (b[q] - now[q]) / e; return Math.abs(x) < Math.abs(y) ? x : y; };
        speed = { depth: slope('depth'), turn: slope('turn'), door: slope('door'), fit: slope('fit'), roll: slope('roll'), ox: 0, oy: 0 };
      }
      const k = Math.floor(now.depth);
      const seen = (d: number) => {
        const q = { ...now };
        for (const n of drift) q[n] += speed[n] * d;
        return nestView(posters, k, q);
      };
      expose(k, seen(-open / 2), seen(open / 2), nestView(posters, k, now), (p) => [now.door + speed.door * open * p, now.fit + speed.fit * open * p], still ? NEST_TAPS : Math.round(4 + 6 * quality));
    },
    dispose() { g.dispose(); sheet.canvas.width = sheet.canvas.height = single.canvas.width = single.canvas.height = 0; },
  };
}

export const nest = define({
  id: 'nest',
  params,
  score,
  mount,
  poster: 0,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => nestWords(o.text).join(' '),
});
