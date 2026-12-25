import { clamp, graphemes, hash, isCjk, stream, type Score } from '../../core';
import { moduleDress, moduleRefine, moduleSign, moduleSpells, moduleTrace, type ModuleSet, type ModuleSign } from './alphabet';
import { MODULE_BAR, MODULE_BELT, MODULE_HALF, MODULE_QUARTER, MODULE_VOID, MODULE_WEDGE, moduleCell, moduleKind, moduleTurned } from './shape';

export type ModuleOrder = 'diagonal' | 'across' | 'centre' | 'rows';
export interface ModuleWish {
  text: string; set: ModuleSet; mix: number; cols: number; tall: number; order: ModuleOrder;
  font: string; bpm: number; bounce: number; cool: number; seed: number;
}
/** How many steps the staggered tracks are drawn with. The grid may have any number of cells. */
export const MODULE_STEPS = 12;
export const MODULE_LANES = 6;
const MODULE_TRY_STEPS = 4;
/** Cells of pattern a strip keeps beyond the stage before its solid bar begins. */
export const MODULE_LEAD = 3;

/** The grid on this stage and everything that will ever be in it. */
export interface ModulePlan {
  /** Side of a cell and the top left corner of cell 0, 0, in px. The outer cells may be cut by the edge of the stage. */
  cell: number; x: number; y: number;
  cols: number; rows: number;
  word: Uint8Array;
  /** The one cell that comes last, or -1. */
  last: number;
  /** Cells that try another turn while the word stands: when, and which way first. */
  tries: { cell: number; unit: number; way: number; keeps: boolean }[];
  /** For every row: when it moves first (0 or 1, -1 = stays), how far, then how far it runs for the word, and its turn. */
  shunts: { unit: number; by: number }[];
  slides: { unit: number; by: number }[];
  /** For every column: how it leaves the word. */
  drops: { unit: number; by: number }[];
  element: (i: number) => number;
}

const moduleTraces = new Map<string, ModuleSign>();
export const moduleForget = () => moduleTraces.clear();
const moduleTraced = (ch: string, font: string, tall: number) => {
  const key = `${tall} ${font} ${ch}`;
  let sign = moduleTraces.get(key);
  if (!sign) { if (moduleTraces.size > 300) moduleTraces.clear(); moduleTraces.set(key, (sign = moduleTrace(ch, font, tall))); }
  return sign;
};

