import { clamp, fontAt, mix, smooth } from '../../core';
import { mastCast } from './letters';
import type { MastPage } from './page';

/** One instant of the choreography. Every number is a place in the page, so any mixture of two of them is a page as well. */
export interface MastState {
  /** Weight on the title: 0 stands at full height, 1 is pressed into the strip. A little more or less is spring. */
  load: number;
  /** Width of the title: 0 from margin to margin, 1 as the font has it. */
  narrow: number;
  /** Lines of the contents that have been drawn up into the navigation. */
  roll: number;
  /** The picture: 0 its crop on the cover, 1 the full page, 2 the camera has moved in. */
  open: number;
  /** The red line: 0 the edge of the page below, 1 under the one item. */
  rule: number;
  /** The text: 0 below the page, 1 in place. */
  lead: number;
  /** Degrees by which the arriving slab is out of level. */
  tilt: number;
  /** Has this line of text come to lie on the one before it? 0..1 */
  stack: (row: number) => number;
}
export interface MastInk { ground: string; ink: string; soft: string; hair: string; red: string; font: string; small: string }

/** Where the line lies. */
export const mastLine = (p: MastPage, s: MastState) => p.strip + (p.line - p.strip) * (1 - s.load);
export const mastEdge = (p: MastPage, s: MastState) => mix(p.H, p.band, s.lead) + (mastLine(p, s) - p.strip) * clamp(s.lead);

