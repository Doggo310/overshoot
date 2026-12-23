import { clamp, stream, type GL, type Mesh } from '../../core';

/* Metres: x right, y up from the asphalt, z away from the lens. The lens looks down an avenue from a window. */
export const BOKEH_EYE = 6;
/** What the shop signs say: tea, pharmacy, beef noodles, hotel, opticians, pawnshop, watches, ice parlour, books, barber, records, hardware. */
export const BOKEH_WORDS = ['老茶行', '西藥房', '牛肉麵', '大旅社', '眼鏡行', '當舖', '鐘錶店', '冰果室', '書局', '理髮廳', '唱片行', '五金行'];
const NEAR = 46;
const FAR = 760;

/** A growing list of lights, drawn in one instanced call. */
export class BokehBatch {
  count = 0;
  private box: Float32Array;
  private lens: Float32Array;
  private glow: Float32Array;
  private mesh: Mesh;
  private g: GL;
  private room: number;
  constructor(g: GL, room: number) {
    this.g = g;
    this.room = room;
    this.box = new Float32Array(room * 4);
    this.lens = new Float32Array(room * 4);
    this.glow = new Float32Array(room * 4);
    this.mesh = g.mesh({
      corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) },
      box: { size: 4, data: this.box, instanced: true },
      lens: { size: 4, data: this.lens, instanced: true },
      glow: { size: 4, data: this.glow, instanced: true },
    }, ['corner', 'box', 'lens', 'glow']);
  }
  add(x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, gr: number, b: number, kind: number) {
    if (this.count >= this.room) return;
    const i = this.count++ * 4;
    const { box, lens, glow } = this;
    box[i] = x; box[i + 1] = y; box[i + 2] = hx; box[i + 3] = hy;
    lens[i] = ax; lens[i + 1] = ay; lens[i + 2] = blur; lens[i + 3] = round;
    glow[i] = r; glow[i + 1] = gr; glow[i + 2] = b; glow[i + 3] = kind;
  }
  draw() {
    if (!this.count) return;
    const n = this.count * 4;
    this.mesh.update('box', this.box.subarray(0, n));
    this.mesh.update('lens', this.lens.subarray(0, n));
    this.mesh.update('glow', this.glow.subarray(0, n));
    this.g.draw(this.mesh, this.g.gl.TRIANGLE_STRIP, this.count);
  }
}

type Rgb = readonly number[];
interface Still { x: number; y: number; z: number; hx: number; hy: number; round: number; power: number; tint: Rgb; kind: number; wet: number; blink: number; hush: number }
interface Car { lane: number; dir: number; seat: number; kind: number; power: number }
interface Lane { x: number; dir: number; speed: number; cars: Car[] }
interface Cross { z: number; dir: number; speed: number; phase: number; kind: number }
interface Mass { x: number; z: number; hx: number; top: number; lit: number }
export interface BokehCity { stills: Still[]; lanes: Lane[]; cross: Cross[]; masses: Mass[]; signals: { x: number; y: number; z: number }[] }

/** How one point of the world lands in the frame. */
export interface BokehView {
  /** Half frame, px. */
  w: number;
  h: number;
  /** Focal length in px, blur radius in px per dioptre, focused distance in dioptres. */
  tele: number;
  cone: number;
  focus: number;
  /** Vanishing point in px from the centre; breathing scale; camera drift in px and metres. */
  vx: number;
  vy: number;
  zoom: number;
  sx: number;
  sy: number;
  mx: number;
  my: number;
}

const warm: Rgb = [1, 0.72, 0.4];
const cream: Rgb = [1, 0.86, 0.64];
const tube: Rgb = [0.8, 0.95, 0.9];
const amber: Rgb = [1, 0.5, 0.13];
const red: Rgb = [1, 0.075, 0.03];
const teal: Rgb = [0.05, 0.85, 0.62];