/** Break the text into lines and choose the largest cell at which all of it is on the stage. */
function moduleSet(o: ModuleWish, W: number, H: number) {
  const plain = moduleSpells(o.text);
  const base = plain ? 5 : 18, gap = plain ? 1 : 2, side = plain ? 1 : 2, head = plain ? 0.8 : 1.6;
  const blank = plain ? 1 : 4;
  const sign = (ch: string, tall: number) => (/^\s$/.test(ch) ? null : plain ? moduleSign(ch, tall) : moduleTraced(ch, o.font, tall));
  const wide = (ch: string) => { const s = sign(ch, base); return s ? s[0].length : blank; };
  const measure = (line: string[]) => line.reduce((w, ch, k) => w + wide(ch) + (k ? 1 : 0), 0);
  /** May a word break before character n? Chinese nearly anywhere, a Latin word only when it stands alone. */
  const parts = (line: string[], n: number) => (plain ? lone : isCjk(line[n - 1]) || isCjk(line[n])) && !/[、。，．・：；？！）」』】》〉…—,.!?:;)]/.test(line[n]) && !/[（「『【《〈(]/.test(line[n - 1]);
  const paras = o.text.split('\n').map((p) => p.trim()).filter(Boolean).map((p) => p.split(/\s+/).map(graphemes));
  const lone = paras.length === 1 && paras[0].length === 1;
  const size = (lines: string[][]) => {
    const w = Math.max(5, ...lines.map(measure)), n = Math.max(1, lines.length);
    return { w, n, cell: Math.min(W / (w + side * 2), H / (n * base + (n - 1) * gap + head * 2)) };
  };
  /** Greedy lines no wider than `max` cells. */
  const wrap = (max: number, split: boolean) => paras.flatMap((words) => {
    const lines: string[][] = [];
    let line: string[] = [];
    for (const word of words) {
      const next = line.length ? [...line, ' ', ...word] : word;
      if (measure(next) <= max) { line = next; continue; }
      if (line.length) lines.push(line);
      line = word;
      if (split) while (measure(line) > max && line.length > 1) {
        let n = line.length - 1;
        while (n > 0 && (measure(line.slice(0, n)) > max || !parts(line, n))) n--;
        if (!n) break;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line.length) lines.push(line);
    return lines;
  });
  let lines = wrap(1e9, false), best = size(lines);
  const whole = best.w;
  for (let max = whole - 1; max >= 5; max--) for (const split of [false, true]) {
    // A word is only taken apart when that makes it a good deal larger, and never down to a single letter.
    const tried = wrap(max, split);
    if (split && plain && tried.some((l, k) => k > 0 && l.length < 2)) continue;
    const s = size(tried), broken = split && tried.length > wrap(max, false).length;
    if (s.cell > best.cell * (broken && plain ? 1.45 : 1.04)) { lines = tried; best = s; }
  }
  let cell = best.cell;
  if (o.cols > 0) cell = Math.min(cell, W / o.cols);
  // On a grid twice or three times as fine the letters keep their size and are built from more cells.
  const by = plain ? Math.max(1, Math.floor(best.cell / cell + 0.02)) : 1, unit = cell * by;
  const free = H / unit - head * 2 - (best.n - 1) * gap;
  const most = plain ? 8 : Math.round(18 * clamp(best.cell / cell, 1, 1.6));
  const tall = clamp(o.tall && plain ? o.tall : most, base, Math.max(base, Math.floor(free / best.n + 1e-6)));
  const letters = lines.map((l) => l.map((ch) => { const s = sign(ch, tall); return s && moduleRefine(s.map((r) => r.map((v) => moduleDress(v, o.set))), by); }));
  return { letters, cell, tall: tall * by, gap: gap * by, blank: blank * by, space: by };
}

/** Which element lives in which column: long runs of one, broken by short runs of the others. */
function moduleElements(o: ModuleWish, cols: number): (i: number) => number {
  const lead = { all: MODULE_QUARTER, round: MODULE_QUARTER, cut: MODULE_WEDGE, square: MODULE_BAR }[o.set];
  const others = { all: [MODULE_WEDGE, MODULE_BAR, MODULE_HALF], round: [MODULE_HALF], cut: [MODULE_BAR, MODULE_VOID], square: [MODULE_VOID] }[o.set];
  const next = stream(o.seed + 10), unit = 2 * Math.max(1, Math.round(cols / 36));
  const run: number[] = [];
  for (let k = 0; run.length < cols * 6 + 24; k++) {
    const long = unit * Math.max(1, Math.round((cols < 14 ? 2 - (k % 2) : 3 - (k % 3)) * (1.5 - o.mix))), short = unit * Math.round(o.mix * (k % 2 || cols < 14 ? 2 : 4) * (0.8 + 0.4 * next()));
    for (let i = 0; i < long; i++) run.push(lead);
    for (let i = 0; i < short; i++) run.push(others[k % others.length]);
  }
  return (i) => run[((i % run.length) + run.length) % run.length];
}

/** Where in the word (0..1 across, 0..1 down) and when, in steps of the track: two close together, a rest, one alone. */
const MODULE_TRIES = [{ x: 0.4, y: 0.95, unit: 0 }, { x: 0.93, y: 0.05, unit: 1.4 }, { x: 0.05, y: 0.3, unit: 3.4 }];
/** Corners that show when they are turned the wrong way, far from each other. Fine grids send several at once. */
function moduleTries(word: Uint8Array, cols: number, box: { left: number; top: number; w: number; h: number }, last: number) {
  const free = Array.from(word.keys()).filter((k) => word[k] && !(word[k] & 1) && moduleKind(word[k]) !== MODULE_BELT && k !== last);
  const crew = Math.max(1, Math.min(9, Math.round(word.reduce((n, v) => n + (v ? 1 : 0), 0) / 50))), taken: number[] = last < 0 ? [] : [last];
  const place = (k: number) => [(k % cols - box.left + 0.5) / box.w, (Math.floor(k / cols) - box.top + 0.5) / box.h];
  const out: ModulePlan['tries'] = [];
  for (let n = 0; n < crew; n++) for (const aim of MODULE_TRIES) {
    const x = (aim.x + n * 0.382) % 1, y = (aim.y + n * 0.618) % 1;
    let best = -1, least = 1e9;
    for (const k of free) {
      const [u, v] = place(k);
      if (taken.some((q) => Math.abs(q % cols - k % cols) < 2 && Math.abs(Math.floor(q / cols) - Math.floor(k / cols)) < 2)) continue;
      const off = Math.abs(u - x) + Math.abs(v - y) * 0.5 + (moduleKind(word[k]) === MODULE_BAR ? 0.12 : 0);
      if (off < least) { least = off; best = k; }
    }
    if (best < 0) break;
    taken.push(best);
    out.push({ cell: best, unit: aim.unit + (n / crew) * 0.4, way: (out.length + n) % 2 ? -1 : 1, keeps: aim === MODULE_TRIES[MODULE_TRIES.length - 1] });
  }
  return out;
}

export function planModule(o: ModuleWish, W: number, H: number): ModulePlan {
  const { letters: lines, cell, tall, gap, blank, space } = moduleSet(o, W, H);
  const widths = lines.map((l) => l.reduce((w, s, k) => w + (s ? s[0].length : blank) + (k ? space : 0), 0));
  const w = Math.max(1, ...widths), h = Math.max(1, lines.length * tall + (lines.length - 1) * gap);
  // The word is exactly in the middle; the grid goes on from it to the edges and beyond.
  const left = Math.ceil((W / cell - w) / 2 - 0.02), top = Math.ceil((H / cell - h) / 2 - 0.02);
  const cols = Math.max(1, w + left * 2), rows = Math.max(1, h + top * 2);
  const word = new Uint8Array(cols * rows);
  lines.forEach((line, k) => {
    let c = left + ((w - widths[k]) >> 1);
    if (lines.length > 1) c = left; // several lines share a left edge
    for (const s of line) {
      s?.forEach((row, r) => row.forEach((v, i) => { word[(top + k * (tall + gap) + r) * cols + c + i] = v; }));
      c += (s ? s[0].length : blank) + space;
    }
  });

  // Last comes a cell that shows it is turned the wrong way, two thirds into the word.
  let last = -1, least = 1e9;
  word.forEach((v, k) => {
    if (!v) return;
    const c = k % cols - left, r = Math.floor(k / cols) - top;
    const off = Math.abs(c / w - 0.68) + Math.abs(r / h - 0.12) * 0.6 + (moduleKind(v) === MODULE_VOID ? 3 : v & 1 ? 1.5 : 0);
    if (off < least) { least = off; last = k; }
  });

  const tries = moduleTries(word, cols, { left, top, w, h }, last);

  const pick = (r: number, salt: number) => hash(r, o.seed, salt);
  const solo = Math.floor(rows / 2) | 1;
  const lane = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * (MODULE_LANES - 1) : 0);
  const order = Array.from({ length: rows }, (_, r) => r).sort((a, b) => Math.abs(a - rows * 0.42) - Math.abs(b - rows * 0.42));
  return {
    cell, x: (W - cols * cell) / 2, y: (H - rows * cell) / 2, cols, rows, word, last, tries,
    shunts: Array.from({ length: rows }, (_, r) => (r % 2 ? { unit: r === solo ? 0 : 1, by: 1 } : { unit: -1, by: 0 })),
    slides: Array.from({ length: rows }, (_, r) => ({ unit: lane(order.indexOf(r), rows), by: (r % 2 ? 1 : -1) * (cols + MODULE_LEAD + Math.ceil(cols * (0.75 - 0.3 * order.indexOf(r) / rows + 0.08 * pick(r, 1)))) })),
    drops: Array.from({ length: cols }, (_, c) => ({ unit: lane(c, cols) * 0.72 + pick(c, 2) * 1.4, by: (c % 2 ? 1 : -1) * (rows + 1 + Math.floor(pick(c, 4) * 3)) })),
    element: moduleElements(o, cols),
  };
}

