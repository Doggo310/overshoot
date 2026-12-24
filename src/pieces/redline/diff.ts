import { graphemes, isCjk } from '../../core';

/** What an editor would do about one difference. Ranges count graphemes, spaces left out. */
export interface RedlineEdit {
  kind: 'delete' | 'insert' | 'replace' | 'swap';
  /** Range in the first text; for a swap, the first of the two blocks. */
  b0: number;
  b1: number;
  /** Range in the second text (what gets written in). */
  a0: number;
  a1: number;
  /** Swap only: the second block, in the first text. Between b1 and c0 stands whatever stays put. */
  c0: number;
  c1: number;
}
export interface RedlineDiff {
  before: string[];
  after: string[];
  edits: RedlineEdit[];
  /** Where each grapheme of the first text ends up in the second; -1 = deleted. */
  to: Int32Array;
  /** The corrected text with its spaces, for writing words by hand. */
  spaced: boolean[];
}

interface RedlineToken { s: string; from: number; to: number; weight: number; wide: boolean }
interface RedlineChange { b0: number; b1: number; a0: number; a1: number; swap?: [number, number, number, number] }

const redlineWordy = /[\p{L}\p{N}\p{M}'’\-]/u;
export const redlineIsPunct = (s: string) => /^[\p{P}\p{S}]$/u.test(s);

/** Chinese is compared character by character, Latin word by word, punctuation on its own. */
function redlineTokens(chars: string[], gaps: boolean[]): RedlineToken[] {
  const out: RedlineToken[] = [];
  chars.forEach((ch, i) => {
    const last = out[out.length - 1];
    const wide = isCjk(ch);
    const wordy = !wide && redlineWordy.test(ch);
    if (wordy && last && !last.wide && !gaps[i] && redlineWordy.test(last.s)) {
      last.s += ch;
      last.to = i + 1;
      last.weight = Math.sqrt(last.to - last.from);
    } else out.push({ s: ch, from: i, to: i + 1, weight: wordy || (wide && !redlineIsPunct(ch)) ? 1 : 0.3, wide });
  });
  return out;
}

function redlineSplit(text: string): { chars: string[]; gaps: boolean[] } {
  const chars: string[] = [];
  const gaps: boolean[] = []; // a space stands before this grapheme
  let gap = false;
  for (const ch of graphemes(text)) {
    if (/^\s+$/.test(ch)) { gap = true; continue; }
    chars.push(ch);
    gaps.push(gap && ch !== '\n');
    gap = false;
  }
  return { chars, gaps };
}

/** Longest common subsequence that prefers unbroken runs, as changes between equal stretches. */
function redlineCompare(a: { s: string; weight: number }[], b: { s: string; weight: number }[]): RedlineChange[] {
  const n = a.length;
  const m = b.length;
  const W = m + 1;
  const hit = new Float64Array((n + 1) * W); // best score of a common run starting exactly here
  const best = new Float64Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const k = i * W + j;
      const d = k + W + 1;
      hit[k] = redlineAlike(a[i].s, b[j].s) ? a[i].weight + Math.max(best[d], hit[d] ? hit[d] + 0.35 : 0) : 0;
      best[k] = Math.max(hit[k], best[k + W], best[k + 1]);
    }
  }
  const out: RedlineChange[] = [];
  let i = 0;
  let j = 0;
  let open: RedlineChange | null = null;
  let run = false;
  while (i < n || j < m) {
    const k = i * W + j;
    if (i < n && j < m && hit[k] && (hit[k] >= best[k] || (run && hit[k] + 0.35 >= best[k]))) {
      open = null;
      run = true;
      i++;
      j++;
      continue;
    }
    run = false;
    if (!open) out.push((open = { b0: i, b1: i, a0: j, a1: j }));
    if (j >= m || (i < n && best[k + W] >= best[k + 1])) open.b1 = ++i;
    else open.a1 = ++j;
  }
  return out;
}

/** The same word, whatever its capitals: those are corrected by themselves. */
const redlineAlike = (x: string, y: string) => x === y || (x.length > 1 && x.toLowerCase() === y.toLowerCase());

const redlineSame = (a: { s: string }[], a0: number, a1: number, b: { s: string }[], b0: number, b1: number) => {
  if (a1 - a0 !== b1 - b0) return false;
  for (let k = 0; k < a1 - a0; k++) if (a[a0 + k].s !== b[b0 + k].s) return false;
  return a1 > a0;
};

/**
 * Two blocks that traded places: one curved line instead of two corrections.
 * Tries every stretch of up to three neighbouring changes, first as a clean trade (A m B → B m A),
 * then with something extra deleted or added next to it.
 */
