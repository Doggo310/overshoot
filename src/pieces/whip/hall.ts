import type { Attribute } from '../../core';

/**
 * The hall is a ring of identical bays seen from its middle. A picture hangs where two bays meet; every second bay
 * is mirrored, so the picture on its left is always the first one. All lengths are in half picture heights.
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
  /** The light box between the pictures: x, y, z, its turn, half width, half height. */
  extra: readonly number[];
  /** The red tubes: x, z of the group, then for each tube its offset, foot and head. */
  tubes: { x: number; z: number; each: readonly (readonly [number, number, number])[] };
  /** A bench: x, z, half width, half depth. */
  seat: readonly [number, number, number, number];
  door: { x: number; half: number; top: number };
}
export const WHIP_FLOOR = -1.24;
export const WHIP_ROOF = 2.5;
/** Kinds of surface, as the shader knows them. */
const WHIP_KIND = { floor: 1, roof: 2, wall: 3, steel: 4, extra: 5, room: 6, tube: 7, picture: 8 } as const;

export function whipPlan(aspect: number, pitch: number, radius: number, halfX: number): WhipPlan {
  const gap = radius * Math.max(0.12, Math.sin(Math.max(0.05, pitch / 2 - halfX)));
  const wall = radius * 1.32 + 0.6;
  const s = Math.min(1, gap / 2);
  return {
    aspect, pitch, radius, gap, wall,
    extra: [-gap * 0.5, -0.16, radius * 1.1, -0.42, Math.min(0.95, gap * 0.36), 0.78],
    tubes: { x: gap * 0.16, z: radius * 0.8, each: [[0, WHIP_FLOOR + 0.02, 0.98], [0.17 * s + 0.05, WHIP_FLOOR + 0.02, 0.42], [0.34 * s + 0.1, WHIP_FLOOR + 0.02, -0.2]] },
    seat: [-gap * 0.62, radius * 0.66, Math.min(0.62, gap * 0.3), 0.13],
    door: { x: gap * 1.02, half: Math.min(0.42, gap * 0.2), top: 0.62 },
  };
}

type WhipPoint = readonly [number, number, number];
class WhipMesh {
  pos: number[] = [];
  normal: number[] = [];
  data: number[] = []; // u, v, kind
  quad(a: WhipPoint, b: WhipPoint, c: WhipPoint, d: WhipPoint, kind: number, uv: readonly number[] = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    [a, b, c, a, c, d].forEach((p, i) => {
      const q = [0, 1, 2, 0, 2, 3][i];
      this.pos.push(...p);
      this.normal.push(n[0] / l, n[1] / l, n[2] / l);
      this.data.push(uv[q * 2], uv[q * 2 + 1], kind);
    });
  }
  /** An upright box standing at (x, z), turned by `turn`; without its front when that shows something else. */
  box(x: number, z: number, turn: number, hw: number, y0: number, y1: number, front: number, back: number, kind: number, open = false) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const at = (u: number, y: number, d: number): WhipPoint => [x + u * c + d * s, y, z - u * s + d * c];
    const f = -front, b = back;
    if (!open) this.quad(at(-hw, y0, f), at(hw, y0, f), at(hw, y1, f), at(-hw, y1, f), kind);
    this.quad(at(-hw, y0, b), at(-hw, y0, f), at(-hw, y1, f), at(-hw, y1, b), kind);
    this.quad(at(hw, y0, f), at(hw, y0, b), at(hw, y1, b), at(hw, y1, f), kind);
    this.quad(at(-hw, y1, f), at(hw, y1, f), at(hw, y1, b), at(-hw, y1, b), kind);
    this.quad(at(-hw, y0, b), at(hw, y0, b), at(hw, y0, f), at(-hw, y0, f), kind);
  }
  attributes(): Record<string, Attribute> {
    return { pos: { size: 3, data: new Float32Array(this.pos) }, normal: { size: 3, data: new Float32Array(this.normal) }, data: { size: 3, data: new Float32Array(this.data) } };
  }
}
export const whipSlots = ['pos', 'normal', 'data'] as const;

