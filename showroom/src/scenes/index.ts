/**
 * The pictures the transitions of the showroom change between: sixteen pages of one black-and-white
 * publication. Each is composed for the size it is asked in. The photographs are rendered by tools/scenes/.
 */
import { provide, type Scene } from '../../../src/core/media';
import { BLACK, DIDONE, DIDONE_ON, EXPANDED, GROTESK, HEAVY, NARROW, TALL, WHITE, WIDE, fill, fonts, ink, page, small, word, type Ctx, type Face } from './set';
import { photo, shot } from './photo';
import { contours } from './survey';

const add = (name: string, paint: Scene, picture?: string) => provide(`scene:${name}`, paint, () => Promise.all([fonts(), picture ? shot(picture) : null]));

// Tear: one sheet, then two.
add('tear-a', (c, w, h) => {
  const { m, tall } = page(w, h);
  fill(c, w, h, BLACK);
  if (tall) word(c, 'WHOLE', TALL, { x: w - m, y: h - m, ay: 1, w: h - 2 * m, h: w - 2 * m, turn: -Math.PI / 2, fill: WHITE });
  else word(c, 'WHOLE', TALL, { x: m, y: h - m, ay: 1, w: w - 2 * m, h: h - 2 * m, fill: WHITE });
});
add('tear-b', (c, w, h) => {
  const { m, tall, flat } = page(w, h);
  photo(c, 'plates', 0, 0, w, h, { ground: '#d8d8d6', fx: tall ? 0.24 : 0.5, fy: flat ? 0.2 : 0.6 });
  const size = Math.min(w, h) * (tall ? 0.26 : 0.21);
  [...'PARTS'].forEach((l, i) => word(c, l, TALL, { x: m + ((w - 2 * m) * i) / 4, ax: i / 4, y: m, size }));
}, 'plates');

// Miura: the map packs away, the ground does not.
add('miura-a', (c, w, h) => {
  const { m, tall } = page(w, h);
  const line = Math.max(0.55, Math.sqrt(w * h) / 1000);
  const sheet = (ctx: Ctx, ground: string, ink: string) => { fill(ctx, w, h, ground); ctx.strokeStyle = ink; contours(ctx, w, h, 210, 0.62, line * 0.75, line * 1.9); };
  sheet(c, WHITE, BLACK);
  // The word is the same sheet printed the other way round.
  const k = c.getTransform().a;
  const other = document.createElement('canvas');
  other.width = c.canvas.width; other.height = c.canvas.height;
  const o = other.getContext('2d')!;
  o.scale(k, k);
  sheet(o, BLACK, WHITE);
  o.globalCompositeOperation = 'destination-in';
  if (tall) word(o, 'MAP', HEAVY, { x: m, y: h - m, w: h - 2 * m, h: w - 2 * m, turn: -Math.PI / 2 });
  else word(o, 'MAP', HEAVY, { x: m, y: h - m, ay: 1, w: w - 2 * m, h: h - 2 * m });
  c.drawImage(other, 0, 0, w, h);
});
add('miura-b', (c, w, h) => {
  const { m, tall } = page(w, h);
  photo(c, 'dunes', 0, 0, w, h, { ground: '#1b1b1b', fx: tall ? 0.3 : 0.5 });
  if (tall) word(c, 'TERRITORY', GROTESK, { x: w - m, y: h - m, ay: 1, w: h - 2 * m, turn: -Math.PI / 2, fill: WHITE });
  else word(c, 'TERRITORY', GROTESK, { x: m, y: h - m, ay: 1, w: w - 2 * m, h: h * 0.3, fill: WHITE });
}, 'dunes');

// Whip: from here to there, nothing in between.
add('whip-a', (c, w, h) => {
  const { m, tall } = page(w, h);
  photo(c, 'colonnade', 0, 0, w, h, { ground: '#161616', fx: tall ? 0.42 : 0.5, fy: 0.9 });
  word(c, 'HERE', WIDE, { x: m, y: m, w: w - 2 * m, h: h * 0.42, fill: WHITE });
}, 'colonnade');
add('whip-b', (c, w, h) => {
  const at = photo(c, 'road', 0, 0, w, h, { ground: '#dadad8', fx: 0.512, fy: 0.6 });
  const [x, y] = at(0.512, 0.525);
  word(c, 'THERE', WIDE, { x, y, ax: 0.5, ay: 1, w: Math.min(w, h) * 0.35 });
}, 'road');

