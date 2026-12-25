import { GL, type Mesh, type Program, type Uniform } from '../../core';
import { leverFrag, leverVert } from './shaders';

/** A spot in the picture: 0..1 across and up, and its radius in heights of the picture. Two spots make a capsule. */
export interface LeverBlob { a: [number, number]; b: [number, number]; r: number }
export interface LeverScene {
  /** From a place in the picture (0..1) to the plate. */
  onPlate(u: number, v: number): [number, number];
  /** How deep inside the plate a point lies: positive is outside. */
  edge(x: number, y: number): number;
  /** Closer to the edge than this there is something to draw. */
  hem: number;
  /** Lever and nut, in the picture. */
  bodies: LeverBlob[];
  nut: LeverBlob;
  /** Shadows, on the plate: from, to, radius. */
  shades: LeverBlob[];
  /** Where words are, on the plate: middle and half size. */
  words: readonly { x: number; y: number; w: number; h: number }[];
}

const leverAway = (x: number, y: number, s: LeverBlob) => {
  const wx = s.b[0] - s.a[0], wy = s.b[1] - s.a[1], k = Math.max(0, Math.min(1, ((x - s.a[0]) * wx + (y - s.a[1]) * wy) / (wx * wx + wy * wy || 1)));
  return Math.hypot(x - s.a[0] - wx * k, y - s.a[1] - wy * k);
};

/** Cuts the picture into tiles and gives each the program it needs. */
export class LeverTiles {
  private programs: Program[];
  private meshes: Mesh[] = [];
  private data: Float32Array[] = [];
  private room = 0;
  private g: GL;
  constructor(g: GL) {
    this.g = g;
    this.programs = ([0, 1, 2, 3] as const).map((k) => g.program(leverVert, leverFrag(k)));
  }
  draw(aspect: number, scene: LeverScene, uniforms: Record<string, Uniform>) {
    const cols = Math.max(6, Math.round(26 * Math.min(1, aspect))), rows = Math.max(5, Math.round(cols / aspect)), n = cols * rows, count = [0, 0, 0, 0];
    if (n !== this.room) {
      this.room = n;
      this.meshes.forEach((m) => m.dispose());
      this.data = [0, 1, 2, 3].map(() => new Float32Array(n * 4));
      this.meshes = this.data.map((data) => this.g.mesh({ corner: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]) }, tile: { size: 4, data, instanced: true } }, ['corner', 'tile']));
    }
    const du = 1 / cols, dv = 1 / rows, half = Math.hypot(du * aspect, dv) / 2;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const u0 = i * du, v0 = j * dv, u = u0 + du / 2, v = v0 + dv / 2;
      let kind = 0;
      if (leverAway(u * aspect, v, scene.nut) < scene.nut.r + half) kind = 3;
      else if (scene.bodies.some((b) => leverAway(u * aspect, v, b) < b.r + half)) kind = 2;
      else {
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const [x, y] = scene.onPlate(u0 + a * du, v0 + b * dv);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          if (scene.edge(x, y) > -scene.hem) kind = 1;
        }
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2;
        if (!kind && scene.shades.some((s) => leverAway(mx, my, s) < s.r + r)) kind = 1;
        if (!kind && scene.words.some((w) => Math.abs(mx - w.x) < w.w + 0.03 + (x1 - x0) / 2 && Math.abs(my - w.y) < w.h * 1.35 + 0.03 + (y1 - y0) / 2)) kind = 1;
      }
      const d = this.data[kind], k = count[kind]++ * 4;
      d[k] = u0; d[k + 1] = v0; d[k + 2] = i === cols - 1 ? 1 : (i + 1) * du; d[k + 3] = j === rows - 1 ? 1 : (j + 1) * dv;
    }
    count.forEach((m, k) => {
      if (!m) return;
      this.meshes[k].update('tile', this.data[k]);
      this.programs[k].use(uniforms);
      this.g.draw(this.meshes[k], this.g.gl.TRIANGLE_STRIP, m);
    });
  }
}
