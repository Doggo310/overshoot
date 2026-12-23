import { curves, ease, type Bezier, type Ease, type Key } from '../../../src/core';
import type { Session } from '../session';
import { h, s as svg, spring } from '../lib/dom';
import { field, key, lamp } from './controls';
import { versusKey } from './versus';
import { icons } from './icons';
import {
  FPS, TWOS, UI, audition, bag, buzz, clamp, fade, fitCanvas, flat, onTime, openDefault, openSegment, palette, perFrame, pressable, sized, stroke, toFrame,
} from './util';

/** Ten ways to get from one key to the next, by the name an animator would use. */
const PRESETS: { name: string; e: Ease }[] = [
  { name: '落定', e: [...curves.settle] as unknown as Bezier },
  { name: '急停', e: [...curves.snap] as unknown as Bezier },
  { name: '搖擺', e: [...curves.swing] as unknown as Bezier },
  { name: '蓄力', e: [...curves.windup] as unknown as Bezier },
  { name: '過衝', e: [...curves.overshoot] as unknown as Bezier },
  { name: '落體', e: [...curves.fall] as unknown as Bezier },
  { name: '拋物', e: [...curves.toss] as unknown as Bezier },
  { name: '線性', e: 'linear' },
  { name: '保持', e: 'hold' },
  { name: '彈簧', e: { spring: [2.5, 0.35] } },
];
const same = (a: Ease | undefined, b: Ease) => JSON.stringify(a ?? 'linear') === JSON.stringify(b);
const isBezier = (e: Ease | undefined): e is Bezier => Array.isArray(e);
const isSpring = (e: Ease | undefined): e is { spring: readonly [number, number] } => !!e && typeof e === 'object' && 'spring' in e;
const N = 160;
const sampled = (e: Ease | undefined) => Float32Array.from({ length: N + 1 }, (_, i) => ease(e, i / N));

const PADX = 20;
const LADDER = 34;

/** Fired when someone taps the name of the segment: back to where it sits in time. */
export const OPEN_TIMELINE = 'bench:timeline';