/** One picture: a light box on a low foot. The rim lies outside the printed area, so it is out of frame at rest. */
export function whipBox(aspect: number, radius: number) {
  const m = new WhipMesh();
  const w = aspect, rim = 0.022;
  m.quad([-w, -1, radius], [w, -1, radius], [w, 1, radius], [-w, 1, radius], WHIP_KIND.picture);
  for (const [x0, y0, x1, y1] of [[-w - rim, 1, w + rim, 1 + rim], [-w - rim, -1 - rim, w + rim, -1], [-w - rim, -1, -w, 1], [w, -1, w + rim, 1]]) {
    m.quad([x0, y0, radius - 0.012], [x1, y0, radius - 0.012], [x1, y1, radius - 0.012], [x0, y1, radius - 0.012], WHIP_KIND.steel, [0, 2, 0, 2, 0, 2, 0, 2]);
  }
  m.box(0, radius, 0, w + rim, -1 - rim, 1 + rim, 0.012, 0.34, WHIP_KIND.steel, true);
  m.box(0, radius, 0, w * 0.86, WHIP_FLOOR, -1 - rim, -0.06, 0.28, WHIP_KIND.steel);
  return m.attributes();
}

export function whipBay(p: WhipPlan) {
  const m = new WhipMesh();
  const t = Math.tan(p.pitch / 2);
  const W = p.wall;
  /* Floor and ceiling: the slice of the ring that belongs to this bay. */
  for (const [y, kind] of [[WHIP_FLOOR, WHIP_KIND.floor], [WHIP_ROOF, WHIP_KIND.roof]] as const) {
    let a = 0.5;
    for (const b of [1.5, 3, 5, 7, 9, 12, W + 3].filter((q, i, all) => q < W || i === all.length - 1)) {
      const z = Math.min(b, W);
      m.quad([-a * t, y, a], [a * t, y, a], [z * t, y, z], [-z * t, y, z], kind);
      a = z;
    }
  }
  /* The wall, with a doorway into a lit room. */
  const { x, half, top } = p.door;
  const e = W * t;
  const l = x - half, r = x + half;
  m.quad([-e, WHIP_FLOOR, W], [l, WHIP_FLOOR, W], [l, WHIP_ROOF, W], [-e, WHIP_ROOF, W], WHIP_KIND.wall);
  m.quad([r, WHIP_FLOOR, W], [e, WHIP_FLOOR, W], [e, WHIP_ROOF, W], [r, WHIP_ROOF, W], WHIP_KIND.wall);
  m.quad([l, top, W], [r, top, W], [r, WHIP_ROOF, W], [l, WHIP_ROOF, W], WHIP_KIND.wall);
  const deep = W + 2.4, far = half + 1.6;
  m.quad([x - far, WHIP_FLOOR, deep], [x + far, WHIP_FLOOR, deep], [x + far, 1.6, deep], [x - far, 1.6, deep], WHIP_KIND.room);
  m.quad([x - far, WHIP_FLOOR, W], [x + far, WHIP_FLOOR, W], [x + far, WHIP_FLOOR, deep], [x - far, WHIP_FLOOR, deep], WHIP_KIND.room);
  for (const s of [-1, 1]) {
    m.quad([x + s * half, WHIP_FLOOR, W], [x + s * half, WHIP_FLOOR, W + 0.3], [x + s * half, top, W + 0.3], [x + s * half, top, W], WHIP_KIND.room);
    m.quad([x + s * far, WHIP_FLOOR, W], [x + s * far, WHIP_FLOOR, deep], [x + s * far, 1.6, deep], [x + s * far, 1.6, W], WHIP_KIND.room);
  }
  m.quad([l, top, W], [r, top, W], [r, top, W + 0.3], [l, top, W + 0.3], WHIP_KIND.room);
  /* The light box in between. */
  const [ex, ey, ez, turn, hw, hh] = p.extra;
  const c = Math.cos(turn), s = Math.sin(turn);
  m.quad([ex - hw * c, ey - hh, ez + hw * s], [ex + hw * c, ey - hh, ez - hw * s], [ex + hw * c, ey + hh, ez - hw * s], [ex - hw * c, ey + hh, ez + hw * s], WHIP_KIND.extra);
  m.box(ex, ez, turn, hw + 0.02, ey - hh - 0.02, ey + hh + 0.02, -0.004, 0.3, WHIP_KIND.steel);
  m.box(ex, ez, turn, hw * 0.8, WHIP_FLOOR, ey - hh - 0.02, -0.08, 0.24, WHIP_KIND.steel);
  /* A bench, for scale. */
  const [bx, bz, bw, bd] = p.seat;
  m.box(bx, bz, 0, bw, WHIP_FLOOR + 0.2, WHIP_FLOOR + 0.26, bd, bd, WHIP_KIND.steel);
  for (const k of [-0.8, 0.8]) m.box(bx + bw * k, bz, 0, 0.02, WHIP_FLOOR, WHIP_FLOOR + 0.2, bd * 0.9, bd * 0.9, WHIP_KIND.steel);
  /* Three red tubes, each on a black foot. */
  for (const [dx, y0, y1] of p.tubes.each) {
    const X = p.tubes.x + dx, Z = p.tubes.z + dx * 0.5, R = 0.016;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI, b = ((i + 1) / 8) * 2 * Math.PI;
      m.quad([X + R * Math.cos(a), y0 + 0.05, Z + R * Math.sin(a)], [X + R * Math.cos(b), y0 + 0.05, Z + R * Math.sin(b)], [X + R * Math.cos(b), y1, Z + R * Math.sin(b)], [X + R * Math.cos(a), y1, Z + R * Math.sin(a)], WHIP_KIND.tube);
    }
    m.box(X, Z, 0, 0.05, y0 - 0.02, y0 + 0.05, 0.05, 0.05, WHIP_KIND.steel);
    m.box(X, Z, 0, 0.019, y1, y1 + 0.035, 0.019, 0.019, WHIP_KIND.steel);
  }
  return m.attributes();
}