// Burn: what happens to a frame that is kept waiting.
add('burn-a', (c, w, h) => {
  const { m, tall, flat, square } = page(w, h);
  photo(c, 'still', 0, 0, w, h, { ground: '#b9b9b7', fx: tall ? 0.47 : square ? 0.36 : 0.5, fy: 0.62 });
  const size = tall ? w * 0.31 : h * (flat ? 0.27 : 0.225);
  const a = word(c, 'Hold', DIDONE_ON, { x: m, y: m, size });
  word(c, 'still', DIDONE_ON, { x: m, y: m + a.h * 1.2, size });
}, 'still');
add('burn-b', (c, w, h) => {
  const { m, tall, square } = page(w, h);
  fill(c, w, h, BLACK);
  if (tall) photo(c, 'moon', w * -0.16, w * -0.1, w * 1.5, w * 1.5, { ground: BLACK });
  else photo(c, 'moon', 0, 0, w, h, square ? { ground: BLACK, zoom: 1.4, fx: 0.38, fy: 0.5, x: 0.34 } : { ground: BLACK });
  const size = tall ? w * 0.36 : h * (square ? 0.28 : 0.34);
  const x = tall ? m : w - m, ax = tall ? 0 : 1;
  const b = ink(c, 'l', DIDONE_ON, size);
  const low = h - m - ink(c, 'long', DIDONE_ON, size).b;
  word(c, 'long', DIDONE_ON, { x, y: low, ax, size, base: true, fill: WHITE });
  word(c, 'Too', DIDONE_ON, { x: tall ? m : w - m - ink(c, 'long', DIDONE_ON, size).w, y: low - b.h * 1.2, size, base: true, fill: WHITE });
}, 'moon');

// Yank: the cloth goes, the china does not. The word stands where it stood.
const LAID = (c: Ctx, w: number, h: number, text: string, colour: string) => {
  const { m, tall } = page(w, h);
  const face = tall ? NARROW : EXPANDED;
  const tallness = Math.min(h * (tall ? 0.36 : 0.34), ((w - 2 * m) * ink(c, 'STAY', face, 100).h) / ink(c, 'STAY', face, 100).w);
  word(c, text, face, { x: m, y: m, h: (tallness * ink(c, text, face, 100).h) / ink(c, 'STAY', face, 100).h, fill: colour });
};
add('yank-a', (c, w, h) => {
  const { tall, flat } = page(w, h);
  photo(c, 'cloth', 0, 0, w, h, { ground: '#e4e4e2', fx: tall ? 0.6 : 0.5, fy: flat ? 0.36 : 0.6 });
  LAID(c, w, h, 'STAY', BLACK);
}, 'cloth');
add('yank-b', (c, w, h) => {
  const { tall, flat } = page(w, h);
  photo(c, 'china', 0, 0, w, h, { ground: '#121212', fx: tall ? 0.75 : 0.5, fy: flat ? 0.46 : 0.7 });
  LAID(c, w, h, 'PUT', WHITE);
}, 'china');

// Shatter: it does not bend.
add('shatter-a', (c, w, h) => {
  const { m, tall, square } = page(w, h);
  const at = photo(c, 'slab', 0, 0, w, h, { ground: '#202020', fx: tall ? 0.42 : 0.5, fy: 0.75 });
  const size = tall ? w * 0.4 : Math.min(h * 0.3, w * (square ? 0.26 : 0.165));
  const b = ink(c, 'E', HEAVY, size).h, W = ink(c, 'GIVE', HEAVY, size).w;
  const x = tall ? m : Math.min(w - m, at(0.905, 0)[0] - m * 0.5) - W, y = tall ? m : h - m - b * 2.1;
  word(c, 'NO', HEAVY, { x, y: y + b, base: true, size, fill: WHITE });
  word(c, 'GIVE', HEAVY, { x, y: y + b * 2.1, base: true, size, fill: WHITE });
}, 'slab');
/** Where the middle of a letter falls, from the point the word is drawn at. */
function stem(c: Ctx, before: string, letter: string, f: Face, size: number) {
  const i = ink(c, letter, f, size);
  return (c.measureText(before).width * size) / 400 + (i.l + i.r) / 2;
}
/** The wall, laid so that its hole is this circle, or a larger one where the wall would not reach the edge. */
function hole(c: Ctx, w: number, h: number, x: number, y: number, r: number) {
  const u = 0.25, v = 0.48, ratio = 1.9;
  const tall = Math.max((2 * r) / 0.385, y / v, (h - y) / (1 - v), x / u / ratio, (w - x) / (1 - u) / ratio);
  photo(c, 'bore', 0, 0, w, h, { ground: '#c4c4c2', zoom: tall / Math.max(h, w / ratio), fx: u, fy: v, x: x / w, y: y / h });
}
/** Letters that have come down: each is turned, dropped until its ink touches the ground and pushed against the last one. Rows go from the bottom up. */
function fallen(c: Ctx, rows: [string, number][][], x: number, ground: number, width: number) {
  const n = 240, em = n * 0.6;
  const pad = document.createElement('canvas');
  pad.width = pad.height = n;
  const p = pad.getContext('2d', { willReadFrequently: true })!;
  let y = ground;
  for (const row of rows) {
    // For every line of the letter, how far its ink reaches to either side of its middle.
    const cut = row.map(([l, turn]) => {
      p.clearRect(0, 0, n, n);
      word(p, l, HEAVY, { x: n / 2, y: n / 2, ax: 0.5, ay: 0.5, size: em, turn });
      const d = p.getImageData(0, 0, n, n).data;
      const lines: [number, number][] = [];
      for (let j = 0; j < n; j++) {
        let [lo, hi] = [n, -1];
        for (let i = 0; i < n; i++) if (d[(j * n + i) * 4 + 3] > 99) { lo = Math.min(lo, i); hi = i; }
        lines.push([lo, hi + 1]);
      }
      while (lines[lines.length - 1][1] === 0) lines.pop();
      return lines.reverse();
    });
    const left: number[] = [];
    const reach = (k: number) => cut[k].filter((v) => v[1] > 0);
    cut.forEach((lines, k) => {
      const before = cut[k - 1];
      left.push(!before ? -Math.min(...reach(0).map((v) => v[0])) : left[k - 1] + Math.max(...lines.map((v, j) => (v[1] && before[j]?.[1] ? before[j][1] - v[0] : -1e3))) + em * 0.014);
    });
    const end = Math.max(...cut.map((_, k) => left[k] + Math.max(...reach(k).map((v) => v[1]))));
    const s = width / end;
    let top = 0;
    row.forEach(([l, turn], k) => {
      word(c, l, HEAVY, { x: x + (left[k] + n / 2) * s, y: y - (cut[k].length - n / 2) * s + 0, ax: 0.5, ay: 0.5, size: em * s, turn });
      top = Math.max(top, cut[k].findLastIndex((v) => v[1] > 0) + 1);
    });
    y -= top * s + width * 0.012;
  }
}
add('shatter-b', (c, w, h) => {
  const { m, tall } = page(w, h);
  fill(c, w, h, WHITE);
  if (tall) fallen(c, [[['V', 0.38], ['E', 1.5708]], [['G', -0.2], ['A', 0.1]]], m, h - m, w - 2 * m);
  else fallen(c, [[['G', -0.16], ['A', 0], ['V', 0.38], ['E', 1.5708]]], m, h - m, w - 2 * m);
});

