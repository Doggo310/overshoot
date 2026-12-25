import { graphemes, rasterize } from '../../core';
import {
  MODULE_BAR, MODULE_BELT, MODULE_HALF, MODULE_QUARTER, MODULE_VOID, MODULE_WEDGE,
  moduleCell, moduleKind, moduleLight, moduleTurn,
} from './shape';

/**
 * An alphabet built from single cells. Upright strokes are one cell wide, level strokes half a cell, and
 * counters end in half discs: heavy, with the contrast of a poster face. Five cells high; taller letters
 * repeat the straight rows only, so curves and diagonals keep their shape.
 *
 *   # solid   . empty        r 7 L J  round corner (top left, top right, bottom left, bottom right)
 *   ^ _ [ ]   half cell      a b c d  diagonal, solid towards bottom right, bottom left, top left, top right
 *   - |       centred bar    n u ( )  solid with a half disc cut out: arch, bowl, bite from the right, from the left
 *                            v m      half disc alone: hanging, standing
 */
const moduleCodes: Record<string, number> = {
  '.': moduleCell(MODULE_VOID), '#': moduleCell(MODULE_VOID, 0, 1),
  '7': moduleCell(MODULE_QUARTER, 0), J: moduleCell(MODULE_QUARTER, 1), L: moduleCell(MODULE_QUARTER, 2), r: moduleCell(MODULE_QUARTER, 3),
  b: moduleCell(MODULE_WEDGE, 0), c: moduleCell(MODULE_WEDGE, 1), d: moduleCell(MODULE_WEDGE, 2), a: moduleCell(MODULE_WEDGE, 3),
  '[': moduleCell(MODULE_BAR, 0), '^': moduleCell(MODULE_BAR, 1), ']': moduleCell(MODULE_BAR, 2), _: moduleCell(MODULE_BAR, 3),
  '|': moduleCell(MODULE_BELT, 0), '-': moduleCell(MODULE_BELT, 1),
  ')': moduleCell(MODULE_HALF, 0, 1), u: moduleCell(MODULE_HALF, 1, 1), '(': moduleCell(MODULE_HALF, 2, 1), n: moduleCell(MODULE_HALF, 3, 1),
  v: moduleCell(MODULE_HALF, 1), m: moduleCell(MODULE_HALF, 3),
};

/** Five rows, then where and what to insert when the letter gets taller: "row index:cells", first the upper, then the lower. */
const moduleLetters: Record<string, string> = {
  A: 'rn7 #.# #-# #.# #.#',
  B: '#n7 #.# #-( #.# #uJ',
  C: 'rn7 #.. #.. #.. LuJ',
  D: '#n7 #.# #.# #.# #uJ',
  E: '#^^ #.. #-- #.. #__',
  F: '#^^ #.. #-- #.. #..',
  G: 'rn7 #.. #]# #.# LuJ',
  H: '#.# #.# #-# #.# #.#',
  I: '# # # # #',
  J: '..# ..# ..# ..# LuJ',
  K: '#.# #ac ##. #db #.# 1:#.# 4:#.#',
  L: '#.. #.. #.. #.. #__',
  M: '#b.a# #duc# #.v.# #...# #...# 3:#...# 4:#...#',
  N: '#..# #b.# #db# #.d# #..# 1:#..# 4:#..#',
  O: 'rn7 #.# #.# #.# LuJ',
  P: '#n7 #.# #uJ #.. #..',
  Q: 'rn7. #.#. #.#. #.#. Lu#_',
  R: '#n7 #.# #uJ #db #.# 1:#.# 4:#.#',
  S: 'rn7 #.. L#7 ..# LuJ',
  T: '^#^ .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# LuJ',
  V: '#.# #.# #.# #.# d#c',
  W: '#...# #...# #.m.# #anb# #c.d# 1:#...# 2:#...#',
  X: '#.# d#c .#. a#b #.# 1:#.# 4:#.#',
  Y: '#.# #.# d#c .#. .#.',
  Z: '^^# .ac ac. #.. #__ 1:..#',
  0: 'rn7 #.# #.# #.# LuJ',
  1: 'a# .# .# .# .#',
  2: 'rn7 ..# .ac ac. #__ 1:..# 4:#..',
  3: 'rn7 ..# .-( ..# LuJ',
  4: '#.# #.# L## ..# ..#',
  5: '#^^ #.. ##7 ..# LuJ',
  6: 'rn7 #.. #n7 #.# LuJ',
  7: '^^# ..# .ac .#. .#.',
  8: 'rn7 #.# )-( #.# LuJ',
  9: 'rn7 #.# Lu# ..# LuJ',
  '.': '. . . . #', ',': '. . . . J', ':': '. # . # . 0:. 2:.', ';': '. # . # J 0:. 2:.',
  '!': '# # # . # 1:# 1:#', '?': 'rn7 ..# .rJ ... .#. 1:..# 1:..#',
  "'": 'J . . . .', '"': 'J.J ... ... ... ...',
  '-': '.. .. -- .. ..', '–': '... ... --- ... ...', '—': '.... .... ---- .... ....', _: '... ... ... ... ___',
  '+': '... .#. ### .#. ... 0:... 5:...', '=': '.. -- .. -- .. 0:.. 5:..',
  '/': '..# .ac .#. ac. #.. 1:..# 4:#..',
  '%': 'r7..# LJ.ac ..ac. .acr7 ac.LJ 0:..... 5:.....',
  '(': 'r^ #. #. #. L_', ')': '^7 .# .# .# _J', '&': 'rn7.. LuJ.. r#b.# #.d#c Lu#db 1:#.#.. 3:#.#.#',
  '×': '... b.a d#c a#b ... 0:... 5:...', '•': '.. r7 LJ .. ..', '·': '. . # . .',
};
const moduleTwins: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '−': '-', '！': '!', '？': '?', '，': ',', '：': ':' };