/** Everything that stands still, laid out once per seed and frame shape. `span` = half frame width / focal length. */
export function buildBokehCity(seed: number, span: number, rise: number, street: Rgb): BokehCity {
  const next = stream(seed * 7 + 11);
  const pick = <T>(a: readonly T[]) => a[Math.floor(next() * a.length)];
  const stills: Still[] = [];
  const masses: Mass[] = [];
  const put = (s: Partial<Still> & { x: number; y: number; z: number; hx: number; hy: number; power: number; tint: Rgb }) =>
    stills.push({ round: 0, kind: 0, wet: 0, blink: 0, hush: 0, ...s });

  // Sodium lamps in two rows down to the vanishing point.
  for (const side of [-1, 1]) {
    for (let z = 62 + (side > 0 ? 14 : 0); z < 1100; z += 30 + z * 0.035) {
      put({ x: side * 11.4, y: 9.2, z, hx: 0.34, hy: 0.12, round: 0.7, power: 36 * (0.8 + 0.4 * next()) * Math.exp(-z / 900), tint: street, wet: 1 });
    }
  }
  // Shop signs hung over the pavement, the way streets in Taipei are signed.
  for (const side of [-1, 1]) {
    let z = 64 + next() * 10;
    while (z < 420) {
      const tall = next() < 0.7;
      const size = 0.55 + next() * 0.45;
      const word = 4 + Math.floor(next() * BOKEH_WORDS.length);
      const dice = next();
      const tint = dice < 0.34 ? cream : dice < 0.62 ? amber : dice < 0.86 ? red : dice < 0.93 ? teal : warm;
      put({
        x: side * (13.6 + next() * 1.8), y: 4 + next() * next() * 15, z, hx: tall ? size * 0.62 : size * 1.8, hy: tall ? size * 1.86 : size * 0.6,
        power: (tint === red ? 2.2 : 0.85) * (0.3 + 0.9 * next()), tint, kind: word, wet: 1,
      });
      if (next() < 0.55) put({ x: side * (14.6 + next() * 1.4), y: 1.3 + next(), z: z + 3, hx: 0.3 + 0.5 * next(), hy: 0.8, power: 0.35 + 1.1 * next() ** 2, tint: next() < 0.6 ? warm : next() < 0.7 ? cream : amber, kind: -1, wet: 0.6 });
      if (next() < 0.5) put({ x: side * (12.6 + next() * 2.5), y: 2.6 + next() * 1.2, z: z + 1.5, hx: 0.1, hy: 0.1, round: 1, power: 60 * next() ** 2, tint: next() < 0.8 ? warm : tube, wet: 1 });
      z += 7 + next() * 13 + z * 0.03;
    }
  }
  // Towers. The skyline dips over the avenue, so the vanishing point stays open.
  const wide = 0.036;
  const n = Math.ceil((span * 2.5) / (wide * 0.72));
  for (let i = 0; i < n; i++) {
    const u = -span * 1.25 + (i + 0.5 + (next() - 0.5) * 0.7) * ((span * 2.5) / n);
    const away = clamp(Math.abs(u) / span);
    const z = 420 + next() * 900 * (1.15 - away * 0.6);
    const hx = (wide * (0.34 + next() * 0.5) * z) / 1;
    const top = BOKEH_EYE + z * rise * (0.16 + 0.52 * away ** 1.3 + (next() - 0.3) * 0.34);
    masses.push({ x: u * z, z, hx, top, lit: next() });
  }
  masses.sort((a, b) => b.z - a.z);
  masses.forEach((m, k) => {
    const cw = 3.6 * Math.max(1, m.z / 700);
    const ch = 3.5 * Math.max(1, m.z / 700);
    const share = 0.1 + 0.34 * m.lit ** 2;
    const office = next() < 0.3;
    for (let y = BOKEH_EYE + 4; y < m.top - ch; y += ch) {
      const floor = next() < 0.06 ? 3 : 1; // now and then a whole floor works late
      for (let x = -m.hx + cw * 0.7; x < m.hx - cw * 0.4; x += cw) {
        if (next() > share * floor) continue;
        const px = m.x + x;
        // A nearer tower hides this window.
        if (masses.some((q, j) => j > k && Math.abs((px / m.z) * q.z - q.x) < q.hx && ((y - BOKEH_EYE) / m.z) * q.z + BOKEH_EYE < q.top)) continue;
        const p = next();
        put({ x: px, y, z: m.z, hx: cw * 0.34, hy: ch * 0.27, kind: -1, power: 0.12 + 0.35 * p + 3 * p ** 9, tint: office ? tube : next() < 0.75 ? warm : next() < 0.6 ? amber : cream });
      }
    }
    // Roof lamps and beacons: the few hard points of a skyline.
    if (next() < 0.55) put({ x: m.x + m.hx * (next() - 0.5), y: m.top + 3, z: m.z, hx: 0.55, hy: 0.55, round: 1, power: 34, tint: red, blink: 1 + Math.floor(next() * 3) });
    if (next() < 0.4) put({ x: m.x + m.hx * (next() * 1.6 - 0.8), y: m.top - 6 * next() - 2, z: m.z, hx: 0.6, hy: 0.6, round: 1, power: 30 * next() + 8, tint: next() < 0.75 ? cream : tube });
  });
  // The far end of the avenue: a crowd of small lamps around the vanishing point.
  for (let i = 0; i < 70; i++) {
    const z = 500 + next() * 900;
    put({ x: (next() - 0.5) * 60, y: 1 + next() * next() * 16, z, hx: 0.24, hy: 0.24, round: 1, power: 60 * next() ** 2 + 6, tint: pick([street, street, warm, red, cream, amber]), wet: i % 3 ? 0 : 1 });
  }

  const lanes: Lane[] = [];
  for (const [x, dir] of [[-2, -1], [-5.4, -1], [-8.8, -1], [2, 1], [5.4, 1], [8.8, 1]]) {
    const cars: Car[] = [];
    const speed = 9 + next() * 5;
    for (let seat = next() * 0.2; seat < 0.98; seat += 0.2 + next() * 0.24) {
      const p = next();
      cars.push({ lane: x + (next() - 0.5) * 0.7, dir, seat, kind: p < 0.26 ? 1 : p < 0.36 ? 2 : 0, power: 0.7 + 0.6 * next() });
    }
    lanes.push({ x, dir, speed, cars });
  }
  const cross: Cross[] = [];
  for (let i = 0; i < 7; i++) cross.push({ z: i & 1 ? 128 : 134, dir: i & 1 ? 1 : -1, speed: 8 + 5 * next(), phase: i / 7 + next() * 0.1, kind: next() < 0.3 ? 1 : 0 });
  return { stills, lanes, cross, masses, signals: [{ x: -10.8, y: 6.3, z: 104 }, { x: 9.2, y: 7.6, z: 118 }, { x: 12.2, y: 5.2, z: 118 }, { x: 8.6, y: 6.4, z: 252 }] };
}