const moduleMod = (a: number, n: number) => ((a % n) + n) % n;
/**
 * The pattern: one rule, told in different elements. i counts along a row's own strip.
 * 0 arches, 2 the same after its turn; 3 diagonal bands, where a cell may have to flip as well.
 */
export function modulePattern(p: ModulePlan, pose: 0 | 2 | 3, i: number, r: number): number {
  const kind = p.element(i);
  if (pose === 3) {
    const at = i + (p.shunts[r]?.by ?? 0) + r;
    return moduleCell(kind, moduleMod(at, 2) ? 1 : 3, moduleMod(Math.floor(at / 2), 2));
  }
  const arch = moduleCell(kind, moduleMod(i, 2) ? 0 : 3, kind ? moduleMod(r, 2) : moduleMod(i + r, 2));
  return pose ? moduleTurned(arch, moduleSpin(r)) : arch;
}
/** Neighbouring rows turn against each other, like wheels in mesh. */
export const moduleSpin = (r: number) => (moduleMod(r, 2) ? 1 : -1);

/** When the wave reaches a cell, 0..MODULE_STEPS - 1. The second wave comes from the other side. */
export function moduleStep(p: ModulePlan, order: ModuleOrder, wave: 0 | 1, c: number, r: number): number {
  const x = clamp((c + 0.5) / p.cols), y = clamp((r + 0.5) / p.rows), a = p.cols / (p.cols + p.rows);
  let d = order === 'diagonal' ? x * a + (wave ? 1 - y : y) * (1 - a)
    : order === 'across' ? x
      : order === 'rows' ? y
        : Math.hypot((x - 0.5) * a, (y - 0.5) * (1 - a)) * 2 / Math.hypot(a, 1 - a);
  // The front gathers, rushes across the middle and leaves the far corner for last.
  d = clamp(wave ? 1 - d : d);
  return (d * 0.35 + (0.5 - Math.sin(Math.asin(1 - 2 * d) / 3)) * 0.65) * (MODULE_STEPS - 1);
}