function redlineSwaps(a: RedlineToken[], b: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const plain = (t: RedlineToken[], x: number, y: number) => t.slice(x, y).some((q) => q.weight >= 0.5);
  const find = (b0: number, b1: number, a0: number, a1: number): [number, number] | null => {
    const n = b1 - b0;
    if (n < 2 || n > 12 || a1 - a0 !== n) return null;
    for (let mid = 0; mid <= Math.min(5, n - 2); mid++) {
      for (let la = 1; la <= n - mid - 1; la++) {
        const lb = n - mid - la;
        if (la > 5 || lb > 5) continue;
        if (!redlineSame(a, b0, b0 + la, b, a1 - la, a1) || !redlineSame(a, b1 - lb, b1, b, a0, a0 + lb)) continue;
        if (mid && !redlineSame(a, b0 + la, b1 - lb, b, a0 + lb, a1 - la)) continue;
        if (plain(a, b0, b0 + la) && plain(a, b1 - lb, b1)) return [la, lb];
      }
    }
    return null;
  };
  for (const loose of [0, 4]) {
    for (let k = 0; k < list.length; k++) {
      for (let e = k; e < Math.min(list.length, k + 3); e++) {
        const w = { b0: list[k].b0, b1: list[e].b1, a0: list[k].a0, a1: list[e].a1 };
        if (list.slice(k, e + 1).some((c) => c.swap)) break;
        for (let extra = -loose; extra <= loose; extra++) {
          for (const front of extra ? [false, true] : [false]) {
            const d = Math.max(0, extra); // extra tokens deleted …
            const i = Math.max(0, -extra); // … or added
            const c = { b0: w.b0 + (front ? d : 0), b1: w.b1 - (front ? 0 : d), a0: w.a0 + (front ? i : 0), a1: w.a1 - (front ? 0 : i) };
            const hit = find(c.b0, c.b1, c.a0, c.a1);
            if (!hit) continue;
            const swap: RedlineChange = { ...c, swap: [c.b0, c.b0 + hit[0], c.b1 - hit[1], c.b1] };
            const rest: RedlineChange = front ? { b0: w.b0, b1: c.b0, a0: w.a0, a1: c.a0 } : { b0: c.b1, b1: w.b1, a0: c.a1, a1: w.a1 };
            const put = extra ? (front ? [rest, swap] : [swap, rest]) : [swap];
            return redlineSwaps(a, b, [...list.slice(0, k), ...put, ...list.slice(e + 1)]);
          }
        }
      }
    }
  }
  return list;
}

/** Nobody corrects 'A x B' one letter at a time: absorb a lone survivor between two rewrites. */
function redlineMerge(a: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const out: RedlineChange[] = [];
  const bulk = (c: RedlineChange) => Math.max(c.b1 - c.b0, c.a1 - c.a0);
  for (const c of list) {
    const p = out[out.length - 1];
    if (p && !p.swap && !c.swap) {
      const kept = a.slice(p.b1, c.b0);
      const weight = kept.reduce((w, t) => w + t.weight, 0);
      const heavy = Math.min(bulk(p), bulk(c));
      const both = p.b1 > p.b0 && p.a1 > p.a0 && c.b1 > c.b0 && c.a1 > c.a0;
      if (weight <= 0.3 ? both : kept[0].wide ? kept.length === 1 && heavy >= 2 : kept.length === 1 && weight < 1.8 && heavy >= 2 && both) {
        p.b1 = c.b1;
        p.a1 = c.a1;
        continue;
      }
    }
    out.push({ ...c });
  }
  return out;
}

/** One word for another, nearly the same: fix the letters, not the word. Null when they are too far apart. */
function redlineTypo(p: RedlineToken, q: RedlineToken): RedlineChange | null {
  if (p.wide || q.wide || p.to - p.from <= 3 || q.to - q.from <= 3) return null;
  const letters = (s: string) => graphemes(s).map((c, k) => ({ s: c, weight: 1, from: k, to: k + 1, wide: false }));
  const la = letters(p.s), lb = letters(q.s);
  const inner = redlineSwaps(la, lb, redlineCompare(la, lb));
  const cost = inner.reduce((n, e) => n + (e.swap ? 1 : Math.max(e.b1 - e.b0, e.a1 - e.a0)), 0);
  return inner.length === 1 && cost <= 2 && cost / la.length <= 0.34 ? inner[0] : null;
}

/** An editor corrects a sentence, not a chapter: more than this is cut off. */
export const REDLINE_MAX = 120;
export const redlineCrop = (s: string, max: number) => (s.length <= max ? s : graphemes(s).slice(0, max).join(''));