/** Rows of cells, top to bottom. */
export type ModuleSign = number[][];

/** One letter, `tall` cells high, or nothing when it is not in the alphabet. */
export function moduleSign(ch: string, tall: number): ModuleSign | null {
  const key = moduleTwins[ch] ?? ch.toUpperCase();
  const spec = Object.prototype.hasOwnProperty.call(moduleLetters, key) ? moduleLetters[key] : '';
  if (!spec) return null;
  const parts = spec.split(' ');
  const rows = parts.slice(0, 5);
  const more = parts.slice(5).map((s) => { const k = s.indexOf(':'); return { at: Number(s.slice(0, k)), row: s.slice(k + 1) }; });
  const [up, low] = [more[0] ?? { at: 1, row: rows[1] }, more[1] ?? { at: 4, row: rows[3] }];
  const extra = Math.max(0, tall - 5);
  // The waist sits a little above the middle.
  const lower = Math.ceil(extra / 2), upper = extra - lower;
  rows.splice(low.at, 0, ...Array<string>(lower).fill(low.row));
  rows.splice(up.at, 0, ...Array<string>(upper).fill(up.row));
  return rows.map((r) => [...r].map((c) => moduleCodes[c]));
}
/** Is every character of this text in the alphabet? */
export const moduleSpells = (text: string) => graphemes(text).every((ch) => /^\s$/.test(ch) || !!moduleSign(ch, 5));

/** Every element in every position, with its light sampled on a small raster. */
const MODULE_GRAIN = 6;
let moduleMasks: { cell: number; light: Uint8Array }[] | undefined;
function moduleAll() {
  if (moduleMasks) return moduleMasks;
  const cells = [0, 1];
  for (const kind of [MODULE_QUARTER, MODULE_HALF, MODULE_WEDGE, MODULE_BAR, MODULE_BELT])
    for (let turn = 0; turn < (kind === MODULE_BELT ? 2 : 4); turn++) for (const inv of [0, 1]) cells.push(moduleCell(kind, turn, inv));
  return (moduleMasks = [...new Set(cells)].map((cell) => ({
    cell,
    light: Uint8Array.from({ length: MODULE_GRAIN * MODULE_GRAIN }, (_, i) => moduleLight(cell, ((i % MODULE_GRAIN) + 0.5) / MODULE_GRAIN, (Math.floor(i / MODULE_GRAIN) + 0.5) / MODULE_GRAIN)),
  })));
}