export function scoreModule(o: Pick<ModuleWish, 'bpm' | 'bounce' | 'cool'>): Score {
  const b = 60 / o.bpm, k = o.bounce, T = (n: number) => Math.round(n * b * 1000) / 1000;
  const lock = 9.75 + 0.5;
  const out = 15;
  const gone = T(out + 2.75) + 0.05;
  return {
    tracks: {
      shunt: {
        label: '推一格', unit: '格', count: 2, each: T(0.75),
        keys: [{ t: T(0.8), v: 0, e: [0.4, 0, 0.3, 1] }, { t: T(1.2), v: -0.3 * k, e: [0.62, 0, 0.24, 1] }, { t: T(1.62), v: 1 + 0.28 * k, e: [0.4, 0, 0.3, 1] }, { t: T(1.9), v: 1 }],
      },
      turn: {
        label: '轉向', unit: '×90°', count: MODULE_STEPS, each: T(1.95 / (MODULE_STEPS - 1)),
        keys: [{ t: T(2.85), v: 0, e: [0.62, 0, 0.3, 1] }, { t: T(3.22), v: 1 + 0.13 * k, e: [0.4, 0, 0.3, 1] }, { t: T(3.38), v: 1 }],
      },
      flip: {
        label: '翻面', count: MODULE_STEPS, each: T(1.4 / (MODULE_STEPS - 1)),
        keys: [{ t: T(5.6), v: 0, e: [0.5, 0, 0.55, 1] }, { t: T(6.05), v: 1 }],
      },
      slide: {
        label: '成字', count: MODULE_LANES, each: T(0.075),
        // Wound back by half a cell, neighbouring rows fit together again: a new pattern for the length of a breath.
        keys: [{ t: T(8.4), v: 0, e: [0.4, 0, 0.2, 1] }, { t: T(8.7), v: -k, e: 'linear' }, { t: T(9), v: -k, e: [0.55, 0, 0.56, 0.9] }, { t: T(9.75), v: 1, e: [0.1, 0.8, 0.5, 1] }, { t: T(9.87), v: 1 + 0.7 * k, e: [0.45, 0, 0.3, 1] }, { t: T(10.15), v: 1 }],
      },
      last: {
        label: '最後一格', unit: '×90°', count: 1,
        keys: [
          { t: T(lock + 0.75), v: -1, e: [0.5, 0, 0.2, 1] }, { t: T(lock + 1.05), v: 0.25 * k, e: [0.4, 0, 0.3, 1] }, { t: T(lock + 1.3), v: 0 },
        ],
      },
      try: {
        label: '試轉', unit: '×90°', count: MODULE_TRY_STEPS, each: T(0.5),
        keys: [
          { t: T(12), v: 0, e: [0.5, 0, 0.2, 1] }, { t: T(12.28), v: 1 + 0.2 * k, e: [0.4, 0, 0.3, 1] }, { t: T(12.42), v: 1, e: 'linear' },
          { t: T(12.7), v: 1, e: [0.5, 0, 0.2, 1] }, { t: T(12.96), v: -0.16 * k, e: [0.4, 0, 0.3, 1] }, { t: T(13.1), v: 0 },
        ],
      },
      drop: {
        label: '讀欄', count: MODULE_LANES, each: T(0.13),
        keys: [{ t: T(out), v: 0, e: [0.4, 0, 0.2, 1] }, { t: T(out + 0.34), v: -k, e: 'linear' }, { t: T(out + 0.52), v: -k, e: [0.55, 0, 0.56, 0.9] }, { t: T(out + 1.6), v: 1, e: [0.1, 0.8, 0.5, 1] }, { t: T(out + 1.7), v: 1 + 0.6 * k, e: [0.45, 0, 0.3, 1] }, { t: T(out + 1.95), v: 1 }],
      },
    },
    hold: T(lock + 1.7),
    end: Math.max(gone, T(out + 1.95 + 0.13 * (MODULE_LANES - 1)) + o.cool + 0.02),
    marks: [{ t: T(1.62), label: '推' }, { t: T(9.75 + 0.5), label: '到齊' }, { t: T(lock + 1.05), label: '轉正' }, { t: T(out + 0.34), label: '錯位' }],
  };
}