export function mastScene(c: CanvasRenderingContext2D, dot: number, p: MastPage, s: MastState, k: MastInk, picture: HTMLCanvasElement) {
  const { W, H, m, small } = p;
  const L = mastLine(p, s), open = clamp(s.open), lead = clamp(s.lead), rule = clamp(s.rule);
  const angle = (s.tilt * Math.PI) / 180, slope = lead > 0 ? 0 : Math.tan(angle);
  const flat = () => c.setTransform(dot, 0, 0, dot, 0, 0);
  const level = (y: number, a: number) => { flat(); if (a) { c.translate(W / 2, y); c.rotate(a); c.translate(-W / 2, -y); } };
  flat();
  c.fillStyle = k.ground;
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';

  /* ---- the slab below the line: meta, picture, contents ---- */
  const thick = mix(p.rule, p.hair, rule), over = Math.abs(slope) * W + 2;
  level(L, Math.atan(slope));
  if (open < 1) {
    c.font = fontAt(k.small, small);
    c.fillStyle = k.ink;
    for (const q of p.meta) c.fillText(q.text, q.x, L + p.rule + p.metaH * 0.56);
  }
  const x0 = mix(m, 0, open), x1 = mix(p.cropR, W, open), y0 = L + mix(p.rule + p.metaH, 0, open), y1 = mastEdge(p, s);
  if (x1 > x0 && y1 > y0) {
    const zoom = mix(1.24, 1.05, open) + Math.max(0, s.open - 1) * 0.045;
    const iw = W * zoom, ih = (H - p.strip) * zoom, bottom = lead > 0 ? y1 + over : H + over;
    // The picture stays centred in its window, whatever part of it the window shows.
    const mx = (x0 + x1) / 2, my = (Math.max(y0, 0) + Math.min(y1, H)) / 2;
    // On the cover a little lower: that is where most pictures have their subject.
    const left = Math.min(x0, mx - iw / 2), up = clamp(my - ih * mix(0.62, 0.52, open), Math.min(bottom, H) - ih, y0);
    c.save();
    c.beginPath();
    c.rect(x0, y0, x1 - x0, bottom - y0);
    c.clip();
    c.imageSmoothingQuality = 'high';
    c.drawImage(picture, left, up, iw, ih);
    c.restore();
  }

  const { items } = p, n = items.length;
  const cur = Math.min(n, Math.floor(s.roll + 1e-6)), f = clamp(s.roll - cur);
  const shut = smooth(0, 0.7, f), aside = smooth(0, 0.62, f), rise = smooth(0.28, 1, f);
  // On a phone the navigation has a row of its own, just above the line, and goes with it.
  const navY = p.tall ? L - (p.strip - p.navY) : p.navY;
  const table = L + p.rule + p.metaH + p.list * 0.76;
  const row = (i: number) => table + (i - cur - (i > cur ? rise : 0)) * p.rowH;
  const entry = (i: number, x: number, right: number, y: number, size: number, on: boolean) => {
    const it = items[i];
    c.font = fontAt(k.small, size);
    c.fillStyle = on ? k.red : k.ink;
    c.fillText(it.name, x, y);
    if (!it.page) return;
    c.fillStyle = on ? k.red : k.soft;
    c.textAlign = 'right';
    c.fillText(it.page, right, y);
    c.textAlign = 'left';
  };
  const kept = (i: number) => !Number.isNaN(items[i].x);
  const here = p.here;
  for (let i = cur; i < n; i++) {
    if (i === cur && f > 0 && kept(i)) continue;
    const y = row(i) - (i === cur ? rise * (table - navY + small * 2) : 0);
    entry(i, p.listX, W - m, y, p.list, i === here);
    c.fillStyle = k.hair;
    c.fillRect(p.listX, y + p.ruleY, W - m - p.listX, Math.max(1 / dot, 0.75));
  }

  /* ---- the text ---- */
  if (lead > 0) {
    level(y1, angle);
    c.fillStyle = k.ground;
    c.fillRect(-W * 0.1, y1, W * 1.2, H + over);
    c.fillStyle = k.ink;
    if (p.headline.text) {
      c.font = fontAt(k.font, p.headline.size);
      c.fillText(p.headline.text, p.headline.x, y1 + p.headline.y + (1 - s.stack(0)) * p.leading * 0.9);
    }
    c.font = fontAt(k.small, p.text);
    for (const l of p.lines) {
      const loose = 1 - s.stack(l.order);
      c.fillText(l.text, l.x, y1 + l.y + loose * p.leading * (0.6 + l.row * 0.5));
    }
  }

  /* ---- the strip ---- */
  flat();
  c.fillStyle = k.ground;
  c.beginPath();
  c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, L + (slope * W) / 2); c.lineTo(0, L - (slope * W) / 2);
  c.fill();

  // The navigation grows leftwards from the margin; what stands in its way has to move.
  let edge = W - m, free = W;
  const gap = p.navGap;
  if (cur < n && f > 0 && kept(cur)) edge -= aside * (items[cur].smallW + gap);
  for (let i = cur - 1; i >= 0; i--) {
    if (!kept(i)) continue;
    const x = edge - items[i].smallW;
    entry(i, x, edge, navY, small, i === here);
    free = x;
    edge = x - gap;
  }
  if (free === W && cur < n && kept(cur)) free = W - m + gap - aside * (items[cur].smallW + gap);

  /* ---- the title ---- */
  const press = clamp(s.load), top = mix(m, p.headTop, press), rest = p.strip - p.headTop - p.headH;
  // The space under the feet opens at the end, or as soon as the first word of the navigation needs it.
  const pad = Math.max(rest * smooth(0.62, 1, press), p.tall ? Math.min(rest, small * 2.35) * smooth(0, 0.5, s.roll) : 0);
  const foot = (x: number) => L - pad + slope * (x - W / 2);
  // Rounds are drawn a little deeper than flat feet; what dips below the line stays behind it.
  c.save();
  c.beginPath();
  c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, L + thick / 2 + (slope * W) / 2); c.lineTo(0, L + thick / 2 - (slope * W) / 2);
  c.clip();
  c.fillStyle = k.ink;
  c.beginPath();
  const count = p.rows.length, tall = Math.max(1, L - pad - top), air = count > 1 ? (p.rowGap * tall) / (p.line - m) : 0;
  const go = clamp(s.narrow, -0.02, 1.2), side = count > 1 ? smooth(0, 0.7, go) : go, up = count > 1 ? smooth(0.55, 1, go) : 0;
  p.rows.forEach((r, i) => {
    const natural = (r.w / r.h) * p.headH, x = mix(m, p.headX[i], count > 1 ? smooth(0.2, 0.7, go) : 0);
    let w = mix(W - m * 2, natural, side);
    if (!p.tall) w = Math.max(natural * Math.min(1, side + 0.2), Math.min(w, free - small * 1.7 - x));
    const h = (tall - air * (count - 1)) / count, from = mix(i * (h + air), 0, up), to = mix(i * (h + air) + h, tall, up);
    mastCast(c, r, x, w, top + from, (at) => { const d = foot(at) - top; return top + (to / tall) * d; });
  });
  c.fill();
  c.restore();

  /* ---- the line, and what crosses it ---- */
  const target = items[here];
  if (target && kept(here)) {
    // The end that has the longer way leaves first.
    const a = mix(-over, target.x, rule), b = mix(W + over, target.x + target.smallW, rule);
    c.fillStyle = k.red;
    level(L, Math.atan(slope));
    c.fillRect(a, L - thick * rule, b - a, thick);
  }
  flat();
  if (cur < n && f > 0 && kept(cur)) {
    const it = items[cur], size = mix(p.list, small, shut), right = W - m;
    entry(cur, mix(p.listX, right - it.smallW, shut), right, mix(table, navY, rise), size, cur === here);
    c.fillStyle = k.hair;
    const from = mix(p.listX, right, smooth(0, 0.55, f));
    if (from < right) c.fillRect(from, table + p.ruleY, right - from, Math.max(1 / dot, 0.75));
  }
}
