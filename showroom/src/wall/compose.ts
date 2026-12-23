/**
 * Where every print hangs. A wall is a tree of rows and columns with weights; solving it is plain
 * arithmetic, so a hovered print can gain room and push its neighbours a little on every frame.
 */
export interface Rect { x: number; y: number; w: number; h: number }
type Leaf = readonly [id: string, weight: number];
interface Group { readonly dir: 'row' | 'col'; readonly weight: number; readonly kids: readonly Node[] }
type Node = Leaf | Group;

const row = (weight: number, ...kids: Node[]): Group => ({ dir: 'row', weight, kids });
const col = (weight: number, ...kids: Node[]): Group => ({ dir: 'col', weight, kids });
const isLeaf = (n: Node): n is Leaf => Array.isArray(n);

/** Hung by eye. The big ones carry the wall, the narrow ones keep it from becoming a grid. */
const wide = row(1,
  col(26, ['ambiform', 66], ['carry', 34]),
  col(43, ['bokeh', 52], row(48, ['mochi', 56], ['slitscan', 44])),
  col(31, ['stretch', 35], ['stitch', 35], ['redline', 30]));

/** Taller than the screen on purpose: eight prints squeezed into one tablet page would all be letterboxes. */
const tall = col(1,
  row(54, col(42, ['ambiform', 64], ['carry', 36]), col(58, ['bokeh', 56], ['redline', 44])),
  row(46, col(58, ['stitch', 45], ['mochi', 55]), col(42, ['stretch', 36], ['slitscan', 64])));

/** Height over width on a phone, where the wall is one column. */
const phone: Record<string, number> = {
  ambiform: 1.06, bokeh: 0.6, stitch: 0.86, stretch: 0.52, slitscan: 1.12, mochi: 0.78, carry: 0.46, redline: 0.74,
};

const prune = (n: Node, has: (id: string) => boolean): Node | null => {
  if (isLeaf(n)) return has(n[0]) ? n : null;
  const kids = n.kids.map((k) => prune(k, has)).filter((k) => k !== null);
  return kids.length ? { ...n, kids } : null;
};
const leaves = (n: Node): string[] => (isLeaf(n) ? [n[0]] : n.kids.flatMap(leaves));

export interface Wall {
  height: number;
  /** Rects of the whole print, caption included. `interest` 0..1 is how much room each one asks for. */
  solve(interest?: (id: string) => number): Map<string, Rect>;
}

export function compose(ids: string[], width: number, room: number, gap: number, strip: (id: string) => number): Wall {
  if (width < 640) {
    const out = new Map<string, Rect>();
    let y = 0;
    for (const [i, id] of ids.entries()) {
      const h = Math.round(width * (phone[id] ?? [0.8, 0.56, 1.05][i % 3])) + strip(id);
      out.set(id, { x: 0, y, w: width, h });
      y += h + gap;
    }
    return { height: y - gap, solve: () => out };
  }
  const landscape = width > 1180 || (width > 900 && width > room * 1.25);
  let tree = prune(landscape ? wide : tall, (id) => ids.includes(id)) as Group | null;
  const hung = new Set(tree ? leaves(tree) : []);
  const rest = ids.filter((id) => !hung.has(id));
  if (rest.length) {
    // Pieces nobody has hung by hand yet: alternating rows of two and three.
    const rows: Node[] = tree ? [{ ...tree, weight: 100 }] : [];
    for (let i = 0, k = 0; i < rest.length; k++) {
      const n = Math.min(rest.length - i, 2 + (k % 2));
      rows.push(row(40, ...rest.slice(i, i + n).map((id, j): Leaf => [id, [58, 42, 50][(j + k) % 3]])));
      i += n;
    }
    tree = col(1, ...rows);
  }
  const least = (landscape ? 640 : 1300) + Math.ceil(rest.length / 2) * 300;
  const height = Math.max(room, least);

  const solve = (interest: (id: string) => number = () => 0) => {
    const out = new Map<string, Rect>();
    const want = (n: Node): number => (isLeaf(n) ? interest(n[0]) : Math.max(...n.kids.map(want)));
    const place = (n: Node, r: Rect) => {
      if (isLeaf(n)) { out.set(n[0], r); return; }
      const weights = n.kids.map((k) => (isLeaf(k) ? k[1] : k.weight) * (1 + 0.3 * want(k)));
      const sum = weights.reduce((a, b) => a + b, 0);
      const free = (n.dir === 'row' ? r.w : r.h) - gap * (n.kids.length - 1);
      let at = n.dir === 'row' ? r.x : r.y;
      n.kids.forEach((k, i) => {
        const size = (free * weights[i]) / sum;
        place(k, n.dir === 'row' ? { x: at, y: r.y, w: size, h: r.h } : { x: r.x, y: at, w: r.w, h: size });
        at += size + gap;
      });
    };
    if (tree) place(tree, { x: 0, y: 0, w: width, h: height });
    return out;
  };
  return { height, solve };
}
