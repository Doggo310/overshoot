import type { Attribute } from '../../core';

/**
 * The hall is a ring of identical bays seen from its middle: raw concrete, daylight falling down the walls from a slot
 * in the roof. A picture hangs under every rib, where two bays meet; every second bay is mirrored, so the picture on
 * its left is always the first one. All lengths are in half picture heights.
 */
export interface WhipPlan {
  aspect: number;
  /** Radians between pictures. */
  pitch: number;
  /** From the operator's shoulder to a picture. */
  radius: number;
  /** Half the clear width between two pictures, as seen at their distance. */
  gap: number;
  wall: number;
  /** The smaller print leaning on the wall: x, z of its foot, half width, height. */
  extra: readonly [number, number, number, number];
  /** The steel column: x, z, its turn, half of its width. */
  steel: readonly [number, number, number, number];
  /** A bench: x, z, half width, half depth. */
  seat: readonly [number, number, number, number];
  door: { x: number; half: number; top: number };
  /** Where the roof opens: the slot along the wall and the lantern over the middle. */
  slot: number;
  lantern: number;
}
export const WHIP_FLOOR = -1.24;
export const WHIP_ROOF = 3.1;
/** Kinds of surface, as the shader knows them. */
const WHIP_KIND = { floor: 1, roof: 2, wall: 3, dark: 4, metal: 5, room: 6, paint: 7, sky: 8, blind: 9 } as const;
/** World units that one repeat of the concrete covers. */
const WHIP_TILE = 4.8;

export function whipPlan(aspect: number, pitch: number, radius: number, halfX: number): WhipPlan {
  const gap = radius * Math.max(0.12, Math.sin(Math.max(0.05, pitch / 2 - halfX)));
  const wall = radius * 1.3 + 0.6;
  return {
    aspect, pitch, radius, gap, wall, slot: 1.15, lantern: Math.min(2.7, wall * 0.25),
    extra: [-gap * 0.62, wall - 0.5, Math.min(0.95, gap * 0.3), Math.min(2.1, gap * 0.3 * 2.5)],
    steel: [gap * 0.13, radius * 0.64, 0.62, Math.min(0.3, gap * 0.15)],
    seat: [gap * 0.5, radius * 0.86, Math.min(0.62, gap * 0.26), 0.15],
    door: { x: gap * 0.86, half: Math.min(0.46, gap * 0.2), top: 0.36 },
  };
}

type WhipPoint = readonly [number, number, number];
const whipMix = (a: WhipPoint, b: WhipPoint, k: number): WhipPoint => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Every surface owns a rectangle of one small light map; this deals them out, row by row. */
const WHIP_MAP_W = 256;
class WhipAtlas {
  x = 0;
  y = 0;
  row = 0;
  pos: number[] = [];
  normal: number[] = [];
  spot: number[] = [];
  take(w: number, h: number) {
    if (this.x + w > WHIP_MAP_W) { this.x = 0; this.y += this.row; this.row = 0; }
    const r = { x: this.x, y: this.y, w, h };
    this.x += w;
    this.row = Math.max(this.row, h);
    return r;
  }
  /** Light the parallelogram a, a + (b - a), a + (d - a) into a rectangle whose outermost texel centres lie on its edges. */
  light(r: { x: number; y: number; w: number; h: number }, a: WhipPoint, b: WhipPoint, d: WhipPoint, n: WhipPoint) {
    const pu = 0.5 / (r.w - 1), pv = 0.5 / (r.h - 1);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const s = u ? 1 + pu : -pu, t = v ? 1 + pv : -pv;
      this.pos.push(...[0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * s + (d[i] - a[i]) * t));
      this.normal.push(...n);
      this.spot.push(r.x + u * r.w, r.y + v * r.h);
    }
  }
}

