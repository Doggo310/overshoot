import type { Session } from '../session';
import { h, s as svg } from '../lib/dom';
import type { Signal } from '../lib/signal';
import { bag, FPS, onTime, palette, sized } from './util';

/*
 Onion skins for pieces that fill their whole frame. A ghost is not laid over the picture: its lines
 are found (a thin ridge along its strongest edges), kept only where the ghost differs from the
 current frame, and redrawn in pencil on a sheet of tracing paper. Standing things leave no mark;
 what moves leaves a clean outline for every frame.
*/

interface Plate { w: number; h: number; r: Float32Array; g: Float32Array; b: Float32Array }

/** Two passes of a three-tap blur: takes film grain out, leaves shapes. */
function soften(src: Float32Array, w: number, hh: number, tmp: Float32Array) {
  for (let y = 0; y < hh; y++) {
    const o = y * w;
    tmp[o] = src[o];
    tmp[o + w - 1] = src[o + w - 1];
    for (let x = 1; x < w - 1; x++) tmp[o + x] = (src[o + x - 1] + 2 * src[o + x] + src[o + x + 1]) * 0.25;
  }
  for (let x = 0; x < w; x++) { src[x] = tmp[x]; src[(hh - 1) * w + x] = tmp[(hh - 1) * w + x]; }
  for (let y = 1; y < hh - 1; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) src[o + x] = (tmp[o + x - w] + 2 * tmp[o + x] + tmp[o + x + w]) * 0.25;
  }
}

function plate(ghost: HTMLElement, w: number, hh: number, pad: CanvasRenderingContext2D): Plate | null {
  const layers = ghost.querySelectorAll('canvas');
  if (!layers.length) return null;
  pad.clearRect(0, 0, w, hh);
  pad.imageSmoothingQuality = 'high';
  for (const c of layers) if (c.width && c.height) pad.drawImage(c, 0, 0, w, hh);
  const d = pad.getImageData(0, 0, w, hh).data;
  const n = w * hh;
  const p = { w, h: hh, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n) };
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = d[j + 3] / 65025; // over black; squared gamma is close enough to compare with
    p.r[i] = d[j] * a;
    p.g[i] = d[j + 1] * a;
    p.b[i] = d[j + 2] * a;
  }
  const tmp = new Float32Array(n);
  for (const ch of [p.r, p.g, p.b]) { soften(ch, w, hh, tmp); soften(ch, w, hh, tmp); }
  return p;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Pencil marks for everything in `ghost` that is not in `now`. */
function trace(ghost: Plate, now: Plate, ink: [number, number, number], strength: number, out: ImageData) {
  const { w, h: hh } = ghost;
  const n = w * hh;
  const mag = new Float32Array(n);
  const nx = new Float32Array(n); // which way is across the edge
  const ny = new Float32Array(n);
  const diff = new Float32Array(n);
  for (let y = 1; y < hh - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let best = 0;
      let gx = 0;
      let gy = 0;
      let d = 0;
      for (let c = 0; c < 3; c++) {
        const p = c === 0 ? ghost.r : c === 1 ? ghost.g : ghost.b;
        const q = c === 0 ? now.r : c === 1 ? now.g : now.b;
        const dx = p[i + 1] - p[i - 1] + 0.5 * (p[i - w + 1] - p[i - w - 1] + p[i + w + 1] - p[i + w - 1]);
        const dy = p[i + w] - p[i - w] + 0.5 * (p[i + w - 1] - p[i - w - 1] + p[i + w + 1] - p[i - w + 1]);
        const m = dx * dx + dy * dy;
        if (m > best) { best = m; gx = dx; gy = dy; }
        d = Math.max(d, Math.abs(p[i] - q[i]));
      }
      mag[i] = Math.sqrt(best);
      diff[i] = d;
      nx[i] = gx / (mag[i] || 1);
      ny[i] = gy / (mag[i] || 1);
    }
  }
  const tmp = new Float32Array(n);
  soften(diff, w, hh, tmp);
  /** Edge strength between pixels. */
  const between = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const o = yi * w + xi;
    return (mag[o] * (1 - fx) + mag[o + 1] * fx) * (1 - y + yi) + (mag[o + w] * (1 - fx) + mag[o + w + 1] * fx) * (y - yi);
  };
  const d = out.data;
  const [r, g, b] = ink;
  for (let y = 2; y < hh - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x;
    const m = mag[i];
    const moved = smooth(0.02, 0.07, diff[i]);
    if (!moved) continue;
    let line = 0;
    if (m > 0.03) {
      // Fit a parabola through the strength just before, on and after this pixel, going across the
      // edge. Its top is where the line runs; the distance to it is the line's soft side.
      const before = between(x - nx[i], y - ny[i]);
      const after = between(x + nx[i], y + ny[i]);
      const bend = before + after - 2 * m;
      const off = bend < 0 ? Math.abs((0.5 * (before - after)) / bend) : 9;
      line = (1 - smooth(0.45, 1.15, off)) * smooth(0.045, 0.16, m);
    }
    const a = (line + 0.07 * smooth(0.05, 0.2, diff[i])) * moved * strength;
    const j = i * 4;
    d[j] = r;
    d[j + 1] = g;
    d[j + 2] = b;
    d[j + 3] = Math.min(255, a * 255);
  }
}