const redlineMemo: { key: string; diff: RedlineDiff | null } = { key: '', diff: null };

/** Compare two texts the way a copy editor would mark them. */
export function redlineDiff(from: string, into: string): RedlineDiff {
  const key = `${from}\u0000${into}`;
  if (redlineMemo.diff && redlineMemo.key === key) return redlineMemo.diff;
  const x = redlineSplit(redlineCrop(from, REDLINE_MAX));
  const y = redlineSplit(redlineCrop(into, REDLINE_MAX));
  const a = redlineTokens(x.chars, x.gaps);
  const b = redlineTokens(y.chars, y.gaps);
  const list = redlineMerge(a, redlineSwaps(a, b, redlineCompare(a, b)));
  // A misspelt word at the end of a longer change is a correction of its own.
  for (let k = list.length - 1; k >= 0; k--) {
    const c = list[k];
    if (c.swap || c.b1 === c.b0 || c.a1 === c.a0 || (c.b1 - c.b0 === 1 && c.a1 - c.a0 === 1) || !redlineTypo(a[c.b1 - 1], b[c.a1 - 1])) continue;
    list.splice(k, 1, { b0: c.b0, b1: c.b1 - 1, a0: c.a0, a1: c.a1 - 1 }, { b0: c.b1 - 1, b1: c.b1, a0: c.a1 - 1, a1: c.a1 });
  }
  // Of a word set twice, strike the first: the second stands where it belongs already.
  list.forEach((c, k) => {
    if (c.swap || c.a1 > c.a0) return;
    const least = k ? list[k - 1].b1 : 0;
    while (c.b0 > least && a[c.b0 - 1].s === a[c.b1 - 1].s) { c.b0--; c.b1--; c.a0--; c.a1--; }
  });

  const to = new Int32Array(x.chars.length).fill(-1);
  const edits: RedlineEdit[] = [];
  const pair = (b0: number, b1: number, a0: number) => { for (let k = b0; k < b1; k++) to[k] = a0 + k - b0; };
  const startA = (k: number) => (k < a.length ? a[k].from : x.chars.length);
  const startB = (k: number) => (k < b.length ? b[k].from : y.chars.length);
  const add = (b0: number, b1: number, a0: number, a1: number, swap?: [number, number, number, number]) => {
    if (swap) {
      const [p0, p1, q0, q1] = swap;
      const lq = q1 - q0;
      const mid = q0 - p1;
      pair(q0, q1, a0);
      pair(p1, q0, a0 + lq);
      pair(p0, p1, a0 + lq + mid);
      edits.push({ kind: 'swap', b0: p0, b1: p1, a0, a1, c0: q0, c1: q1 });
      return;
    }
    edits.push({ kind: b0 === b1 ? 'insert' : a0 === a1 ? 'delete' : 'replace', b0, b1, a0, a1, c0: 0, c1: 0 });
  };

  let ib = 0;
  let ia = 0;
  for (const c of [...list, { b0: a.length, b1: a.length, a0: b.length, a1: b.length } as RedlineChange]) {
    // The equal stretch before it. Letters that differ in their capitals only are corrected one by one.
    for (; ib < c.b0; ib++, ia++) {
      for (let k = 0; k < a[ib].to - a[ib].from; k++) {
        const p = a[ib].from + k, q = b[ia].from + k;
        if (x.chars[p] === y.chars[q]) to[p] = q;
        else add(p, p + 1, q, q + 1);
      }
    }
    ib = c.b1;
    ia = c.a1;
    if (c.b0 === c.b1 && c.a0 === c.a1) continue;
    if (c.swap) { add(startA(c.b0), startA(c.b1), startB(c.a0), startB(c.a1), c.swap.map(startA) as [number, number, number, number]); continue; }
    const p = a[c.b0], q = b[c.a0];
    const e = c.b1 - c.b0 === 1 && c.a1 - c.a0 === 1 ? redlineTypo(p, q) : null;
    if (e) {
      pair(p.from, p.from + e.b0, q.from);
      pair(p.from + e.b1, p.to, q.from + e.a1);
      add(p.from + e.b0, p.from + e.b1, q.from + e.a0, q.from + e.a1, e.swap?.map((v) => v + p.from) as [number, number, number, number] | undefined);
      continue;
    }
    add(startA(c.b0), startA(c.b1), startB(c.a0), startB(c.a1));
  }
  const diff = { before: x.chars, after: y.chars, edits, to, spaced: y.gaps };
  redlineMemo.key = key;
  redlineMemo.diff = diff;
  return diff;
}
