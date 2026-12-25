/**
 * Where every print hangs. A wall is a tree of rows and columns with weights; solving it is plain
 * arithmetic, so a hovered print can gain room and push its neighbours a little on every frame.
 */
export interface Rect { x: number; y: number; w: number; h: number }
type Leaf = readonly [id: string, weight: number];
interface Group { readonly dir: 'row' | 'col'; readonly weight: number; readonly kids: readonly Node[] }
type Node = Leaf | Group;

interface Hanging { opener: string; wide: Group; tall: Group }

const row = (weight: number, ...kids: Node[]): Group => ({ dir: 'row', weight, kids });
const col = (weight: number, ...kids: Node[]): Group => ({ dir: 'col', weight, kids });
/** A place left empty on purpose. */
const VOID = '';
const isLeaf = (n: Node): n is Leaf => Array.isArray(n);

/** Hung by eye, once per category: one picture opens across both edges of the window, the rest change size and side so that no two rows rhyme. */
const type: Hanging = { opener: 'ambiform', wide: col(1,
  ['ambiform', 24],
  row(24, ['stretch', 40], ['carry', 60]),
  row(27, ['bokeh', 66], ['slitscan', 34]),
  row(38, col(40, ['press', 48], ['redline', 52]), ['stitch', 60])), tall: col(1,
  ['ambiform', 24],
  row(22, ['stretch', 42], ['carry', 58]),
  ['bokeh', 20],
  row(22, ['slitscan', 38], ['press', 62]),
  row(22, ['stitch', 58], ['redline', 42])) };

const transitions: Hanging = { opener: 'whip', wide: col(1,
  ['whip', 25],
  row(26, ['burn', 60], ['tear', 40]),
  row(24, ['leaf', 41], ['yank', 59]),
  row(37, col(62, ['shatter', 54], ['miura', 46]), ['halftone', 38])), tall: col(1,
  ['whip', 20],
  row(22, ['burn', 56], ['tear', 44]),
  ['yank', 20],
  row(22, ['leaf', 44], ['shatter', 56]),
  row(24, ['miura', 58], ['halftone', 42])) };

const light: Hanging = { opener: 'sequin', wide: col(1,
  ['sequin', 24],
  row(28, ['mirror', 57], ['polar', 43]),
  row(23, ['litho', 42], ['ferro', 58]),
  row(37, ['caustic', 39], col(61, ['vacuum', 55], ['grain', 45]))), tall: col(1,
  ['sequin', 20],
  row(23, ['mirror', 55], ['polar', 45]),
  ['ferro', 19],
  row(22, ['litho', 52], ['caustic', 48]),
  ['grain', 18],
  ['vacuum', 22]) };

const physics: Hanging = { opener: 'tilt', wide: col(1,
  ['tilt', 24],
  row(28, ['rope', 57], ['domino', 43]),
  row(23, ['hum', 42], ['swarm', 58]),
  row(37, ['hang', 39], col(61, ['ink', 55], ['sag', 45]))), tall: col(1,
  ['tilt', 20],
  row(23, ['rope', 55], ['domino', 45]),
  ['swarm', 19],
  row(22, ['hum', 52], ['hang', 48]),
  ['sag', 18],
  ['ink', 22]) };

const graphics: Hanging = { opener: 'module', wide: col(1,
  ['module', 24],
  row(28, ['ring', 43], ['construct', 57]),
  row(23, ['tally', 58], ['strata', 42]),
  row(37, col(61, ['barrier', 55], ['nest', 45]), ['plot', 39])), tall: col(1,
  ['module', 20],
  row(23, ['ring', 45], ['construct', 55]),
  ['tally', 22],
  row(22, ['strata', 48], ['plot', 52]),
  ['nest', 18],
  ['barrier', 20]) };
const hangings = [type, transitions, light, physics, graphics];

/** Height over width on a phone, where the wall is one column. */
const phone: Record<string, number> = {
  ambiform: 0.74, bokeh: 0.72, stitch: 0.8, stretch: 1.14, slitscan: 0.72, press: 1, carry: 0.72, redline: 0.72,
  whip: 0.72, burn: 0.8, tear: 1, yank: 0.8, leaf: 0.8, shatter: 0.9, miura: 0.8, halftone: 1.1,
  sequin: 0.8, mirror: 0.8, polar: 1, ferro: 0.8, litho: 0.8, vacuum: 0.72, grain: 0.72, caustic: 1,
  tilt: 0.8, rope: 0.8, domino: 1, hum: 0.8, swarm: 0.8, hang: 1, ink: 0.72, sag: 0.72,
  module: 0.72, ring: 1, construct: 0.8, tally: 0.8, strata: 0.8, barrier: 0.72, nest: 0.72, plot: 1,
};

const prune = (n: Node, has: (id: string) => boolean): Node | null => {
  if (isLeaf(n)) return n[0] === VOID || has(n[0]) ? n : null;
  const kids = n.kids.map((k) => prune(k, has)).filter((k) => k !== null);
  return kids.some((k) => !isLeaf(k) || k[0] !== VOID) ? { ...n, kids } : null;
};
const leaves = (n: Node): string[] => (isLeaf(n) ? [n[0]] : n.kids.flatMap(leaves));

export interface Wall {
  height: number;
  /** Rects of the whole print, caption included. `interest` 0..1 is how much room each one asks for. */
  solve(interest?: (id: string) => number): Map<string, Rect>;
}

export function compose(ids: string[], width: number, room: number, gap: number, margin: number, strip: (id: string) => number): Wall {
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
  const plan = hangings.find((x) => leaves(x.wide).some((id) => ids.includes(id)));
  let tree = plan && prune(landscape ? plan.wide : plan.tall, (id) => ids.includes(id)) as Group | null | undefined;
  // A wall with rows missing is shorter by those rows, not stretched.
  const share = tree ? tree.kids.reduce((n, k) => n + (isLeaf(k) ? k[1] : k.weight), 0) / 100 : 0;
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
  const least = width * (landscape ? 1.84 : 2.35) * share + Math.ceil(rest.length / 2) * 420;
  const height = Math.max(room, least);

  const solve = (interest: (id: string) => number = () => 0) => {
    const out = new Map<string, Rect>();
    const want = (n: Node): number => (isLeaf(n) ? (n[0] === VOID ? 0 : interest(n[0])) : Math.max(...n.kids.map(want)));
    const place = (n: Node, r: Rect) => {
      if (isLeaf(n)) { if (n[0] !== VOID) out.set(n[0], n[0] === plan?.opener ? { ...r, x: -margin, w: width + margin * 2 } : r); return; }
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