const rgb = (css: string): [number, number, number] => {
  const m = css.match(/^#(..)(..)(..)$/);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [128, 128, 128];
};

let sheets = 0; // filter ids must be unique in the page

export function createOnion(session: Session, o: { on: Signal<boolean>; count: Signal<number>; step: Signal<number> }) {
  const b = bag();
  const { piece } = session;
  const sheet = h('div.bn-paper');
  const el = h('div.bn-onion', { 'aria-hidden': 'true' }, sheet);
  const pad = document.createElement('canvas');
  const uid = `bn-ink-${++sheets}-`;
  const flood = { p: svg('feFlood'), a: svg('feFlood') };
  el.append(svg('svg', { width: 0, height: 0 }, ...(['p', 'a'] as const).map((k) =>
    svg('filter', { id: uid + k, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' },
      svg('feColorMatrix', { values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 4 4 0 -.35', result: 'moved' }),
      svg('feMorphology', { in: 'moved', operator: 'erode', radius: 1.25, result: 'core' }),
      svg('feComposite', { in: 'moved', in2: 'core', operator: 'arithmetic', k2: 1, k3: -0.84, result: 'line' }), // full edge, faint body
      flood[k],
      svg('feComposite', { in2: 'line', operator: 'in' })))));
  const pal = palette(el, b, () => ask(true));
  let W = 0;
  let H = 0;
  let job = 0; //    the running job; a new one makes the old one stop
  let timer = 0;
  let made = ''; //  what is on the sheet
  const state = () => `${piece.time.toFixed(4)} ${session.version()} ${o.count()} ${o.step()} ${W}x${H}`;

  function clear() {
    job++;
    clearTimeout(timer);
    if (!made) return;
    made = '';
    el.classList.remove('on');
  }
  function ask(force = false) {
    if (!o.on() || piece.playing || !W) return clear();
    const want = state();
    if (want === made && !force) return; // our own ghosts make the piece repaint; that is not news
    clear();
    made = want;
    // The piece refines a paused frame after ~130 ms; look after that.
    timer = setTimeout(() => void draw(), 170) as unknown as number;
  }
  const breathe = () => new Promise<void>((r) => { setTimeout(r, 0); });

  async function draw() {
    const mine = ++job;
    const live = () => mine === job;
    // Enough for a fine line on a phone, never more than the device shows.
    const scale = Math.min(devicePixelRatio || 1, Math.sqrt(420000 / (W * H)));
    const w = Math.max(8, Math.round(W * scale));
    const hh = Math.max(8, Math.round(H * scale));
    pad.width = w;
    pad.height = hh;
    const g = pad.getContext('2d', { willReadFrequently: true })!;
    const t0 = piece.time;
    const end = piece.duration;
    pal.read();
    flood.p.setAttribute('flood-color', pal.c.past);
    flood.a.setAttribute('flood-color', pal.c.ahead);
    const inks = { past: rgb(pal.c.past), ahead: rgb(pal.c.ahead) };

    const shot = piece.ghost(t0);
    const now = plate(shot, w, hh, g);
    sheet.replaceChildren();
    el.classList.add('on');
    for (let k = 1; k <= o.count(); k++) {
      for (const side of [-1, 1]) {
        const t = t0 + (side * k * o.step()) / FPS;
        if (t < -1e-6 || t > end + 1e-6) continue;
        await breathe();
        if (!live()) return;
        const strength = 1 - ((k - 1) / o.count()) * 0.72;
        const ghost = piece.ghost(t);
        if (now) {
          const p = plate(ghost, w, hh, g);
          if (!p) continue;
          await breathe();
          if (!live()) return;
          const c = h('canvas', { width: w, height: hh });
          const x = c.getContext('2d')!;
          const img = x.createImageData(w, hh);
          trace(p, now, side < 0 ? inks.past : inks.ahead, strength, img);
          x.putImageData(img, 0, 0);
          sheet.prepend(c);
        } else {
          // Live DOM cannot be read back, but the browser can subtract one print from the other;
          // the filter then turns what is left into ink.
          ghost.style.mixBlendMode = 'difference';
          sheet.append(h('div.bn-print', { style: { filter: `url(#${uid}${side < 0 ? 'p' : 'a'})`, opacity: String(strength) } }, shot.cloneNode(true), ghost));
        }
      }
    }
  }

  sized(el, b, (w, hh) => { W = Math.round(w); H = Math.round(hh); ask(); });
  b.add(
    onTime(session, () => ask()),
    piece.on('play', clear),
    session.version.watch(() => ask()),
    o.on.watch(() => ask()),
    o.count.watch(() => ask()),
    o.step.watch(() => ask()),
    clear,
  );
  return { el, destroy: b.empty };
}