/**
 * A lamp that shines through a gap in the lettering reads as one more stroke. Mark those behind the given
 * boxes (px, camera at rest), so they can dim while the sign is on.
 */
export function hushBokehCity(city: BokehCity, v: Pick<BokehView, 'tele' | 'vx' | 'vy' | 'cone'>, boxes: number[][]) {
  for (const s of city.stills) {
    const k = v.tele / s.z;
    const x = v.vx + s.x * k;
    const y = v.vy + (s.y - BOKEH_EYE) * k;
    const reach = Math.max(s.hx, s.hy) * k + v.cone * 0.09;
    const behind = boxes.some(([l, b, r, t]) => x + reach > l && x - reach < r && y + reach > b && y - reach < t);
    s.hush = !behind ? 0 : s.kind > 3 || s.blink ? 1 : s.kind < 0 ? 0.7 : 0.45;
  }
}

export interface BokehTraffic {
  clock: number;
  /** Everything that moves by itself repeats after this many seconds, so the film loops without a cut. */
  period: number;
  /** Seconds the shutter is open. */
  open: number;
  amount: number;
  /** 0 red, 1 go, 2 amber. */
  signal: number;
  /** How far the lamps behind the lettering have given way to it, 0..1. */
  hush: number;
}

type Emit = (x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, g: number, b: number, kind: number) => void;

/** Dark buildings, back to front. */
export function emitBokehMasses(city: BokehCity, v: BokehView, night: Rgb, haze: Rgb, emit: Emit) {
  for (const m of city.masses) {
    const d = 1 / m.z;
    const k = v.tele * d * v.zoom;
    const x = v.vx * v.zoom + v.sx + (m.x - v.mx) * k;
    const low = v.vy * v.zoom + v.sy - (BOKEH_EYE + 1) * k;
    const hy = ((m.top + 1) * k) / 2;
    const f = clamp((m.z - 350) / 1300);
    emit(x, low + hy, m.hx * k, hy, 1, 0, Math.abs(v.focus - d) * v.cone, 0, night[0] * 0.6 + haze[0] * f, night[1] * 0.6 + haze[1] * f, night[2] * 0.6 + haze[2] * f, 0);
  }
}

