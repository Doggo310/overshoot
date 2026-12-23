import { ease, type Key, type Track } from '../../../src/core';
import type { Session } from '../session';
import { h, spring } from '../lib/dom';
import { key } from './controls';
import { icons } from './icons';
import {
  FPS, UI, bag, buzz, clamp, fade, fitCanvas, flat, onFrame, onTime, openDefault, openSegment, palette, perFrame, pressable, audition, seconds, seek, sized, stroke, toFrame, TWOS,
} from './util';

/** Fired on the timeline when someone taps a segment, so a narrow layout can bring up the curve. */
export const OPEN_CURVE = 'bench:curve';

const HEAD = 54; //   ruler and marks together: one 54 px strip to put a thumb on
const RULER = 26;
const PAD = 18;
const RAIL = 10; //   where the keys sit inside a row
const SKIRT = 6; //   from the keys down to the bodies
const LANES = 24; //  up to here every unit gets its own step

type Hit =
  | { kind: 'scrub' }
  | { kind: 'mark'; t: number }
  | { kind: 'span'; which: 'hold' | 'end' }
  | { kind: 'key'; track: string; index: number }
  | { kind: 'bar'; track: string; index: number }
  | { kind: 'each'; track: string }
  | { kind: 'pan' };

export function createTimeline(session: Session) {
  const b = bag();
  const { piece } = session;
  const back = h('canvas');
  const front = h('canvas');
  const view = h('div.bn-tl-view', null, back, front);
  const labels = h('div.bn-tl-labels');
  const fitKey = key(b, '顯示全長', icons.fit(), () => fitOrFocus(), 'bn-fit');
  const names = h('div.bn-tl-names', null, h('div.bn-tl-corner', null, fitKey), h('div.bn-tl-clip', null, labels));
  const el = h('div.bn-timeline', { role: 'group', 'aria-label': '時間軸' }, names, view);

  let W = 0;
  let H = 0;
  let t0 = 0; //    time at the left edge
  let pps = 100; // pixels per second
  let fitted = true;
  let scroll = 0;
  let rowH = 36;
  let coarse = false;
  let hover: Hit | null = null;
  const pal = palette(el, b, () => { stale(); });
  const replay = audition(session);

  const score = () => piece.score;
  const ids = () => Object.keys(score().tracks);
  const unitsOf = (t: Track) => Math.max(1, Math.round(t.count ?? piece.units));
  const staggered = (t: Track) => t.each !== undefined && unitsOf(t) > 1;
  const lag = (t: Track) => (staggered(t) ? t.each! : 0);
  const X = (t: number) => PAD + (t - t0) * pps;
  const T = (x: number) => (x - PAD) / pps + t0;
  const rowY = (i: number) => HEAD + i * rowH - scroll;
  const length = () => Math.max(score().end, piece.duration);
  const fitPps = () => Math.max(10, (W - PAD * 2 - (coarse ? 6 : 14)) / Math.max(0.1, length()));
  const maxScroll = () => Math.max(0, ids().length * rowH - (H - HEAD));

  /* ---- drawing: what only changes with the score ---- */
  const shapes = new Map<string, Float32Array>();
  /** Speed of an ease at 64 points, 1 = average. */
  function speed(e: Key['e']): Float32Array {
    const id = JSON.stringify(e ?? 'linear');
    let s = shapes.get(id);
    if (!s) {
      s = new Float32Array(65);
      if (e !== 'hold') for (let i = 0; i <= 64; i++) {
        const a = Math.max(0, i / 64 - 1 / 128);
        const z = Math.min(1, i / 64 + 1 / 128);
        s[i] = Math.abs(ease(e, z) - ease(e, a)) / (z - a);
      }
      if (shapes.size > 300) shapes.clear();
      shapes.set(id, s);
    }
    return s;
  }

  const paint = () => {
    if (!W || !H) return;
    const { c } = pal;
    const g = fitCanvas(back, W, H);
    const s = score();
    const list = ids();
    const px = 1;
    const open = openSegment(session);
    const xEnd = X(s.end);
    const xHold = X(s.hold);

    /* Past the end there is nothing: the well shows. */
    g.fillStyle = c.well;
    g.globalAlpha = 0.45;
    if (xEnd < W) g.fillRect(Math.max(0, xEnd), HEAD, W, H);
    if (X(0) > 0) g.fillRect(0, HEAD, X(0), H);
    g.globalAlpha = 1;

    /* Rows. */
    g.save();
    g.beginPath();
    g.rect(0, HEAD, W, H - HEAD);
    g.clip();
    list.forEach((id, i) => {
      const y = rowY(i);
      if (y > H || y + rowH < HEAD) return;
      if (open?.id === id) { g.fillStyle = c.raised; g.globalAlpha = 0.55; g.fillRect(0, y, W, rowH); g.globalAlpha = 1; }
      track(g, id, s.tracks[id], y, open?.id === id ? open.index : -1);
      g.fillStyle = c.line;
      g.fillRect(0, y + rowH - px, W, px);
      g.fillStyle = c.edge;
      g.fillRect(0, y + rowH, W, px);
    });
    /* Marks run down through the rows; hold as well, dashed. */
    g.fillStyle = c.ink;
    for (const m of s.marks ?? []) { g.globalAlpha = 0.2; g.fillRect(Math.round(X(m.t)), HEAD, 1, H); }
    g.globalAlpha = 0.45;
    for (let y = HEAD; y < H; y += 6) g.fillRect(Math.round(xHold), y, 1, 3);
    g.fillRect(Math.round(xEnd), HEAD, 1, H);
    g.globalAlpha = 1;
    g.restore();

    ruler(g);
    flags(g);
    g.fillStyle = c.line;
    g.fillRect(0, HEAD - 1, W, 1);
    g.fillStyle = c.edge;
    g.fillRect(0, HEAD, W, 1);
  };

  function track(g: CanvasRenderingContext2D, id: string, t: Track, y: number, openAt: number) {
    const { c } = pal;
    const keys = t.keys;
    if (!keys.length) return;
    const n = unitsOf(t);
    const each = lag(t);
    const lanes = each ? Math.min(n, LANES) : 1;
    const top = y + RAIL + SKIRT;
    const height = rowH - RAIL - SKIRT - 4;
    const lane = height / lanes;
    const stepUnits = lanes > 1 ? (n - 1) / (lanes - 1) : 0;
    const smoothShear = each !== 0 && n > LANES;

    /* Fastest moment of the track = full lane height. The root keeps slow drifts visible. */
    let peak = 1e-9;
    for (let j = 0; j < keys.length - 1; j++) {
      const rate = Math.abs(keys[j + 1].v - keys[j].v) / Math.max(1e-3, keys[j + 1].t - keys[j].t);
      const v = speed(keys[j].e);
      for (let k = 0; k < 65; k++) peak = Math.max(peak, v[k] * rate);
    }

    for (let j = 0; j < keys.length - 1; j++) {
      const a = keys[j];
      const z = keys[j + 1];
      const xa = X(a.t);
      const w = X(z.t) - xa;
      const shear = each * (n - 1) * pps;
      if (Math.max(xa + w, xa + w + shear) < 0 || Math.min(xa, xa + shear) > W) continue;
      const rate = Math.abs(z.v - a.v) / Math.max(1e-3, z.t - a.t);
      const v = speed(a.e);
      const picked = j === openAt;
      const samples = clamp(Math.round(w), 4, 64);

      if (smoothShear) {
        /* Too many units for steps: one slanted body, shaded by speed. */
        const grad = g.createLinearGradient(xa, 0, xa + w, 0);
        for (let k = 0; k <= 16; k++) {
          const q = Math.sqrt((v[k * 4] * rate) / peak);
          grad.addColorStop(k / 16, fade(c.ink, 0.14 + q * 0.7));
        }
        g.save();
        g.transform(1, 0, shear / height, 1, -(shear / height) * top, 0);
        g.fillStyle = grad;
        g.fillRect(xa, top, Math.max(1, w), height);
        g.restore();
      } else {
        const gap = lane > 5 ? 1 : 0;
        g.fillStyle = c.ink;
        g.globalAlpha = picked ? 0.2 : lane < 5 ? 0.2 : 0.12;
        for (let l = 0; l < lanes; l++) g.fillRect(xa + each * l * stepUnits * pps, top + l * lane, Math.max(1, w), lane - gap);
        g.globalAlpha = picked ? 1 : 0.7;
        g.beginPath();
        for (let l = 0; l < lanes; l++) {
          const x = xa + each * l * stepUnits * pps;
          const base = top + (l + 1) * lane - gap;
          g.moveTo(x, base);
          for (let k = 0; k <= samples; k++) {
            const q = Math.sqrt((v[Math.round((k / samples) * 64)] * rate) / peak);
            g.lineTo(x + (k / samples) * w, base - Math.max(rate ? 0.75 : 0, q * (lane - gap)));
          }
          g.lineTo(x + w, base);
          g.closePath();
        }
        g.fill();
        g.globalAlpha = 1;
        if (a.e === 'hold') { g.fillStyle = c.ink; g.fillRect(xa + w - 1.5, top, 1.5, height); }
      }

      /* The animator's timing chart, on the line between two keys: a tick for every second frame. */
      const mid = y + RAIL;
      g.fillStyle = c.ink;
      g.globalAlpha = picked ? 0.9 : 0.5;
      g.fillRect(xa, mid - 0.5, w, 1);
      if (w > 26 && a.e !== 'hold') {
        const count = ((z.t - a.t) * FPS) / TWOS;
        const every = Math.max(1, Math.ceil(count / (w / 3)));
        for (let f = every; f < count - 0.3; f += every) {
          const q = ease(a.e, f / count);
          const r = q < 0 || q > 1 ? 2 : 4; // outside the two poses: small
          g.fillRect(xa + q * w - 0.5, mid - r, 1, r * 2);
        }
      }
      g.globalAlpha = 1;
    }

    /* The stagger handle: a tab on the last unit. */
    if (staggered(t)) {
      const last = keys[keys.length - 1].t;
      const x = X(last + each * (n - 1));
      const yb = top + height;
      const hot = hover?.kind === 'each' && hover.track === id;
      g.strokeStyle = g.fillStyle = c.ink;
      g.globalAlpha = hot ? 1 : 0.7;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(X(last), y + RAIL + 5);
      g.lineTo(X(last), top);
      g.moveTo(x + 0.5, yb - 0.5);
      g.lineTo(x + 7, yb - 0.5);
      g.stroke();
      g.fillRect(x + 7, yb - 7, hot ? 5 : 4, 7);
      g.fillRect(x + 13, yb - 5, 1.5, 5);
      g.globalAlpha = 1;
    }
    /* What falls past the end will never be seen: hatch it. */
    const over = keys[keys.length - 1].t + Math.max(0, each) * (n - 1);
    const xEnd = X(score().end);
    if (over > score().end + 1e-4 && xEnd < W) {
      g.save();
      g.beginPath();
      g.rect(xEnd, top - 1, Math.min(W, X(over)) - xEnd, height + 2);
      g.clip();
      g.fillStyle = c.now;
      g.globalAlpha = 0.28;
      g.fillRect(xEnd, top - 1, W, height + 2);
      g.globalAlpha = 0.9;
      g.strokeStyle = c.now;
      g.lineWidth = 1.5;
      g.beginPath();
      for (let x = xEnd - height; x < Math.min(W, X(over)); x += 5) { g.moveTo(x, top + height + 1); g.lineTo(x + height, top - 1); }
      g.stroke();
      g.restore();
    }
    /* Where an edited key used to be. */
    const was = session.edit()?.tracks?.[id]?.keys && !session.comparing() ? session.original().tracks[id]?.keys : undefined;
    if (was?.length === keys.length) was.forEach((k, j) => {
      if (Math.abs(k.t - keys[j].t) < 1e-3) return;
      const x = Math.round(X(k.t));
      g.fillStyle = c.ink;
      g.globalAlpha = 0.55;
      g.fillRect(x, y + RAIL - 6, 1, 12);
      g.fillRect(Math.min(x, X(keys[j].t)), y + RAIL - 6, Math.abs(X(keys[j].t) - x), 1);
      g.globalAlpha = 1;
    });
    keys.forEach((k, j) => diamond(g, X(k.t), y + RAIL, 5, openAt >= 0 && (j === openAt || j === openAt + 1)));
  }

  function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number, on: boolean) {
    if (x < -10 || x > W + 10) return;
    const { c } = pal;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fillStyle = on ? c.ink : c.raised;
    g.fill();
    g.strokeStyle = c.ink;
    g.lineWidth = 1.25;
    g.stroke();
  }

  function ruler(g: CanvasRenderingContext2D) {
    const { c } = pal;
    g.fillStyle = c.panel;
    g.fillRect(0, 0, W, HEAD);
    const frame = pps / FPS;
    // Steps in frames that read as round decimals: 0.05, 0.1, 0.2, 0.5, 1 …
    const minor = [1, 3, 6, 30, 60, 300].find((f) => f * frame >= 5) ?? 600;
    const major = [3, 6, 12, 30, 60, 120, 300, 600].find((f) => f * frame >= 46 && f % minor === 0) ?? 600;
    const a = Math.max(0, Math.floor(T(0) * FPS / minor) * minor);
    const z = Math.min(Math.ceil(T(W) * FPS), toFrame(length()) + 600);
    g.font = `12px ${UI}`;
    g.textBaseline = 'alphabetic';
    for (let f = a; f <= z; f += minor) {
      const x = Math.round(X(f / FPS));
      const big = f % major === 0;
      g.fillStyle = c.ink;
      g.globalAlpha = big ? 0.8 : f % (major / 2) === 0 ? 0.5 : 0.3;
      const len = big ? 9 : f % (major / 2) === 0 ? 6 : 4;
      g.fillRect(x, RULER - len, 1, len);
      if (big) {
        g.globalAlpha = 1;
        g.fillStyle = f % 60 ? c.ink3 : c.ink;
        g.fillText(`${+(f / FPS).toFixed(2)}`, x + 4, RULER - 8);
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = c.line;
    g.fillRect(0, RULER, W, 1);
    g.fillStyle = c.edge;
    g.fillRect(0, RULER + 1, W, 1);
  }

  /* Flags for marks, brackets for hold and end. Labels give way to each other from left to right. */
  function flags(g: CanvasRenderingContext2D) {
    const { c } = pal;
    const s = score();
    g.font = `12px ${UI}`;
    g.textBaseline = 'middle';
    const y = RULER + 14;
    type Flag = { x: number; text: string; span?: 'hold' | 'end' };
    const all: Flag[] = [
      ...(s.marks ?? []).map((m) => ({ x: X(m.t), text: m.label })),
      { x: X(s.hold), text: '定格', span: 'hold' as const },
      { x: X(s.end), text: '結束', span: 'end' as const },
    ].sort((p, q) => p.x - q.x);
    const taken: { l: number; r: number; own: Flag }[] = all.map((f) => ({ l: f.x - 3, r: f.x + 8, own: f }));
    const free = (l: number, r: number, own: Flag) => l > 1 && r < W - 1 && taken.every((q) => q.own === own || r < q.l || l > q.r);
    // Handles are named first: they are what you can take hold of.
    for (const f of [...all].sort((p, q) => Number(!!q.span) - Number(!!p.span))) {
      if (f.x < -60 || f.x > W + 60) continue;
      const w = g.measureText(f.text).width;
      const x = Math.round(f.x);
      g.fillStyle = c.ink;
      if (f.span) {
        const hot = hover?.kind === 'span' && hover.which === f.span;
        g.globalAlpha = hot ? 1 : 0.85;
        g.fillRect(x, RULER + 2, 2, HEAD - RULER);
        const dir = f.span === 'end' ? -1 : 1;
        g.beginPath(); // a bracket that leans over what it closes
        g.moveTo(x + (dir > 0 ? 2 : 0), RULER + 7);
        g.lineTo(x + (dir > 0 ? 2 : 0) + dir * 6, RULER + 14);
        g.lineTo(x + (dir > 0 ? 2 : 0), RULER + 21);
        g.fill();
      } else {
        g.globalAlpha = 0.85;
        g.fillRect(x, RULER + 6, 1, HEAD - RULER - 6);
        g.beginPath();
        g.moveTo(x, RULER + 6);
        g.lineTo(x + 6, RULER + 9.5);
        g.lineTo(x, RULER + 13);
        g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = f.span ? c.ink : c.ink2;
      const off = f.span ? 12 : 9;
      const right: [number, number] = [f.x + off, f.x + off + w];
      const left: [number, number] = [f.x - off - w + (f.span ? 0 : 4), f.x - off + (f.span ? 0 : 4)];
      const spot = (f.span === 'end' ? [left, right] : [right, left]).find(([l, r]) => free(l - 3, r + 3, f));
      if (!spot) continue;
      g.fillText(f.text, spot[0], y + 0.5);
      taken.push({ l: spot[0], r: spot[1], own: f });
    }
  }

  /* ---- drawing: what moves with time and hand ---- */
  const grab = spring(0, () => over(), { stiffness: 700, damping: 24 });
  b.add(grab.stop);
  let bubble: { x: number; y: number; text: string; sub: string } | null = null;
  let snapX: number | null = null;
  let heldKey: { track: string; index: number } | null = null;

  function over() {
    if (!W || !H) return;
    const { c } = pal;
    const g = fitCanvas(front, W, H);
    const now = piece.time;
    const s = score();
    const x = X(now);

    if (hover?.kind === 'key' && !heldKey) {
      const t = s.tracks[hover.track];
      const i = ids().indexOf(hover.track);
      if (t?.keys[hover.index] && rowY(i) + RAIL > HEAD) diamond(g, X(t.keys[hover.index].t), rowY(i) + RAIL, 7, true);
    }
    if (snapX !== null) {
      g.fillStyle = c.ink;
      g.fillRect(Math.round(snapX), RULER, 1, H);
    }

    g.fillStyle = c.now;
    /* Every unit under way right now lights up where the playhead crosses it. */
    g.save();
    g.beginPath();
    g.rect(0, HEAD, W, H - HEAD);
    g.clip();
    ids().forEach((id, i) => {
      const t = s.tracks[id];
      const y = rowY(i);
      if (y > H || y + rowH < HEAD) return;
      const n = unitsOf(t);
      const each = lag(t);
      const lanes = each ? Math.min(n, LANES) : 1;
      const lane = (rowH - RAIL - SKIRT - 4) / lanes;
      for (let l = 0; l < lanes; l++) {
        const local = now - each * (lanes > 1 ? (l * (n - 1)) / (lanes - 1) : 0);
        if (t.keys.length < 2 || local < t.keys[0].t || local >= t.keys[t.keys.length - 1].t) continue;
        g.fillRect(x - 3, y + RAIL + SKIRT + l * lane, 6, Math.max(1, lane - (lane > 5 ? 1 : 0)));
      }
    });
    g.restore();
    /* The signal colour is weak against a light panel: a dark casing carries the contrast. */
    g.fillStyle = c.ink;
    g.fillRect(x - 1.75, 12, 3.5, H);
    g.fillStyle = c.now;
    g.fillRect(x - 0.75, 12, 1.5, H);
    g.strokeStyle = c.ink;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 6, 1);
    g.lineTo(x + 6, 1);
    g.lineTo(x + 6, 10);
    g.lineTo(x, 17);
    g.lineTo(x - 6, 10);
    g.closePath();
    g.stroke();
    g.fill();

    if (heldKey && grab.value > 0.01) {
      const t = s.tracks[heldKey.track];
      const i = ids().indexOf(heldKey.track);
      const k = t?.keys[heldKey.index];
      if (k) diamond(g, X(k.t), rowY(i) + RAIL, 5 + grab.value * 4, true);
    }
    if (bubble) balloon(g, bubble);
  }

  function balloon(g: CanvasRenderingContext2D, q: NonNullable<typeof bubble>) {
    const { c } = pal;
    g.font = `700 14px ${UI}`;
    const w1 = g.measureText(q.text).width;
    g.font = `12px ${UI}`;
    const w2 = q.sub ? g.measureText(q.sub).width + 8 : 0;
    const w = w1 + w2 + 18;
    const hh = 28;
    const bx = clamp(q.x - w / 2, 2, W - w - 2);
    const by = Math.max(1, q.y - hh - (coarse ? 34 : 14) - grab.value * 2);
    g.fillStyle = c.ink;
    g.fillRect(bx, by, w, hh);
    g.beginPath();
    g.moveTo(q.x - 5, by + hh);
    g.lineTo(q.x + 5, by + hh);
    g.lineTo(q.x, by + hh + 6);
    g.fill();
    g.fillStyle = c.ground;
    g.textBaseline = 'middle';
    g.font = `700 14px ${UI}`;
    g.fillText(q.text, bx + 9, by + hh / 2 + 1);
    g.font = `12px ${UI}`;
    g.globalAlpha = 0.8;
    if (q.sub) g.fillText(q.sub, bx + 9 + w1 + 8, by + hh / 2 + 1);
    g.globalAlpha = 1;
  }

  const redraw = perFrame(b, () => { paint(); over(); });
  const stale = () => { pal.read(); redraw(); };

  /* ---- view ---- */
  function look(nextT0: number, nextPps: number) {
    const lo = fitPps();
    pps = clamp(nextPps, lo, FPS * 26);
    const span = (W - PAD * 2) / pps;
    t0 = clamp(nextT0, 0, Math.max(0, length() + 14 / pps - span));
    fitted = pps <= lo * 1.001;
    if (fitted) t0 = 0;
    const face = fitted ? 'zoom' : 'fit';
    if (fitKey.dataset.face !== face) {
      fitKey.dataset.face = face;
      fitKey.replaceChildren(icons[face]());
      const say = fitted ? '放大選取區段' : '顯示全長';
      fitKey.setAttribute('aria-label', say);
      fitKey.title = say;
    }
    redraw();
  }
  /** Zoom around the time under x. */
  const zoomAt = (x: number, k: number) => {
    const t = T(x);
    const next = clamp(pps * k, fitPps(), FPS * 26);
    look(t - (x - PAD) / next, next);
  };
  let fly: { t0: number; pps: number; t1: number; p1: number } | null = null; // p1 = 0: the whole length
  const flight = spring(1, (p) => {
    if (!fly) return;
    const to = fly.p1 || fitPps();
    look(fly.t0 + (fly.t1 - fly.t0) * p, p === 1 ? to : fly.pps * (to / fly.pps) ** p);
    if (p === 1) fly = null;
  }, { stiffness: 320, damping: 35 });
  b.add(flight.stop);
  const flyTo = (t1: number, p1: number) => {
    fly = { t0, pps, t1, p1 };
    flight.jump(0);
    flight.to(1);
  };
  function fitOrFocus() {
    if (!fitted) return flyTo(0, 0);
    const s = openSegment(session);
    if (!s) return;
    const a = s.keys[s.index].t;
    const z = s.keys[s.index + 1].t;
    const p = clamp((W - PAD * 2) / ((z - a) * 1.7), fitPps() * 1.6, FPS * 20);
    flyTo(Math.max(0, (a + z) / 2 - (W - PAD * 2) / p / 2), p);
  }

  /* ---- labels, and keys for people without a pointer ---- */
  const rows = new Map<string, { el: HTMLElement; name: HTMLElement; undo: HTMLElement; knob: HTMLElement; bag: ReturnType<typeof bag> }>();
  b.add(() => rows.forEach((r) => r.bag.empty()));
  function place() {
    const s = score();
    const list = ids();
    const area = H - HEAD;
    const low = coarse ? 44 : 35;
    rowH = clamp(Math.floor(area / Math.max(1, list.length)), low, 64);
    scroll = clamp(scroll, 0, maxScroll());
    view.style.touchAction = maxScroll() ? 'none' : 'pan-y';
    for (const [id, r] of rows) if (!s.tracks[id]) { r.bag.empty(); r.el.remove(); rows.delete(id); }
    const open = openSegment(session);
    const edited = session.edit()?.tracks ?? {};
    list.forEach((id, i) => {
      let r = rows.get(id);
      if (!r) {
        const own = bag();
        const name = h('span');
        const face = h('button.bn-tl-name', { type: 'button' }, h('i.bn-dot'), name);
        const undo = h('button.bn-tl-reset', { type: 'button', onclick: () => { session.resetTrack(id); buzz(12); replay.show({ track: id, index: 0, whole: true }); face.focus({ preventScroll: true }); } }, icons.reset());
        const knob = h('span.bn-tl-knob', { role: 'slider', tabindex: 0, 'aria-valuemin': 0 });
        r = { el: h('div.bn-tl-row', null, face, undo, knob), name: face, undo, knob, bag: own };
        rows.set(id, r);
        pressable(face, own);
        pressable(undo, own);
        own.on(face, 'click', () => { if (openSegment(session)?.id !== id) session.segment.set({ track: id, index: firstShaped(id) }); });
        own.on<KeyboardEvent>(knob, 'keydown', (e) => onKnob(e, id));
        own.on(knob, 'focus', () => { if (openSegment(session)?.id !== id) session.segment.set({ track: id, index: 0 }); });
      }
      const label = s.tracks[id].label;
      const dirty = id in edited;
      r.name.lastElementChild!.textContent = label;
      r.name.classList.toggle('dirty', dirty);
      r.name.classList.toggle('open', open?.id === id);
      r.name.setAttribute('aria-label', `選取「${label}」${dirty ? '，已修改' : ''}`);
      r.name.setAttribute('aria-pressed', String(open?.id === id));
      r.name.title = label;
      r.undo.hidden = !dirty;
      r.undo.setAttribute('aria-label', `還原「${label}」`);
      r.undo.title = `還原「${label}」`;
      const at = open?.id === id ? open.index : 0;
      const k = s.tracks[id].keys[at];
      if (k) {
        r.knob.setAttribute('aria-label', `${label}，第 ${at + 1} 個關鍵影格`);
        r.knob.setAttribute('aria-valuenow', String(toFrame(k.t)));
        r.knob.setAttribute('aria-valuemax', String(toFrame(length())));
        r.knob.setAttribute('aria-valuetext', seconds(k.t));
      }
      r.el.style.cssText = `top:${i * rowH}px;height:${rowH}px`;
      if (labels.children[i] !== r.el) labels.insertBefore(r.el, labels.children[i] ?? null);
    });
    labels.style.transform = `translateY(${-scroll}px)`;
  }
  /** The first segment with something to bend. */
  const firstShaped = (id: string) => {
    const { keys } = score().tracks[id];
    return Math.max(0, keys.findIndex((_, i) => i < keys.length - 1 && !flat(keys, i)));
  };
  /** Arrows move the key, up and down choose which one, Enter opens its curve. */
  let nudged = 0;
  b.add(() => clearTimeout(nudged));
  function onKnob(e: KeyboardEvent, id: string) {
    session.compare(false);
    const keys = score().tracks[id].keys;
    const at = openSegment(session)?.id === id ? openSegment(session)!.index : 0;
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) {
      retime(id, at, keys[at].t + (d * (e.shiftKey ? 10 : 1)) / FPS, keys);
      clearTimeout(nudged);
      nudged = setTimeout(() => replay.show(touching(id, at)), 420) as unknown as number;
    } else if (e.key === 'Enter') el.dispatchEvent(new CustomEvent(OPEN_CURVE, { bubbles: true }));
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') session.segment.set({ track: id, index: clamp(at + (e.key === 'ArrowDown' ? 1 : -1), 0, keys.length - 2) });
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /* ---- edits ---- */
  /** Moving a key changes the segment on each side of it: replay the one that leads into it. */
  const touching = (track: string, key: number) => {
    const keys = score().tracks[track].keys;
    const into = Math.max(0, key - 1);
    return { track, index: Math.min(key > 0 && !flat(keys, into) ? into : key, keys.length - 2) };
  };
  const retime = (id: string, i: number, t: number, from: Key[]) => {
    const lo = i ? toFrame(from[i - 1].t) + 1 : 0;
    const hi = i < from.length - 1 ? toFrame(from[i + 1].t) - 1 : 60 * 60;
    const v = onFrame(clamp(toFrame(t), lo, Math.max(lo, hi)) / FPS);
    session.setKeys(id, from.map((k, j) => (j === i ? { ...k, t: v } : k)));
    return v;
  };
  /** Whole frames, unless another key, a mark, the hold or the playhead is close by. */
  function snap(t: number, not: (track: string, index: number) => boolean): { t: number; hit: number | null } {
    const near = (coarse ? 9 : 6) / pps;
    const s = score();
    const spots = [s.hold, s.end, piece.time, ...(s.marks ?? []).map((m) => m.t)];
    for (const [id, tr] of Object.entries(s.tracks)) tr.keys.forEach((k, i) => { if (!not(id, i)) spots.push(k.t); });
    let hit: number | null = null;
    for (const p of spots) if (Math.abs(p - t) < near && (hit === null || Math.abs(p - t) < Math.abs(hit - t))) hit = p;
    return hit === null ? { t: onFrame(t), hit } : { t: onFrame(hit), hit };
  }

  /* ---- hand ---- */
  function hit(x: number, y: number, touch: boolean): Hit {
    const reach = touch ? 22 : 9;
    const s = score();
    if (y < HEAD) {
      if (y > RULER - (touch ? 10 : 0)) {
        const spans = (['hold', 'end'] as const)
          .map((which) => ({ which, d: Math.abs(x - X(s[which]) - (which === 'end' ? -4 : 4)) }))
          .sort((p, q) => p.d - q.d);
        if (spans[0].d < (touch ? 22 : 12)) return { kind: 'span', which: spans[0].which };
        const m = (s.marks ?? []).filter((k) => x > X(k.t) - 6 && x < X(k.t) + 36).at(-1);
        if (m) return { kind: 'mark', t: m.t };
      }
      return { kind: 'scrub' };
    }
    const i = Math.floor((y - HEAD + scroll) / rowH);
    const id = ids()[i];
    if (!id) return { kind: 'pan' };
    const t = s.tracks[id];
    const keys = t.keys;
    const n = unitsOf(t);
    const each = lag(t);
    const dy = y - rowY(i);
    let best = reach;
    let found: Hit | null = null;
    // On the rail the keys win; further down, the staggered bodies are in the way of nothing else.
    keys.forEach((k, j) => {
      const d = Math.abs(x - X(k.t)) + Math.max(0, dy - RAIL - 8) * (touch ? 0.35 : 0.9);
      if (d < best) { best = d; found = { kind: 'key', track: id, index: j }; }
    });
    if (staggered(t)) {
      const d = Math.abs(x - X(keys[keys.length - 1].t + each * (n - 1)) - (touch ? 16 : 9)) + Math.max(0, rowH * 0.6 - dy) * (touch ? 0.35 : 0.9);
      if (d < best) found = { kind: 'each', track: id };
    }
    if (found) return found;
    const u = clamp((dy - RAIL - SKIRT) / (rowH - RAIL - SKIRT - 4), 0, 1) * (n - 1) * each;
    const at = T(x) - u;
    const j = keys.findIndex((k, q) => q < keys.length - 1 && at >= k.t && at < keys[q + 1].t);
    return j >= 0 ? { kind: 'bar', track: id, index: j } : { kind: 'pan' };
  }
  const cursors: Record<Hit['kind'], string> = { scrub: 'ew-resize', mark: 'pointer', span: 'ew-resize', key: 'ew-resize', bar: 'pointer', each: 'ew-resize', pan: 'default' };

  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; x: number } | null = null;
  let drag: null | {
    id: number; hit: Hit; x: number; y: number; going: boolean; touch: boolean;
    keys: Key[]; each: number; t: number; scroll: number; t0: number; lastPan: number; lastAt: number; v: number;
  } = null;
  const edit = stroke(b, session);
  let snapped: number | null = null;
  let fittedBefore = true;
  const feel = (hitAt: number | null) => {
    snapX = hitAt === null ? null : X(hitAt);
    if (hitAt !== null && hitAt !== snapped) buzz(10);
    snapped = hitAt;
  };
  let glide = 0;
  b.add(() => cancelAnimationFrame(glide));

  const local = (e: PointerEvent | WheelEvent) => {
    const r = view.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const scrub = (x: number, touch: boolean) => {
    let t = T(x);
    const m = (score().marks ?? []).find((q) => Math.abs(X(q.t) - x) < (touch ? 7 : 5));
    if (m) t = m.t;
    if (m && toFrame(m.t) !== toFrame(piece.time)) buzz(12);
    seek(session, toFrame(t) / FPS);
  };

  b.on<PointerEvent>(view, 'pointerdown', (e) => {
    if (e.button) return;
    const p = local(e);
    session.compare(false); // editing always starts from the visitor's own version
    fingers.set(e.pointerId, p);
    view.setPointerCapture(e.pointerId);
    cancelAnimationFrame(glide);
    if (fingers.size === 2) {
      finish();
      const [a, z] = [...fingers.values()];
      pinch = { d: Math.max(20, Math.hypot(a.x - z.x, a.y - z.y)), x: (a.x + z.x) / 2 };
      return;
    }
    if (fingers.size > 2) return;
    fittedBefore = fitted;
    const touch = e.pointerType !== 'mouse';
    const what = hit(p.x, p.y, touch);
    const tr = 'track' in what ? score().tracks[what.track] : null;
    drag = {
      id: e.pointerId, hit: what, x: p.x, y: p.y, going: false, touch, keys: tr?.keys ?? [], each: tr?.each ?? 0,
      t: what.kind === 'span' ? score()[what.which] : 0, scroll, t0, lastPan: p.x, lastAt: e.timeStamp, v: 0,
    };
    if (what.kind === 'scrub') { drag.going = true; scrub(p.x, touch); }
    if (what.kind === 'key') { heldKey = what; hover = null; grab.to(1); }
  });

  b.on<PointerEvent>(view, 'pointermove', (e) => {
    const p = local(e);
    if (!fingers.has(e.pointerId)) {
      if (e.pointerType !== 'mouse') return;
      const next = hit(p.x, p.y, false);
      view.style.cursor = cursors[next.kind];
      if (JSON.stringify(next) !== JSON.stringify(hover)) { hover = next; redraw(); }
      return;
    }
    fingers.set(e.pointerId, p);
    if (pinch && fingers.size === 2) {
      const [a, z] = [...fingers.values()];
      const d = Math.max(20, Math.hypot(a.x - z.x, a.y - z.y));
      const x = (a.x + z.x) / 2;
      const t = T(pinch.x);
      const next = clamp((pps * d) / pinch.d, fitPps(), FPS * 26);
      look(t - (x - PAD) / next, next);
      pinch = { d, x };
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = p.x - drag.x;
    const dy = p.y - drag.y;
    if (!drag.going) {
      if (Math.hypot(dx, dy) < (drag.touch ? 6 : 3)) return;
      drag.going = true;
      const k = drag.hit;
      // On glass a bar moves only once its track is open; otherwise a finger is just looking around.
      const looking = drag.touch && ((k.kind === 'bar' && openSegment(session)?.id !== k.track) || (k.kind !== 'span' && Math.abs(dy) > Math.abs(dx) * 1.4 && maxScroll() > 0));
      if (looking || k.kind === 'mark') { drag.hit = k.kind === 'mark' ? { kind: 'scrub' } : { kind: 'pan' }; heldKey = null; grab.to(0); }
      if ('track' in drag.hit && openSegment(session)?.id !== drag.hit.track) {
        session.segment.set({ track: drag.hit.track, index: 'index' in drag.hit ? Math.min(drag.hit.index, drag.keys.length - 2) : 0 });
      }
      if (drag.hit.kind !== 'pan' && drag.hit.kind !== 'key') grab.to(1);
    }
    const d = drag;
    const w = d.hit;
    const i = 'track' in w ? ids().indexOf(w.track) : 0;
    const y = rowY(i) + RAIL;
    const frames = (n: number) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} 格` : '');
    if (w.kind === 'scrub') scrub(p.x, d.touch);
    else if (w.kind === 'pan') {
      look(d.t0 - dx / pps, pps);
      scroll = clamp(d.scroll - dy, 0, maxScroll());
      const dt = e.timeStamp - d.lastAt;
      if (dt > 0) d.v = d.v * 0.6 + ((p.x - d.lastPan) / dt) * 0.4;
      d.lastPan = p.x;
      d.lastAt = e.timeStamp;
      place();
      redraw();
    } else if (w.kind === 'key') {
      const s = snap(d.keys[w.index].t + dx / pps, (id, j) => id === w.track && j === w.index);
      feel(s.hit);
      edit.move(() => {
        const v = retime(w.track, w.index, s.t, d.keys);
        bubble = { x: X(v), y, text: seconds(v), sub: frames(toFrame(v) - toFrame(d.keys[w.index].t)) };
        over();
      });
    } else if (w.kind === 'bar') {
      const s = snap(d.keys[0].t + dx / pps, (id) => id === w.track);
      feel(s.hit);
      const by = Math.max(0, s.t) - d.keys[0].t;
      edit.move(() => {
        session.setKeys(w.track, d.keys.map((k) => ({ ...k, t: +(k.t + by).toFixed(4) })));
        bubble = { x: X(d.keys[0].t + by), y, text: seconds(d.keys[0].t + by), sub: frames(Math.round(by * FPS)) };
        over();
      });
    } else if (w.kind === 'each') {
      const n = unitsOf(score().tracks[w.track]);
      const v = clamp(Math.round((d.each + dx / pps / (n - 1)) * 200) / 200, 0, 2);
      edit.move(() => {
        session.setEach(w.track, v);
        const last = d.keys[d.keys.length - 1].t;
        const late = last + v * (n - 1) > score().end + 1e-4;
        bubble = { x: X(last + v * (n - 1)) + 9, y: y + rowH * 0.4, text: `${v.toFixed(3)} 秒`, sub: late ? '超出結束，演不完' : '逐個錯開' };
        over();
      });
    } else if (w.kind === 'span') {
      const s = snap(d.t + dx / pps, () => false);
      const sc = score();
      const v = w.which === 'hold' ? clamp(s.t, 0.1, sc.end) : Math.max(s.t, sc.hold, 0.2);
      feel(s.hit === null || Math.abs(s.hit - d.t) < 1e-4 ? null : s.hit);
      edit.move(() => {
        session.setSpan({ [w.which]: v });
        bubble = { x: X(v), y: HEAD + 30, text: seconds(v), sub: w.which === 'hold' ? '定格' : '結束' };
        over();
      });
    }
  });

  function finish() {
    if (!drag) return;
    const d = drag;
    drag = null;
    const edited = edit.end();
    const w = d.hit;
    if (edited && w.kind === 'key') replay.show(touching(w.track, w.index));
    else if (edited && (w.kind === 'bar' || w.kind === 'each')) replay.show({ track: w.track, index: 0, whole: true });
    const spanned = d.going && d.hit.kind === 'span' && d.hit.which === 'end';
    bubble = null;
    snapX = snapped = null;
    heldKey = null;
    grab.to(0);
    if (spanned && fittedBefore) flyTo(0, 0);
    redraw();
    if (d.hit.kind === 'pan' && d.going && Math.abs(d.v) > 0.15) {
      let v = d.v * 16;
      const roll = () => {
        v *= 0.94;
        look(t0 - v / pps, pps);
        if (Math.abs(v) > 0.3) glide = requestAnimationFrame(roll);
      };
      glide = requestAnimationFrame(roll);
    }
  }
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (pinch) { if (fingers.size < 2) pinch = null; return; }
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    if (!d.going && e.type === 'pointerup') {
      const w = d.hit;
      if (w.kind === 'mark') { seek(session, toFrame(w.t) / FPS); buzz(12); }
      if (w.kind === 'key' || w.kind === 'bar') {
        session.segment.set({ track: w.track, index: Math.min(w.index, d.keys.length - 2) });
        buzz(8);
        el.dispatchEvent(new CustomEvent(OPEN_CURVE, { bubbles: true }));
      }
    }
    finish();
  };
  b.on(view, 'pointerup', up);
  b.on(view, 'pointercancel', up);
  b.on(view, 'pointerleave', () => { if (hover) { hover = null; redraw(); } });
  b.on<WheelEvent>(view, 'wheel', (e) => {
    const p = local(e);
    const k = e.deltaMode ? 16 : 1;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomAt(p.x, Math.exp(-clamp(e.deltaY * k, -60, 60) * 0.008));
      return;
    }
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    const canX = !fitted && Math.abs(dx) > 0;
    const canY = maxScroll() > 0 && Math.abs(e.deltaY) > Math.abs(dx) && !e.shiftKey;
    if (!canX && !canY) return;
    e.preventDefault();
    if (canX) look(t0 + (dx * k) / pps, pps);
    if (canY) { scroll = clamp(scroll + e.deltaY * k, 0, maxScroll()); place(); redraw(); }
  }, { passive: false });

  /* ---- keep up ---- */
  let known = 0;
  b.add(
    onTime(session, () => {
      // Zoomed in, the view turns a page when the playhead reaches its edge.
      const x = X(piece.time);
      if (!fitted && !drag && !pinch && !fly && (x > W - PAD || x < 0)) {
        const span = (W - PAD * 2) / pps;
        look(piece.time - span * (piece.playing || x < 0 ? 0.08 : 0.85), pps);
      }
      over();
    }),
    session.version.watch(() => {
      const len = length();
      if (len !== known && fitted && W && !drag && !fly) look(0, fitPps());
      known = len;
      place();
      redraw();
    }),
    session.segment.watch(() => { place(); redraw(); }, false),
    session.edit.watch(() => { place(); redraw(); }, false),
    session.comparing.watch(() => { place(); redraw(); }, false),
  );
  sized(view, b, (w, hh) => {
    const was = fitted;
    W = w;
    H = hh;
    if (!w || !hh) return;
    coarse = matchMedia('(pointer: coarse)').matches || w < 420;
    el.classList.toggle('coarse', coarse);
    pal.read();
    openDefault(session);
    look(was ? 0 : t0, was ? fitPps() : pps);
    place();
    redraw();
  });
  return {
    el,
    /** Bring the open segment into view, large. */
    focus() { if (fitted) fitOrFocus(); },
    destroy: b.empty,
  };
}
