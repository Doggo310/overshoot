import type { Session } from '../session';
import { h } from '../lib/dom';
import { bag, buzz, clamp, fitCanvas, FPS, halt, onTime, palette, seconds, seek, sized, toFrame } from './util';

/*
 A knurled wheel seen edge-on. One tooth is one frame, so the metal itself counts: every tenth has a
 graduation on the rim, every sixtieth (a second) a painted line. Shading is worked out per pixel
 column from the cylinder's angle there; the teeth are averaged exactly over the width of a column
 and over the distance turned since the last frame, which gives clean edges and true motion blur.
*/

/* A tooth, as spans of its pitch and how each face tilts (radians, + faces right). */
const FACES = [
  { from: 0, to: 0.2, tilt: -0.92, shade: 1 }, //     flank, faces left
  { from: 0.2, to: 0.32, tilt: -0.24, shade: 1 }, //  crest, rounded over
  { from: 0.32, to: 0.42, tilt: 0.24, shade: 1 },
  { from: 0.42, to: 0.62, tilt: 0.92, shade: 0.94 }, // flank, faces right
  { from: 0.62, to: 1, tilt: 0, shade: 0.36 }, //      groove, mostly in its own shadow
];
/** How much of [a, b] lies in the span [from, to) repeated every `period`. */
const cover = (a: number, b: number, from: number, to: number, period: number) => {
  const F = (c: number) => {
    const n = Math.floor(c / period);
    return n * (to - from) + clamp(c - n * period - from, 0, to - from);
  };
  return (F(b) - F(a)) / (b - a);
};