class WhipMesh {
  pos: number[] = [];
  data: number[] = []; // u, v of the concrete, kind
  lit: number[] = [];  // place in the light map, texels
  readonly atlas: WhipAtlas;
  /** From the coordinates of this mesh to those of the bay. */
  readonly place: (p: WhipPoint) => WhipPoint;
  constructor(atlas: WhipAtlas, place: (p: WhipPoint) => WhipPoint = (p) => p) {
    this.atlas = atlas;
    this.place = place;
  }
  /** `behind` is a point on the solid side. `fine` is texels of light per unit. */
  quad(a: WhipPoint, b: WhipPoint, c: WhipPoint, d: WhipPoint, kind: number, uv: readonly number[], behind: WhipPoint, fine = 4) {
    const long = (p: WhipPoint, q: WhipPoint) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const size = (l: number) => Math.min(96, Math.max(3, Math.round(l * fine) + 1));
    const r = this.atlas.take(size(long(a, b)), size(long(a, d)));
    this.atlas.light(r, this.place(a), this.place(b), this.place(d), this.facing(a, b, d, behind));
    const L = r.x + 0.5, R = r.x + r.w - 0.5, B = r.y + 0.5, T = r.y + r.h - 0.5;
    this.piece([a, b, c, d], kind, uv, [L, B, R, B, R, T, L, T]);
    return r;
  }
  facing(a: WhipPoint, b: WhipPoint, d: WhipPoint, behind: WhipPoint): WhipPoint {
    const [A, B, D, S] = [a, b, d, behind].map(this.place);
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const away = n[0] * (A[0] - S[0]) + n[1] * (A[1] - S[1]) + n[2] * (A[2] - S[2]);
    const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (away < 0 ? -1 : 1);
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  piece(at: readonly WhipPoint[], kind: number, uv: readonly number[], lit: readonly number[]) {
    for (const q of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...at[q]);
      this.data.push(uv[q * 2], uv[q * 2 + 1], kind);
      this.lit.push(lit[q * 2] / WHIP_MAP_W, lit[q * 2 + 1]);
    }
  }
  /** An upright box at (x, z), turned by `turn`, from `front` nearer to `back` farther than that line. */
  box(x: number, z: number, turn: number, hw: number, y0: number, y1: number, front: number, back: number, kind: number, faces = 'flrtb', fine = 4) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const at = (u: number, y: number, d: number): WhipPoint => [x + u * c + d * s, y, z - u * s + d * c];
    const f = -front, b = back, mid = at(0, (y0 + y1) / 2, (b + f) / 2);
    const T = WHIP_TILE, H = T / 2;
    const side = (p: number, q: number) => [p / T, y0 / H, q / T, y0 / H, q / T, y1 / H, p / T, y1 / H];
    const flat = [-hw / T, f / H, hw / T, f / H, hw / T, b / H, -hw / T, b / H];
    if (faces.includes('f')) this.quad(at(-hw, y0, f), at(hw, y0, f), at(hw, y1, f), at(-hw, y1, f), kind, side(-hw, hw), mid, fine);
    if (faces.includes('l')) this.quad(at(-hw, y0, b), at(-hw, y0, f), at(-hw, y1, f), at(-hw, y1, b), kind, side(b, f), mid, fine);
    if (faces.includes('r')) this.quad(at(hw, y0, f), at(hw, y0, b), at(hw, y1, b), at(hw, y1, f), kind, side(f, b), mid, fine);
    if (faces.includes('t')) this.quad(at(-hw, y1, f), at(hw, y1, f), at(hw, y1, b), at(-hw, y1, b), kind, flat, mid, fine);
    if (faces.includes('b')) this.quad(at(-hw, y0, f), at(hw, y0, f), at(hw, y0, b), at(-hw, y0, b), kind, flat, mid, fine);
  }
  attributes(rows: number): Record<string, Attribute> {
    return {
      pos: { size: 3, data: new Float32Array(this.pos) },
      data: { size: 3, data: new Float32Array(this.data) },
      lit: { size: 2, data: Float32Array.from(this.lit, (v, i) => (i % 2 ? v / rows : v)) },
    };
  }
}
export const whipSlots = ['pos', 'data', 'lit'] as const;
export const whipBakeSlots = ['pos', 'normal', 'spot'] as const;