export function createCurve(session: Session) {
  const b = bag();
  const { piece } = session;
  const el = h('div.bn-curve', { role: 'group', 'aria-label': '曲線' });
  const pal = palette(el, b, () => { pal.read(); draw(); });

  /* ---- parts ---- */
  const name = h('b');
  const detail = h('span', { 'aria-live': 'polite' });
  const title = h('button.bn-cv-title', { type: 'button', title: '在時間軸上看這一段', onclick: () => el.dispatchEvent(new CustomEvent(OPEN_TIMELINE, { bubbles: true })) }, name, detail);
  const replay = audition(session);
  const walk = (d: number) => {
    const at = openSegment(session);
    if (!at) return;
    // Flat stretches have nothing to bend: step over them.
    const all = Object.entries(piece.score.tracks)
      .flatMap(([track, t]) => t.keys.slice(1).map((_, index) => ({ track, index, dull: flat(t.keys, index) })))
      .filter((x) => !x.dull || (x.track === at.id && x.index === at.index));
    const i = all.findIndex((x) => x.track === at.id && x.index === at.index);
    const next = all[(i + d + all.length) % all.length];
    session.segment.set({ track: next.track, index: next.index });
  };
  const again = key(b, '循環此段', icons.cycle(), () => replay.loop.set((v) => !v));
  b.add(replay.loop.watch((on) => lamp(again, on)));
  const head = h('div.bn-cv-head', null, title, versusKey(b, session), again,
    key(b, '上一段', icons.left(), () => walk(-1)), key(b, '下一段', icons.right(), () => walk(1)));
  const canvas = h('canvas', { role: 'img', 'aria-label': '速度曲線' });
  const plot = h('div.bn-cv-plot', null, canvas);

  const edit = stroke(b, session);
  const patch = (k: Partial<Key>, which: 0 | 1 = 0) => {
    session.compare(false);
    const at = openSegment(session);
    if (!at) return;
    session.setKeys(at.id, at.keys.map((q, i) => (i === at.index + which ? { ...q, ...k } : q)));
  };
  const hand = { begin: () => session.begin(), done: () => { session.commit(); replay.show(); } };
  const from = field(b, { ...hand, label: '起', name: '起始值', step: 0.01, change: (v) => patch({ v }) });
  const to = field(b, { ...hand, label: '迄', name: '結束值', step: 0.01, change: (v) => patch({ v }, 1) });
  const bez = ['x1', 'y1', 'x2', 'y2'].map((name, i) => field(b, {
    ...hand, label: '', name: `控制點 ${name}`, step: 0.01, min: i % 2 ? -2 : 0, max: i % 2 ? 3 : 1,
    change: (v) => { const e = [...asBezier(current())]; e[i] = v; patch({ e: e as unknown as Bezier }); },
  }));
  const osc = field(b, { ...hand, label: '次數', name: '擺盪次數', step: 0.05, min: 0, max: 12, change: (v) => patch({ e: { spring: [v, damp()] } }) });
  const dam = field(b, { ...hand, label: '阻尼', name: '阻尼', step: 0.01, min: 0, max: 1, change: (v) => patch({ e: { spring: [count(), v] } }) });
  const fields = h('div.bn-cv-fields', null, from.el, to.el, h('i'), bez[0].el, bez[1].el, h('i'), bez[2].el, bez[3].el, osc.el, dam.el);

  const chips = PRESETS.map((p) => {
    const v = sampled(p.e);
    const y = (q: number) => 15.5 - q * 11;
    let d = `M2 ${y(0)}`;
    if (p.e === 'hold') d += `H24V${y(1)}`;
    else for (let i = 4; i <= N; i += 4) d += `L${(2 + (i / N) * 22).toFixed(1)} ${y(v[i]).toFixed(2)}`;
    const el = h('button.bn-chip', { type: 'button', title: p.name, onclick: () => apply(p.e) },
      svg('svg', { viewBox: '0 0 26 20', width: 26, height: 20, 'aria-hidden': 'true' }, svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })),
      h('span', null, p.name));
    pressable(el, b);
    return el;
  });
  el.append(head, plot, fields, h('div.bn-chips', { role: 'group', 'aria-label': '常用曲線' }, ...chips));

  /* ---- the ease in question ---- */
  const current = (): Ease | undefined => { const a = openSegment(session); return a?.keys[a.index].e; };
  const count = () => { const e = current(); return isSpring(e) ? e.spring[0] : 2; };
  const damp = () => { const e = current(); return isSpring(e) ? e.spring[1] : 0.35; };
  const asBezier = (e: Ease | undefined): Bezier => (isBezier(e) ? e : [1 / 3, 1 / 3, 2 / 3, 2 / 3]);
  function apply(e: Ease) {
    if (!same(current(), e)) { patch({ e }); buzz(10); }
    replay.show();
  }

  /*
   What is drawn chases what is true: a preset, an undo or another segment pours the line into its
   new shape. Under the finger there is no delay.
  */
  let W = 0;
  let H = 0;
  let shown: Float32Array = sampled(current());
  let start = shown;
  let goal = shown;
  let shownB = [...asBezier(current())];
  let startB = shownB;
  let goalB = shownB;
  const pour = spring(1, (p) => {
    shown = goal.map((v, i) => start[i] + (v - start[i]) * p) as Float32Array;
    shownB = goalB.map((v, i) => startB[i] + (v - startB[i]) * p);
    draw();
  }, { stiffness: 380, damping: 27 });
  let lo = -0.22; // what the plot shows, bottom and top
  let hi = 1.22;
  let floor = lo; // where those two are heading
  let ceil = hi;
  const lower = spring(lo, (v) => { lo = v; draw(); }, { stiffness: 420, damping: 40 });
  const upper = spring(hi, (v) => { hi = v; draw(); }, { stiffness: 420, damping: 40 });
  const press = spring(0, () => draw(), { stiffness: 700, damping: 24 });
  b.add(pour.stop, lower.stop, upper.stop, press.stop);

  const px = (x: number) => PADX + x * (W - PADX * 2 - LADDER);
  const py = (y: number) => H - ((y - lo) / (hi - lo)) * H;
  const ux = (x: number) => (x - PADX) / (W - PADX * 2 - LADDER);

  /** Where the spring first tops out: pull it sideways for the count, up and down for the damping. */
  const peakOf = ([n, d]: readonly [number, number]) => {
    const x = Math.min(0.96, 0.5 / (n + 0.25));
    return { x, y: ease({ spring: [n, d] }, x) };
  };

  function refresh(jump: boolean) {
    const at = openSegment(session);
    if (!at) return;
    const a = at.keys[at.index];
    const z = at.keys[at.index + 1];
    const t = piece.score.tracks[at.id];
    name.textContent = t.unit ? `${t.label}（${t.unit}）` : t.label;
    const f = toFrame(z.t) - toFrame(a.t);
    detail.textContent = `第 ${at.index + 1} 段　${((z.t - a.t)).toFixed(2)} 秒・${f} 格`;
    from.show(a.v);
    to.show(z.v);
    const e = a.e;
    const sp = isSpring(e);
    asBezier(e).forEach((v, i) => bez[i].show(v));
    if (sp) { osc.show(e.spring[0]); dam.show(e.spring[1]); }
    fields.dataset.kind = sp ? 'spring' : e === 'hold' ? 'hold' : 'bezier';
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(same(e, PRESETS[i].e) || (PRESETS[i].name === '彈簧' && sp))));

    const next = sampled(e);
    if (next.some((v, i) => v !== goal[i])) {
      start = shown;
      startB = shownB;
      goal = next;
      goalB = [...asBezier(e)];
      if (jump) pour.jump(1); else { pour.jump(0); pour.to(1); }
    } else goalB = [...asBezier(e)];
    let l = Math.min(-0.22, Math.min(...next) - 0.1);
    let u = Math.max(1.22, Math.max(...next) + 0.1);
    if (isBezier(e)) { l = Math.min(l, e[1] - 0.12, e[3] - 0.12); u = Math.max(u, e[1] + 0.12, e[3] + 0.12); }
    if (sp) u = Math.max(u, peakOf(e.spring).y + 0.42);
    if (jump) { l = Math.min(l, floor); u = Math.max(u, ceil); } // mid-drag the view only opens
    if (l !== floor) lower.to((floor = l));
    if (u !== ceil) upper.to((ceil = u));
    draw();
  }

  /* ---- picture ---- */
  function draw() {
    if (!W || !H) return;
    const g = fitCanvas(canvas, W, H);
    const { c } = pal;
    const at = openSegment(session);
    if (!at) return;
    const a = at.keys[at.index];
    const z = at.keys[at.index + 1];
    const e = a.e;
    const dur = Math.max(1e-3, z.t - a.t);
    const [x0, x1, y0, y1] = [px(0), px(1), py(0), py(1)];

    /* The box is the way from key to key; what leaves it is anticipation or overshoot. */
    g.fillStyle = c.raised;
    g.globalAlpha = 0.75;
    g.fillRect(x0, y1, x1 - x0, y0 - y1);
    g.globalAlpha = 1;
    g.save();
    g.beginPath();
    g.rect(0, 0, W - LADDER, y1);
    g.rect(0, y0, W - LADDER, H - y0);
    g.clip();
    g.strokeStyle = fade(c.ink, 0.085);
    g.lineWidth = 1;
    g.beginPath();
    for (let x = -H; x < W; x += 6) { g.moveTo(x, H); g.lineTo(x + H, 0); }
    g.stroke();
    g.restore();

    /* Uprights are real frames. */
    const frames = dur * FPS;
    const every = [1, 2, 5, 10, 30, 60].find((f) => ((x1 - x0) / frames) * f >= 7) ?? 60;
    g.fillStyle = fade(c.ink, 0.1);
    for (let f = every; f < frames - 0.01; f += every) g.fillRect(Math.round(px(f / frames)), y1, 1, y0 - y1);
    g.fillStyle = fade(c.ink, 0.5);
    for (const y of [y0, y1]) g.fillRect(0, Math.round(y), W, 1);
    g.fillStyle = fade(c.ink, 0.22);
    for (const x of [x0, x1]) g.fillRect(Math.round(x), 0, 1, H);

    g.font = `12px ${UI}`;
    g.textBaseline = 'middle';
    g.fillStyle = c.ink3;
    const over = goal.some((v) => v > 1.005);
    const under = goal.some((v) => v < -0.005);
    if (a.v === z.v) {
      g.textAlign = 'center';
      g.fillStyle = c.ink2;
      g.fillText('起迄相同，這段停著不動', (x0 + x1) / 2, (y0 + y1) / 2);
      g.textAlign = 'left';
    }
    if (y1 > 18) { g.fillStyle = over ? c.ink : c.ink3; g.fillText('過衝', 5, 11); }
    if (H - y0 > 18) { g.fillStyle = under ? c.ink : c.ink3; g.textAlign = 'right'; g.fillText('蓄力', W - LADDER - 5, H - 10); g.textAlign = 'left'; }

    /* What has left the box is filled, so you see how much of it there is. */
    const line = () => {
      g.beginPath();
      if (e === 'hold') { g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x1, y1); return; }
      for (let i = 0; i <= N; i++) g.lineTo(px(i / N), py(shown[i]));
    };
    if (e !== 'hold') {
      for (const [top, bottom] of [[0, y1], [y0, H]]) {
        g.save();
        g.beginPath();
        g.rect(x0, top, x1 - x0, bottom - top);
        g.clip();
        line();
        g.lineTo(x1, top ? y0 : y1);
        g.lineTo(x0, top ? y0 : y1);
        g.fillStyle = fade(c.ink, 0.22);
        g.fill('evenodd');
        g.restore();
      }
    }
    /* The curve it shipped with stays behind yours. */
    const was = session.edit()?.tracks?.[at.id]?.keys && !session.comparing() ? session.original().tracks[at.id]?.keys[at.index]?.e : undefined;
    if (session.edit()?.tracks?.[at.id]?.keys && !session.comparing() && !same(was, e ?? 'linear')) {
      g.beginPath();
      if (was === 'hold') { g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x1, y1); }
      else shippedLine(was).forEach((v, i) => g.lineTo(px(i / N), py(v)));
      g.strokeStyle = c.ink2;
      g.globalAlpha = 0.7;
      g.lineWidth = 1.25;
      g.setLineDash([4, 4]);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    line();
    g.strokeStyle = c.ink;
    g.lineWidth = 2.25;
    g.lineJoin = 'round';
    g.stroke();

    /* Handles. */
    if (isSpring(e)) {
      const p = peakOf(e.spring);
      const [hx, hy] = [px(p.x), py(p.y)];
      grip(g, hx, hy, held >= 0 ? press.value : 0);
      g.strokeStyle = g.fillStyle = c.ink;
      g.lineWidth = 1.25;
      const r = 13 + press.value * 3;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1], [0, 1]]) {
        g.beginPath();
        g.moveTo(hx + dx * r - dy * 3.5, hy + dy * r - dx * 3.5);
        g.lineTo(hx + dx * (r + 4), hy + dy * (r + 4));
        g.lineTo(hx + dx * r + dy * 3.5, hy + dy * r + dx * 3.5);
        g.stroke();
      }
      g.font = `12px ${UI}`;
      const plate = (text: string, x: number, y: number) => {
        const w = g.measureText(text).width;
        g.fillStyle = c.raised;
        g.fillRect(x - w / 2 - 4, y - 9, w + 8, 18);
        g.fillStyle = c.ink2;
        g.textAlign = 'center';
        g.fillText(text, x, y + 0.5);
        g.textAlign = 'left';
      };
      const side = hx + r + 54 < W - LADDER ? 1 : -1;
      plate('次數', hx + side * (r + 29), hy);
      plate('阻尼', hx, hy - r - 14 > 10 ? hy - r - 14 : hy + r + 14);
    } else if (e !== 'hold') {
      const [bx1, by1, bx2, by2] = shownB;
      const pts = [[x0, y0, px(bx1), py(by1)], [x1, y1, px(bx2), py(by2)]];
      const quiet = !isBezier(e);
      pts.forEach(([ax, ay, hx, hy], i) => {
        g.strokeStyle = c.ink2;
        g.globalAlpha = quiet ? 0.4 : 1;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(hx, hy);
        g.stroke();
        g.globalAlpha = 1;
        grip(g, hx, hy, held === i ? press.value : hot === i ? 0.35 : 0);
      });
    }
    for (const [x, y] of [[x0, y0], [x1, y1]]) { g.fillStyle = c.ink; g.fillRect(x - 3, y - 3, 6, 6); }

    /* Spacing: where the thing is on each film frame, seen from the side. */
    const lx = W - LADDER;
    g.fillStyle = c.panel;
    g.fillRect(lx, 0, LADDER, H);
    g.fillStyle = c.line;
    g.fillRect(lx, 0, 1, H);
    g.fillStyle = c.edge;
    g.fillRect(lx + 1, 0, 1, H);
    g.fillStyle = c.ink;
    g.fillRect(lx + 10, Math.min(y1, y0), 1, Math.abs(y0 - y1));
    const film = frames / TWOS;
    if (e !== 'hold') for (let f = 0; f <= film + 0.01; f++) {
      const y = py(curveAt(Math.min(1, f / film)));
      g.globalAlpha = 0.75;
      g.fillRect(lx + 10, y - 0.5, 12, 1);
    }
    g.globalAlpha = 1;
    if (H - y0 > 22) { g.fillStyle = c.ink2; g.textAlign = 'center'; g.fillText(`${TWOS}格`, lx + LADDER / 2, H - 10); g.textAlign = 'left'; g.fillStyle = c.ink; }
    g.fillRect(lx + 6, y0 - 0.75, 20, 1.5);
    g.fillRect(lx + 6, y1 - 0.75, 20, 1.5);

    /* Now: a dot per unit still on its way, the first one large. */
    const t = piece.score.tracks[at.id];
    const n = t.each ? Math.min(24, Math.max(1, t.count ?? piece.units)) : 1;
    for (let i = n - 1; i >= 0; i--) {
      const p = (piece.time - (t.each ?? 0) * i - a.t) / dur;
      const inside = p >= 0 && p < 1;
      if (i && !inside) continue;
      const q = clamp(p, 0, 1);
      const v = e === 'hold' ? (q < 1 ? 0 : 1) : curveAt(q);
      const [x, y] = [px(q), py(v)];
      g.fillStyle = g.strokeStyle = c.now;
      if (!i && inside) {
        g.globalAlpha = 0.55;
        g.fillRect(x, y - 0.5, lx - x, 1);
        g.globalAlpha = 1;
        g.fillRect(lx + 6, y - 1, 20, 2);
      }
      g.beginPath();
      g.arc(x, y, i ? 3 : 5.5, 0, 7);
      if (inside) { g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1; g.stroke(); } else { g.fillStyle = c.panel; g.fill(); g.lineWidth = 3.5; g.strokeStyle = c.ink; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = c.now; g.stroke(); }
    }

    if (held >= 0 && press.value > 0.02) readout(g, e);
  }
  let kept: { of: string; v: Float32Array } = { of: '', v: shown };
  const shippedLine = (e: Ease | undefined) => {
    const of = JSON.stringify(e ?? 'linear');
    if (kept.of !== of) kept = { of, v: sampled(e) };
    return kept.v;
  };
  const curveAt = (p: number) => {
    const i = Math.min(N - 1, Math.floor(p * N));
    return shown[i] + (shown[i + 1] - shown[i]) * (p * N - i);
  };
  function grip(g: CanvasRenderingContext2D, x: number, y: number, p: number) {
    const { c } = pal;
    g.beginPath();
    g.arc(x, y, 6 + p * 5, 0, 7);
    g.fillStyle = p > 0.5 ? c.ink : c.raised;
    g.fill();
    g.strokeStyle = c.ink;
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    g.arc(x, y, 1.5, 0, 7);
    g.fillStyle = p > 0.5 ? c.raised : c.ink;
    g.fill();
  }
  /** The numbers stay out from under the hand: top corner away from it. */
  function readout(g: CanvasRenderingContext2D, e: Ease | undefined) {
    const { c } = pal;
    const text = isSpring(e) ? `${e.spring[0].toFixed(2)} 次  ${e.spring[1].toFixed(2)}` : isBezier(e) ? `${e[held * 2].toFixed(2)}, ${e[held * 2 + 1].toFixed(2)}` : '';
    if (!text) return;
    g.font = `700 14px ${UI}`;
    g.textBaseline = 'middle';
    const w = g.measureText(text).width + 18;
    const x = last.x > (W - LADDER) / 2 ? 4 : W - LADDER - w - 4;
    g.fillStyle = c.ink;
    g.fillRect(x, 4, w, 28);
    g.fillStyle = c.ground;
    g.fillText(text, x + 9, 19);
  }

  /* ---- hand ---- */
  let held = -1; // handle index
  let hot = -1;
  let pid = -1;
  let last = { x: 0, y: 0 };
  let grabAt = { x: 0, y: 0, v: 0, per: 0 }; // offset, value then, value per pixel then
  const spots = (): [number, number][] => {
    const e = current();
    if (e === 'hold') return [];
    if (isSpring(e)) { const p = peakOf(e.spring); return [[px(p.x), py(p.y)]]; }
    const q = asBezier(e);
    return [[px(q[0]), py(q[1])], [px(q[2]), py(q[3])]];
  };
  const at = (e: PointerEvent) => {
    const r = plot.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const nearest = (p: { x: number; y: number }) => {
    let best = -1;
    let d = Infinity;
    spots().forEach(([x, y], i) => { const q = Math.hypot(x - p.x, y - p.y); if (q < d) { d = q; best = i; } });
    return { i: best, d };
  };
  b.on<PointerEvent>(plot, 'pointerdown', (e) => {
    if (e.button || pid >= 0) return;
    session.compare(false);
    const p = at(e);
    const n = nearest(p);
    if (n.i < 0) return;
    pid = e.pointerId;
    plot.setPointerCapture(pid);
    held = n.i;
    // From anywhere: the nearest handle follows the hand at a distance, so a thumb never hides it.
    const [hx, hy] = spots()[n.i];
    // The scale is the one at the moment of touching: the view may open up while the hand moves.
    const per = (hi - lo) / H;
    grabAt = { x: hx - p.x, y: p.y, v: hi - hy * per, per };
    last = p;
    press.to(1);
    buzz(8);
  });
  b.on<PointerEvent>(plot, 'pointermove', (e) => {
    const p = at(e);
    if (e.pointerId !== pid) {
      if (e.pointerType === 'mouse' && pid < 0) {
        const n = nearest(p);
        const next = n.d < 22 ? n.i : -1;
        plot.style.cursor = next >= 0 ? 'grab' : 'default';
        if (next !== hot) { hot = next; draw(); }
      }
      return;
    }
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.5) return;
    last = p;
    const cur = current();
    const x = clamp(ux(p.x + grabAt.x), 0, 1);
    let y = clamp(grabAt.v - (p.y - grabAt.y) * grabAt.per, -1, 2);
    if (isSpring(cur)) {
      const n = clamp(Math.round((0.5 / Math.max(0.04, x) - 0.25) * 20) / 20, 0.3, 12);
      const top = 0.5 / (n + 0.25);
      const k = -Math.log(clamp(y - 1, 1e-4, 1)) / top;
      const d = clamp(Math.round(((k - 2) / 10) * 100) / 100, 0, 1);
      edit.move(() => patch({ e: { spring: [n, d] } }));
      return;
    }
    // The two ends of the move are worth finding by feel.
    for (const q of [0, 1]) if (Math.abs(q - y) < 5 * grabAt.per) y = q;
    const q = [...asBezier(cur)];
    if ((y === 0 || y === 1) && q[held * 2 + 1] !== y) buzz(8);
    q[held * 2] = +x.toFixed(2);
    q[held * 2 + 1] = +y.toFixed(2);
    edit.move(() => patch({ e: q as unknown as Bezier }));
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = -1;
    if (edit.end()) replay.show();
    held = -1;
    press.to(0);
    later();
  };
  b.on(plot, 'pointerup', up);
  b.on(plot, 'pointercancel', up);

  const later = perFrame(b, () => refresh(pid >= 0));
  b.add(
    onTime(session, () => draw()),
    session.version.watch(later),
    session.segment.watch(later, false),
    session.edit.watch(later, false),
    session.comparing.watch(later, false),
  );
  sized(plot, b, (w, hh) => {
    W = w;
    H = hh;
    if (!w || !hh) return;
    pal.read();
    openDefault(session);
    refresh(false);
  });
  return { el, destroy: b.empty };
}