/** The cell that comes closest to a sampled patch, and how far off it is. */
function moduleNearest(seen: Uint8Array): [cell: number, miss: number] {
  let best = 0, least = Infinity;
  for (const m of moduleAll()) {
    // Plain cells first, half discs last: a quiet edge reads better than a scalloped one.
    const kind = moduleKind(m.cell);
    let miss = kind === MODULE_VOID ? 0 : kind === MODULE_HALF ? 9 : kind === MODULE_QUARTER ? 5.5 : kind === MODULE_WEDGE ? 4 : 2;
    for (let i = 0; i < seen.length && miss < least; i++) if (seen[i] !== m.light[i]) miss++;
    if (miss < least) { least = miss; best = m.cell; }
  }
  return [best, least];
}

/** The same letter on a grid `by` times finer: every element is built again from smaller ones. */
export function moduleRefine(sign: ModuleSign, by: number): ModuleSign {
  if (by < 2) return sign;
  const G = MODULE_GRAIN, seen = new Uint8Array(G * G);
  return Array.from({ length: sign.length * by }, (_, row) => Array.from({ length: sign[0].length * by }, (_, col) => {
    const cell = sign[Math.floor(row / by)][Math.floor(col / by)];
    if (cell < 2) return cell;
    let lit = 0;
    for (let i = 0; i < seen.length; i++) lit += seen[i] = moduleLight(cell, ((col % by) + ((i % G) + 0.5) / G) / by, ((row % by) + (Math.floor(i / G) + 0.5) / G) / by);
    // A corner stays round, never hollow.
    if (moduleKind(cell) === MODULE_QUARTER && !(cell & 1)) return lit > seen.length * 0.85 ? 1 : lit > seen.length * 0.15 ? cell : 0;
    return moduleNearest(seen)[0];
  }));
}

/** Any other glyph: drawn from a font and rebuilt, cell by cell, from whichever element comes closest. */
export function moduleTrace(ch: string, font: string, tall: number): ModuleSign {
  const G = MODULE_GRAIN;
  const r = rasterize(ch, font, 240, 1), square = rasterize('國', font, 240, 1);
  // Chinese fills its square; everything else hangs from the same top and baseline.
  const unit = (square.height - 2) / tall, y0 = r.oy - square.oy + 1;
  let left = r.width, right = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (r.data[y * r.width + x] > 127) { left = Math.min(left, x); right = Math.max(right, x); }
  if (right < left) return Array.from({ length: tall }, () => [0, 0]);
  const wide = Math.max(1, Math.ceil((right - left + 1) / unit - 0.35)), x0 = (left + right + 1 - wide * unit) / 2;
  const seen = new Uint8Array(G * G);
  let sign: ModuleSign = [], total = Infinity;
  // Strokes look best when their edges fall on the grid: try a few positions and keep the closest.
  for (const dy of [0, -0.3, 0.3]) for (const dx of [0, -0.3, 0.3]) {
    let sum = 0;
    const rows = Array.from({ length: tall }, (_, row) => Array.from({ length: wide }, (_, col) => {
      for (let i = 0; i < seen.length; i++) {
        const x = Math.floor(x0 + (col + dx + ((i % G) + 0.5) / G) * unit), y = Math.floor(y0 + (row + dy + (Math.floor(i / G) + 0.5) / G) * unit);
        seen[i] = x >= 0 && y >= 0 && x < r.width && y < r.height && r.data[y * r.width + x] > 127 ? 1 : 0;
      }
      const [best, least] = moduleNearest(seen);
      sum += least;
      return best;
    }));
    if (sum < total) { total = sum; sign = rows; }
  }
  return sign;
}

export type ModuleSet = 'all' | 'round' | 'cut' | 'square';
/** The same letter with other corners: cut instead of round, or square. */
export function moduleDress(cell: number, set: ModuleSet): number {
  const kind = moduleKind(cell), turn = moduleTurn(cell), inv = cell & 1;
  if (set === 'cut') {
    if (kind === MODULE_QUARTER) return moduleCell(MODULE_WEDGE, turn, inv);
    if (kind === MODULE_HALF) return inv ? moduleCell(MODULE_BAR, turn + 2) : moduleCell(MODULE_BAR, turn);
  }
  if (set === 'square') {
    if (kind === MODULE_QUARTER) return moduleCell(MODULE_VOID, 0, !inv);
    if (kind === MODULE_HALF) return inv ? moduleCell(MODULE_BAR, turn + 2) : moduleCell(MODULE_BAR, turn);
  }
  return cell;
}