/** A flat print with its edge. `data` runs -1..1 over the printed area and a little past the edge, so the shader can soften it. */
export const WHIP_RIM = 0.02;
const WHIP_PAST = 0.06;

/** What blocks light, as upright boxes: x, z, turn, half width, near, far, foot, head; 1 where it is painted. */
type WhipBlock = readonly [number, number, number, number, number, number, number, number, number];
export const WHIP_BLOCKS = 13;

export function whipHall(p: WhipPlan) {
  const { aspect, pitch, radius, wall: W, slot, lantern } = p;
  const h = pitch / 2, t = Math.tan(h), e = W * t;
  const atlas = new WhipAtlas();
  const blocks: WhipBlock[] = [];

  /* ---- one bay ---- */
  const m = new WhipMesh(atlas);
  const F = WHIP_FLOOR, R = WHIP_ROOF, T = WHIP_TILE, H = T / 2;
  // Floor and roof: the slice of the ring that belongs to this bay, over a rectangle of light.
  for (const [y, z0, z1, kind, scale, fine] of [[F, 0.3, W, WHIP_KIND.floor, 1.7, 96], [R, lantern * 0.8, W - slot, WHIP_KIND.roof, 1, 72]] as const) {
    const rect = atlas.take(fine, Math.round(fine * 0.72));
    atlas.light(rect, [-e, y, 0], [e, y, 0], [-e, y, W], [0, y < 0 ? 1 : -1, 0]);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
      const at = [[-a * t, a], [a * t, a], [b * t, b], [-b * t, b]] as const;
      m.piece(at.map(([x, z]) => [x, y, z] as const), kind, at.flatMap(([x, z]) => [x / T / scale, z / H / scale]),
        at.flatMap(([x, z]) => [rect.x + 0.5 + (x / e * 0.5 + 0.5) * (rect.w - 1), rect.y + 0.5 + (z / W) * (rect.h - 1)]));
    }
  }
  // The wall, one light map around a doorway. It goes on behind the slot, up into the light well.
  const { x, half, top } = p.door, l = x - half, r = x + half, up = R + 0.5;
  {
    const rect = atlas.take(96, 48);
    atlas.light(rect, [-e, F, W], [e, F, W], [-e, up, W], [0, 0, -1]);
    for (const [x0, y0, x1, y1] of [[-e, F, l, up], [r, F, e, up], [l, top, r, up]]) {
      const at = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const;
      m.piece(at.map(([X, Y]) => [X, Y, W] as const), WHIP_KIND.wall, at.flatMap(([X, Y]) => [X / T, (Y - F) / H]),
        at.flatMap(([X, Y]) => [rect.x + 0.5 + (X / e * 0.5 + 0.5) * (rect.w - 1), rect.y + 0.5 + ((Y - F) / (up - F)) * (rect.h - 1)]));
    }
  }
  const none = [0, 0, 0, 0, 0, 0, 0, 0];
  m.piece([[-e, up, W], [e, up, W], [e - slot * t, up, W - slot], [slot * t - e, up, W - slot]], WHIP_KIND.sky, [0, 1, 0, 1, 0, 0, 0, 0], none);
  // The next room is lit by its own roof; the shader knows that light by height alone.
  const deep = W + 2.6, far = half + 1.8;
  const room = (a: WhipPoint, b: WhipPoint, c: WhipPoint, d: WhipPoint, shade: number) => m.piece([a, b, c, d], WHIP_KIND.room, [a, b, c, d].flatMap((q) => [shade, q[1]]), none);
  room([x - far, F, deep], [x + far, F, deep], [x + far, 1.6, deep], [x - far, 1.6, deep], 1);
  room([x - far, F, W], [x + far, F, W], [x + far, F, deep], [x - far, F, deep], 0.42);
  for (const s of [-1, 1]) {
    room([x + s * half, F, W], [x + s * half, F, W + 0.3], [x + s * half, top, W + 0.3], [x + s * half, top, W], s < 0 ? 0.5 : 0.75);
    room([x + s * far, F, W], [x + s * far, F, deep], [x + s * far, 1.6, deep], [x + s * far, 1.6, W], 0.8);
  }
  room([l, top, W], [r, top, W], [r, top, W + 0.3], [l, top, W + 0.3], 0.2);
  // Beams across the bay; half a rib on either side, on its pilaster.
  for (const k of [0.4, 0.62, 0.84]) {
    const z = (W - slot) * k;
    m.box(0, z, 0, z * t, R - 0.42, R + 0.01, 0.13, 0.13, WHIP_KIND.roof, 'fb', 3);
    blocks.push([0, z, 0, z * t, 0.13, 0.13, R - 0.42, R, 0]);
  }
  for (const s of [-1, 1]) {
    const z = (W - 1) / 2 + 1, a = h * s;
    m.box(Math.sin(a) * z / Math.cos(h), Math.cos(a) * z / Math.cos(h), a, 0.17, R - 0.6, up, (W - 1) / 2 / Math.cos(h), (W - 1) / 2 / Math.cos(h), WHIP_KIND.roof, 'flrb', 3);
    blocks.push([Math.sin(a) * z / Math.cos(h), Math.cos(a) * z / Math.cos(h), a, 0.17, (W - 1) / 2 / Math.cos(h), (W - 1) / 2 / Math.cos(h), R - 0.6, R + 0.5, 0]);
    const q = W / Math.cos(h) - 0.2;
    m.box(Math.sin(a) * q, Math.cos(a) * q, a, 0.3, F, R, 0.2, 0.2, WHIP_KIND.wall, 'flr', 4);
  }
  // The column: an H section, painted. The one thing in the room that is.
  const [cx, cz, turn, cw] = p.steel, cs = Math.cos(turn), sn = Math.sin(turn);
  for (const s of [-1, 1]) {
    const X = cx + sn * cw * 0.9 * s, Z = cz + cs * cw * 0.9 * s;
    m.box(X, Z, turn, cw, F, R, 0.018, 0.018, WHIP_KIND.paint, 'flr', 5);
    blocks.push([X, Z, turn, cw, 0.018, 0.018, F, R, 1]);
  }
  m.box(cx, cz, turn, 0.014, F, R, cw * 0.88, cw * 0.88, WHIP_KIND.paint, 'lr', 5);
  blocks.push([cx, cz, turn, 0.014, cw * 0.88, cw * 0.88, F, R, 1]);
  m.box(cx, cz, turn, cw * 1.35, F, F + 0.03, cw * 1.35, cw * 1.35, WHIP_KIND.paint, 'flrt', 5);
  // A bench, for scale.
  const [bx, bz, bw, bd] = p.seat;
  m.box(bx, bz, 0, bw, F + 0.2, F + 0.3, bd, bd, WHIP_KIND.dark, 'flrtb', 6);
  for (const k of [-0.78, 0.78]) m.box(bx + bw * k, bz, 0, 0.03, F, F + 0.2, bd * 0.8, bd * 0.8, WHIP_KIND.dark, 'flr', 6);
  blocks.push([bx, bz, 0, bw, bd, bd, F + 0.14, F + 0.3, 0]);

  /* ---- prints ---- */
  const prints = new WhipMesh(atlas);
  /** Corners of the printed area; what is drawn reaches a little past them. */
  const sheet = (mesh: WhipMesh, a: WhipPoint, b: WhipPoint, d: WhipPoint, hw: number, hh: number, behind: WhipPoint) => {
    const at = (u: number, v: number): WhipPoint => { const q = whipMix(a, b, u); return [q[0] + (d[0] - a[0]) * v, q[1] + (d[1] - a[1]) * v, q[2] + (d[2] - a[2]) * v]; };
    const pu = WHIP_PAST / hw / 2, pv = WHIP_PAST / hh / 2;
    const rect = atlas.take(24, 16);
    atlas.light(rect, mesh.place(a), mesh.place(b), mesh.place(d), mesh.facing(a, b, d, behind));
    const lit = (u: number, v: number) => [rect.x + 0.5 + Math.min(1, Math.max(0, u)) * (rect.w - 1), rect.y + 0.5 + Math.min(1, Math.max(0, v)) * (rect.h - 1)];
    const [u0, u1, v0, v1] = [-pu, 1 + pu, -pv, 1 + pv];
    mesh.piece([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], 0, [u0, v0, u1, v0, u1, v1, u0, v1], [lit(u0, v0), lit(u1, v0), lit(u1, v1), lit(u0, v1)].flat());
  };
  const [ex, ez, ew, eh] = p.extra, foot = F + 0.05, lean = 0.13 * eh;
  sheet(prints, [ex - ew, foot, ez], [ex + ew, foot, ez], [ex - ew, foot + eh, ez + lean], ew, eh / 2, [ex, foot, ez + 5]);
  // Its back and sides, and the two blocks it stands on.
  for (const s of [-1, 1]) {
    const X = ex + (ew + WHIP_RIM) * s;
    m.quad([X, foot, ez], [X, foot, ez + 0.06], [X, foot + eh, ez + lean + 0.06], [X, foot + eh, ez + lean], WHIP_KIND.metal, none, [ex, 0, ez], 4);
    m.box(ex + ew * 0.7 * s, ez + 0.05, 0, 0.07, F, foot - 0.01, 0.09, 0.09, WHIP_KIND.dark, 'flrt', 6);
  }
  blocks.push([ex, ez + lean * 0.6, 0, ew, 0.05, 0.05, foot, foot + eh, 0]);

  /* ---- the picture under a rib, drawn facing the middle and turned into place ---- */
  const cos = Math.cos(h), sin = Math.sin(h);
  const box = new WhipMesh(atlas, ([X, Y, Z]) => [X * cos + Z * sin, Y, -X * sin + Z * cos]);
  const w = aspect, rim = WHIP_RIM;
  for (const s of [-1, 1]) {
    box.box(w * 0.72 * s, radius + 0.06, 0, 0.011, 1, R - 0.55, 0.011, 0.011, WHIP_KIND.dark, 'flr', 2);
    blocks.push([sin * radius * s, cos * radius, h * s, w + rim, 0, 0.1, -1 - rim, 1 + rim, 0]);
  }
  box.box(0, radius, 0, w + rim, -1 - rim, 1 + rim, -0.002, 0.1, WHIP_KIND.metal, 'lrtb', 3);
  box.piece([[-w, -1, radius + 0.002], [w, -1, radius + 0.002], [w, 1, radius + 0.002], [-w, 1, radius + 0.002]], WHIP_KIND.blind, none, none);
  const front = new WhipMesh(atlas, box.place);
  sheet(front, [-w, -1, radius], [w, -1, radius], [-w, 1, radius], w, 1, [0, 0, radius + 5]);

  const rows = atlas.y + atlas.row;
  return {
    bay: m.attributes(rows), box: box.attributes(rows), front: front.attributes(rows), leaning: prints.attributes(rows),
    map: { width: WHIP_MAP_W, height: rows },
    bake: {
      pos: { size: 3, data: new Float32Array(atlas.pos) }, normal: { size: 3, data: new Float32Array(atlas.normal) },
      spot: { size: 2, data: Float32Array.from(atlas.spot, (v, i) => (v / (i % 2 ? rows : WHIP_MAP_W)) * 2 - 1) },
    } satisfies Record<string, Attribute>,
    blocks,
  };
}