/**
 * Lamps as sprites: place, corner, radius, brightness, and how much of the light colour or the red they take.
 * Each lamp is a small hot disc and a wide faint halo.
 */
export function whipLamps(p: WhipPlan) {
  const pos: number[] = [], corner: number[] = [], look: number[] = [];
  const lamp = (x: number, y: number, z: number, r: number, bright: number, red: number, halo: number) => {
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      pos.push(x, y, z);
      corner.push(cx, cy);
      look.push(r, bright, red, halo);
    }
  };
  const e = p.wall * Math.tan(p.pitch / 2);
  const step = 1.05;
  const n = Math.floor((e - 0.2) / step);
  for (let i = -n; i <= n; i++) {
    lamp(i * step, 1.32, p.wall - 0.8, 0.03, 64, 0, 0);       // track spots
    lamp(i * step, 1.32, p.wall - 0.8, 0.55, 0.055, 0, 1);
    if (i % 2 === 0) lamp(i * step + 0.4, WHIP_FLOOR + 0.03, p.wall - 0.25, 0.02, 60, 0, 0); // markers on the floor
  }
  for (const [dx, y0, y1] of p.tubes.each) {
    const X = p.tubes.x + dx, Z = p.tubes.z + dx * 0.5;
    const k = Math.max(2, Math.round((y1 - y0) / 0.3));
    for (let i = 0; i <= k; i++) lamp(X, y0 + ((y1 - y0) * i) / k, Z, 0.5, 0.12, 1, 1);
  }
  return { pos: { size: 3, data: new Float32Array(pos) }, corner: { size: 2, data: new Float32Array(corner) }, look: { size: 4, data: new Float32Array(look) } } satisfies Record<string, Attribute>;
}
export const whipLampSlots = ['pos', 'corner', 'look'] as const;