/** Every lamp of the city at one moment. */
export function emitBokehCity(city: BokehCity, v: BokehView, m: BokehTraffic, emit: Emit) {
  const { tele, cone, focus, zoom } = v;
  const ox = v.vx * zoom + v.sx;
  const oy = v.vy * zoom + v.sy;
  const turn = (Math.PI * 2 * m.clock) / m.period;

  /* One lamp and its reflection. `run`: metres it covers sideways while the shutter is open. */
  const lamp = (x: number, y: number, z: number, hx: number, hy: number, round: number, power: number, tint: Rgb, kind: number, wet: number, run = 0) => {
    const d = 1 / z;
    const k = tele * d * zoom;
    const blur = (focus - d) * cone;
    const c = Math.abs(blur);
    const px = ox + (x - v.mx) * k;
    const w = (hx + Math.abs(run) / 2) * k;
    if (Math.abs(px) - w - c > v.w) return;
    const h = hy * k;
    const e = power * 4 * hx * hy * k * k * (1 - 0.215 * round);
    const py = oy + (y - BOKEH_EYE - v.my) * k;
    if (Math.abs(py) - h - c < v.h) emit(px, py, w, h, 1, 0, blur, round, e * tint[0], e * tint[1], e * tint[2], kind);
    if (!wet) return;
    // Rough water stretches the mirror image towards the lens; grazing angles reflect most.
    const mirror = oy + (-y - BOKEH_EYE - v.my) * k;
    const smear = (y * 0.62 + 0.25) * k;
    const my = mirror + smear * 0.35;
    if (my - smear - h - c > v.h || my + smear + h + c < -v.h) return;
    const f = e * 0.34 * wet;
    emit(px, my, w * 1.15 + 0.4, h + smear, 1, 0, blur, 0.5, f * tint[0], f * tint[1], f * tint[2], 1);
  };

  for (const s of city.stills) {
    let p = s.power * (1 - s.hush * m.hush);
    if (s.blink) p *= 0.06 + 0.94 * clamp(Math.sin(turn * Math.round(m.period / 1.7) + s.blink * 2.1) * 3 + 0.4);
    lamp(s.x, s.y, s.z, s.hx, s.hy, s.round, p, s.tint, s.kind, s.wet);
  }
  for (const s of city.signals) {
    const go = clamp(1 - Math.abs(m.signal - 1) * 3);
    const wait = clamp(1 - Math.abs(m.signal - 2) * 3);
    const stop = clamp(1 - m.signal * 3);
    if (stop) lamp(s.x - 0.42, s.y, s.z, 0.17, 0.17, 1, 60 * stop, red, 0, 1);
    if (wait) lamp(s.x, s.y, s.z, 0.17, 0.17, 1, 60 * wait, amber, 0, 1);
    if (go) lamp(s.x + 0.42, s.y, s.z, 0.17, 0.17, 1, 64 * go, teal, 0, 1);
  }

  const share = m.amount;
  for (const l of city.lanes) {
    // One lane pattern passes by per period, so the street ends as it began.
    const run = Math.max(40, l.speed * m.period);
    l.cars.forEach((c, i) => {
      if ((i * 0.618 + 0.31) % 1 >= share) return;
      const at = (((c.seat + (l.dir * m.clock) / m.period) % 1) + 1) % 1;
      for (let z = NEAR + at * run; z < FAR; z += run) {
        const p = c.power * clamp((FAR - z) / 200);
        const moped = c.kind === 1;
        const bus = c.kind === 2;
        const half = bus ? 1.0 : 0.74;
        if (l.dir < 0) {
          if (moped) lamp(c.lane, 0.95, z, 0.075, 0.075, 1, 55 * p, cream, 0, 0.8);
          else for (const s of [-half, half]) lamp(c.lane + s, bus ? 0.8 : 0.66, z, 0.1, 0.08, 1, 62 * p, c.seat > 0.6 ? warm : cream, 0, 0.9);
        } else if (moped) lamp(c.lane, 0.85, z, 0.07, 0.05, 1, 60 * p, red, 0, 1);
        else {
          for (const s of [-half, half]) lamp(c.lane + s, bus ? 1.0 : 0.86, z, 0.15, 0.085, 0.6, 40 * p, red, 0, 1.2);
          if (bus) lamp(c.lane, 2.7, z, 0.42, 0.09, 0.2, 5 * p, amber, 0, 0.6);
          else if (i & 1) lamp(c.lane, 1.32, z, 0.22, 0.03, 0.4, 32 * p, red, 0, 0);
        }
      }
    });
  }
  // The side street: cars that cross the frame, streaking as far as the shutter lets them.
  for (let i = 0; i < city.cross.length; i++) {
    const c = city.cross[i];
    if ((i * 0.618 + 0.2) % 1 >= share) continue;
    const at = ((c.phase + m.clock / m.period) % 1 + 1) % 1;
    const x = c.dir * (at - 0.5) * c.speed * m.period;
    const run = c.speed * m.open;
    const fade = clamp(at * 12) * clamp((1 - at) * 12);
    lamp(x + c.dir * 1.9, 0.68, c.z, 0.1, 0.08, 1, 60 * fade, cream, 0, 0.9, run);
    if (!c.kind) lamp(x - c.dir * 2.1, 0.9, c.z, 0.08, 0.09, 1, 70 * fade, red, 0, 1, run);
    if (!c.kind) lamp(x - c.dir * 0.2, 1.42, c.z, 0.5, 0.06, 0.4, 0.8 * fade, amber, 0, 0, run);
  }
}