export function createJog(session: Session, o: { pitch: number }) {
  const b = bag();
  const { piece } = session;
  const canvas = h('canvas');
  const el = h('div.bn-jog', { role: 'slider', tabindex: 0, 'aria-label': '逐格轉輪', 'aria-valuemin': 0 }, canvas);
  const pal = palette(el, b, () => draw());

  let W = 0;
  let H = 0;
  let face = toFrame(piece.time); // where the metal is, in teeth
  let drawn = face;
  let pos = face; //                 where the hand has put it
  let vel = 0; //                    teeth per second
  let mode: 'rest' | 'held' | 'coast' | 'land' | 'follow' = 'rest';
  let raf = 0;
  let last = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const max = () => toFrame(piece.duration);

  /* ---- picture ---- */
  const strip = document.createElement('canvas');
  let cols: { s: number; w: number; lum: Float32Array; rim: number }[] = [];
  let look = '';
  function shade() {
    const dpr = canvas.width / W;
    const n = canvas.width;
    const R = (W / 2) * 1.012;
    const dark = pal.c.dark;
    const base = dark ? 0.26 : 0.78;
    const shine = dark ? 0.6 : 0.42;
    // Key light from the upper left, a cooler, weaker one from the right so the far edge turns.
    const lit = (a: number, gloss: number) => {
      const key = Math.max(0, Math.cos(a + 0.62));
      const fill = Math.max(0, Math.cos(a - 1.15)) * 0.34;
      const spec = Math.max(0, Math.cos(a + 0.31)) ** gloss;
      const rim = Math.max(0, Math.cos(a - 0.95)) ** (gloss * 1.6) * 0.3;
      return base * (0.16 + key * 0.72 + fill) + shine * (spec * 0.85 + rim);
    };
    cols = Array.from({ length: n }, (_, i) => {
      const u = ((i + 0.5) / dpr - W / 2) / R;
      const a = Math.asin(clamp(u, -1, 1));
      const w = 1 / dpr / Math.max(0.12, Math.cos(a)) / o.pitch; // arc under this column, in teeth
      const near = Math.cos(a) ** 0.3;
      return {
        s: (a * R) / o.pitch,
        w,
        lum: Float32Array.from(FACES, (f) => lit(a + f.tilt, 26) * (f.tilt ? f.shade : f.shade * Math.cos(a)) * near),
        rim: lit(a, 10) * near,
      };
    });
    strip.width = n;
    strip.height = 2;
  }
  function draw() {
    if (!W || !H) return;
    const g = fitCanvas(canvas, W, H);
    if (look !== `${canvas.width}${pal.c.dark}`) { look = `${canvas.width}${pal.c.dark}`; shade(); }
    const sc = strip.getContext('2d')!;
    const img = sc.createImageData(strip.width, 2);
    // At play speed whole or half teeth pass per frame, which would strobe: open the shutter there.
    const turned = Math.min(24, Math.abs(face - drawn));
    const smear = Math.max(turned * 0.7, clamp((turned - 0.2) / 0.3, 0, 1) * 0.85);
    drawn = face;
    const n = strip.width;
    const mark = pal.c.dark ? [1, 0.93, 0.86] : [0.07, 0.07, 0.065];
    for (let i = 0; i < n; i++) {
      const c = cols[i];
      const x0 = c.s + face - (c.w + smear) / 2; // like film under a needle: later frames come from the right
      const x1 = x0 + c.w + smear;
      let l = 0;
      for (let k = 0; k < FACES.length; k++) l += c.lum[k] * cover(x0, x1, FACES[k].from, FACES[k].to, 1);
      // A second: that tooth is filled with paint.
      const sec = cover(x0, x1, 0.02, 0.6, 60);
      const ten = cover(x0, x1, 0.18, 0.44, 10);
      const fade = Math.min(1, c.rim / 0.3);
      for (let k = 0; k < 3; k++) {
        const warm = pal.c.dark ? [1.01, 1, 0.985][k] : [1, 1, 0.99][k];
        img.data[i * 4 + k] = 255 * (l * warm * (1 - sec) + mark[k] * sec * fade);
        const m = Math.min(1, ten + sec);
        img.data[(n + i) * 4 + k] = 255 * (c.rim * warm * (1 - m) + mark[k] * m * fade);
      }
      img.data[i * 4 + 3] = img.data[(n + i) * 4 + 3] = 255;
    }
    sc.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    const lip = Math.round(clamp(H * 0.16, 6, 11));
    g.drawImage(strip, 0, 1, n, 1, 0, 0, W, H); //                 smooth rims, top and bottom
    g.drawImage(strip, 0, 0, n, 1, 0, lip, W, H - lip * 2); //     knurl between them
    // The step down from rim to knurl, and the bevels that catch light from above.
    const rule = (y: number, color: string, t = 1) => { g.fillStyle = color; g.fillRect(0, y, W, t); };
    rule(0, 'rgb(255 255 255 / .28)');
    rule(lip - 1, 'rgb(0 0 0 / .5)');
    rule(lip, 'rgb(0 0 0 / .28)', 2);
    rule(H - lip - 1, 'rgb(255 255 255 / .16)');
    rule(H - lip, 'rgb(0 0 0 / .42)');
    rule(H - lip + 1, 'rgb(255 255 255 / .3)');
    // Turning marks from the lathe run round the rim, so they stand still while it spins.
    for (let y = 2; y < lip - 1; y += 2) { rule(y, 'rgb(0 0 0 / .07)', 0.5); rule(H - y, 'rgb(0 0 0 / .1)', 0.5); }
    // It sits in a slot: shade falls on it from the top edge and gathers where it turns away.
    const top = g.createLinearGradient(0, 0, 0, H);
    top.addColorStop(0, 'rgb(0 0 0 / .42)');
    top.addColorStop(0.16, 'rgb(0 0 0 / .1)');
    top.addColorStop(0.36, 'rgb(0 0 0 / 0)');
    top.addColorStop(0.8, 'rgb(0 0 0 / 0)');
    top.addColorStop(1, 'rgb(0 0 0 / .22)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, H);
    const side = g.createLinearGradient(0, 0, W, 0);
    side.addColorStop(0, 'rgb(0 0 0 / .7)');
    side.addColorStop(0.02, 'rgb(0 0 0 / .28)');
    side.addColorStop(0.08, 'rgb(0 0 0 / 0)');
    side.addColorStop(0.9, 'rgb(0 0 0 / 0)');
    side.addColorStop(0.975, 'rgb(0 0 0 / .32)');
    side.addColorStop(1, 'rgb(0 0 0 / .75)');
    g.fillStyle = side;
    g.fillRect(0, 0, W, H);
  }

  /* ---- mechanics ---- */
  /** The wheel leans into each tooth before it lets go of it. */
  const detent = (x: number) => x - (Math.sin(2 * Math.PI * x) / (2 * Math.PI)) * 0.55;
  let shown = -1;
  function settle(t = pos) {
    const f = clamp(Math.round(t), 0, max());
    if (f === shown) return;
    const steps = Math.abs(f - shown);
    shown = f;
    seek(session, f / FPS);
    if (steps) buzz(f % 60 === 0 ? 16 : 7);
  }
  const loop = (now: number) => {
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
    last = now;
    raf = 0;
    const end = max();
    const free = mode === 'coast' || mode === 'land';
    if (free) {
      for (let left = dt; left > 0; left -= 1 / 240) {
        const d = Math.min(left, 1 / 240);
        const out = pos < 0 ? pos : pos > end ? pos - end : 0;
        if (out) {
          // Past the stop there is only a stiff spring.
          vel += (-520 * out - 22 * vel) * d;
        } else if (mode === 'coast') {
          vel *= Math.exp(-2.4 * d);
          if (Math.abs(vel) < 9) mode = 'land';
        } else {
          const home = clamp(Math.round(pos + vel * 0.03), 0, end);
          vel += (420 * (home - pos) - 30 * vel) * d;
        }
        const was = pos;
        pos += vel * d;
        if ((was >= 0 && pos < 0) || (was <= end && pos > end)) {
          vel = clamp(vel, -90, 90);
          buzz(24);
        } else if ((was < 0 && pos >= 0) || (was > end && pos <= end)) {
          mode = 'land'; // the stop gives a little and hands back less
          vel *= 0.3;
        }
      }
      settle();
      face = detent(pos);
      if (mode === 'land' && Math.abs(vel) < 0.4 && Math.abs(pos - Math.round(pos)) < 0.01) {
        pos = face = clamp(Math.round(pos), 0, end);
        mode = 'rest';
        shown = -1;
      }
    } else if (mode === 'follow') {
      const gap = pos - face;
      vel += (300 * gap - 30 * vel) * dt;
      face += vel * dt;
      if (Math.abs(gap) < 0.02 && Math.abs(vel) < 0.5) { face = pos; vel = 0; mode = 'rest'; }
    }
    draw();
    if (mode === 'coast' || mode === 'land' || mode === 'follow' || Math.abs(face - drawn) > 1e-3) run();
  };
  const run = () => { if (!raf) { raf = requestAnimationFrame(loop); } };
  const wake = () => { if (!raf) last = performance.now(); run(); };
  b.add(() => cancelAnimationFrame(raf));

  let said = '';
  const follow = () => {
    const say = seconds(piece.time);
    if (say !== said && !piece.playing) {
      said = say;
      el.setAttribute('aria-valuenow', String(toFrame(piece.time)));
      el.setAttribute('aria-valuemax', String(max()));
      el.setAttribute('aria-valuetext', say);
    }
    if (mode === 'held') return;
    if (mode === 'coast' || mode === 'land') {
      if (toFrame(piece.time) === shown) return;
      mode = 'rest'; // someone else moved the time: let go
      vel = 0;
    }
    pos = piece.playing ? piece.time * FPS : toFrame(piece.time);
    // The pattern repeats every second, so a long jump is never more than half a turn away.
    const turns = Math.round((pos - face) / 60) * 60;
    face += turns;
    drawn += turns;
    if ((piece.playing && Math.abs(pos - face) < 4) || still.matches) {
      face = pos;
      vel = 0;
      mode = 'rest';
      cancelAnimationFrame(raf);
      raf = 0;
      draw();
    } else if (Math.abs(pos - face) > 1e-3) {
      mode = 'follow';
      wake();
    }
  };
  b.add(onTime(session, follow));

  /* ---- hand ---- */
  let id = -1;
  let x0 = 0;
  let p0 = 0;
  let trail: { x: number; t: number }[] = [];
  const grab = () => {
    if (piece.playing) halt(session);
    if (mode === 'rest' || mode === 'follow') pos = toFrame(piece.time);
    mode = 'held';
    vel = 0;
    shown = clamp(Math.round(pos), 0, max());
  };
  b.on<PointerEvent>(el, 'pointerdown', (e) => {
    if (e.button || id >= 0) return;
    id = e.pointerId;
    el.setPointerCapture(id);
    grab();
    x0 = e.clientX;
    p0 = pos;
    trail = [{ x: e.clientX, t: e.timeStamp }];
    el.classList.add('held');
  });
  b.on<PointerEvent>(el, 'pointermove', (e) => {
    if (e.pointerId !== id) return;
    const raw = p0 - (e.clientX - x0) / o.pitch;
    const end = max();
    const out = raw < 0 ? raw : raw > end ? raw - end : 0;
    const next = clamp(raw, 0, end) + Math.sign(out) * 5 * (1 - Math.exp(-Math.abs(out) / 16));
    if (out && next !== pos && (pos === clamp(pos, 0, end))) buzz(24);
    pos = next;
    trail.push({ x: e.clientX, t: e.timeStamp });
    while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
    settle();
    face = out ? pos : detent(pos);
    wake();
  });
  const drop = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    el.classList.remove('held');
    const a = trail[0];
    const z = trail[trail.length - 1];
    const idle = e.timeStamp - z.t > 80;
    vel = idle || z.t === a.t ? 0 : clamp(((a.x - z.x) / (z.t - a.t)) * 1000 / o.pitch, -900, 900);
    if (still.matches) vel = 0;
    if (pos < 0 || pos > max()) vel = clamp(vel, -60, 60);
    mode = 'coast';
    wake();
  };
  b.on(el, 'pointerup', drop);
  b.on(el, 'pointercancel', drop);
  let rolled = 0;
  b.on<WheelEvent>(el, 'wheel', (e) => {
    e.preventDefault();
    if (piece.playing) halt(session);
    rolled += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 16 : 1);
    const n = Math.trunc(rolled / 24);
    if (!n) return;
    rolled -= n * 24;
    seek(session, (toFrame(piece.time) + n) / FPS);
  }, { passive: false });

  sized(el, b, (w, hh) => { W = w; H = hh; pal.read(); look = ''; draw(); });
  return { el, destroy: b.empty };
}