// Halftone: go close enough and the picture is one point.
add('halftone-a', (c, w, h) => {
  const { m } = page(w, h);
  photo(c, 'fold', 0, 0, w, h, { ground: '#2a2a2a' });
  word(c, 'Picture', GROTESK, { x: m, y: h - m, ay: 1, w: w - 2 * m, h: h * 0.3, fill: WHITE });
}, 'fold');
add('halftone-b', (c, w, h) => {
  const { m, tall } = page(w, h);
  // The word is set without its dot: the hole in the wall is the dot of the i.
  const text = 'Po\u0131nt', one = ink(c, text, GROTESK, 100);
  const size = 100 * Math.min((w - 2 * m) / one.w, (h * (tall ? 0.3 : 0.36)) / one.h);
  const x = m - one.l * size / 100 + stem(c, 'Po', '\u0131', GROTESK, size);
  const low = h - m - (one.h * size) / 100 - m * 0.8;
  const r = Math.min(x - m, w - m - x, (low - m) / 2);
  hole(c, w, h, x, low - r, r);
  word(c, text, GROTESK, { x: m, y: h - m, ay: 1, size });
}, 'bore');

// Leaf: a thick magazine, early and late.
add('leaf-a', (c, w, h) => {
  const { m, small: s, tall } = page(w, h);
  fill(c, w, h, WHITE);
  word(c, '3', DIDONE, { x: tall ? w / 2 : w - m, y: h / 2, ax: tall ? 0.5 : 1, ay: 0.5, h: h - 2 * m, w: w - 2 * m });
  small(c, ['of 248'], m, h - m, s * 1.6, BLACK, { up: true });
});
add('leaf-b', (c, w, h) => {
  const { m, tall } = page(w, h);
  photo(c, 'spiral', 0, 0, w, h, { ground: '#1a1a1a', flip: true, zoom: tall ? 1 : 1.25, fx: 0.51, fy: 0.42, x: tall ? 0.5 : 0.29, y: tall ? 0.36 : 0.3 });
  word(c, '248', DIDONE_ON, { x: w - m, y: h - m, ax: 1, ay: 1, w: w - 2 * m, h: h * 0.36, fill: WHITE });
}, 'spiral');

// The photographs by themselves, for pages that set their own type.
const focus: Record<string, [number, number]> = { bore: [0.25, 0.47], china: [0.6, 0.62], cloth: [0.48, 0.45], colonnade: [0.45, 0.6], moon: [0.4, 0.5], road: [0.5, 0.62], spiral: [0.5, 0.42], still: [0.45, 0.55], slab: [0.45, 0.55] };
for (const name of ['bore', 'china', 'cloth', 'colonnade', 'dunes', 'fold', 'moon', 'plates', 'road', 'slab', 'spiral', 'still']) {
  const [fx, fy] = focus[name] ?? [0.5, 0.5];
  add(`photo-${name}`, (c, w, h) => { photo(c, name, 0, 0, w, h, { fx, fy }); }, name);
}
