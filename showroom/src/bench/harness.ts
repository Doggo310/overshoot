/* Private test page for the bench. Not part of the site. ?piece=dummy|dom|ambiform &panel=time|curve &theme=dark */
import { at, curves, define, type Host } from '../../../src/core';
import type { Entry } from '../entry';
import { Session } from '../session';
import { createBench, createCurve, createTimeline } from './index';

const params = {
  color: { type: 'color', default: '#c8452f', label: '顏色' },
} as never;
const score = (_: unknown, n: number) => ({
  tracks: {
    drop: { label: '落下', unit: '塊', each: 0.07, keys: [{ t: 0.1, v: 1, e: [0.5, 0, 0.9, 0.5] as const }, { t: 0.7, v: 0, e: [0.2, 0.6, 0.6, 1] as const }, { t: 0.85, v: 0.12, e: [0.4, 0, 0.8, 0.4] as const }, { t: 1, v: 0 }] },
    spin: { label: '翻轉', unit: '°', each: 0.05, keys: [{ t: 1.6, v: 0, e: curves.windup }, { t: 2.5, v: 180 }] },
    pop: { label: '縮放', unit: '×', keys: [{ t: 1.1, v: 1, e: { spring: [2.5, 0.35] as const } }, { t: 2, v: 1.18, e: 'linear' as const }, { t: 3.3, v: 1.22 }] },
    pan: { label: '鏡頭平移', unit: 'px', keys: [{ t: 0, v: -30, e: curves.settle }, { t: 3.4, v: 0 }] },
    blink: { label: '換色', keys: [{ t: 0, v: 0, e: 'hold' as const }, { t: 2.05, v: 1 }] },
    out: { label: '離場', each: 0.03, keys: [{ t: 3.5, v: 0, e: curves.gather }, { t: 4.2, v: 1 }] },
  },
  marks: [{ t: 0.7, label: '落地' }, { t: 2.05, label: '換色' }, { t: 2.5, label: '翻面' }],
  hold: 3.4,
  end: 4.2 + (n - 1) * 0.03,
});
function state(host: Host<any>, t: number, i: number) {
  const s = host.score;
  return {
    y: -at(s, 'drop', t, i) * host.height * 0.8 + at(s, 'out', t, i) * host.height,
    r: (at(s, 'spin', t, i) * Math.PI) / 180,
    k: at(s, 'pop', t),
    x: at(s, 'pan', t),
    c: at(s, 'blink', t),
  };
}
const N = 7;
const dummy = define<any>({
  id: 'dummy', params, score, say: () => '測試', interactive: 'press', poster: 0.5,
  mount(host) {
    const c = host.canvas();
    const g = c.getContext('2d')!;
    return {
      layout: () => N,
      draw({ t }) {
        const k = c.width / host.width;
        g.setTransform(k, 0, 0, k, 0, 0);
        g.fillStyle = '#e9e2d0';
        g.fillRect(0, 0, host.width, host.height);
        const u = Math.min(host.width / 9, host.height / 3);
        for (let i = 0; i < N; i++) {
          const q = state(host, t, i);
          g.save();
          g.translate(host.width / 2 + (i - 3) * u * 1.15 + q.x + (host.input.at(t).x - 0.5) * 60, host.height / 2 + q.y);
          g.rotate(q.r);
          g.scale(q.k, q.k);
          g.fillStyle = q.c ? '#1d4f7a' : '#c8452f';
          g.fillRect(-u / 2, -u / 2, u, u);
          g.fillStyle = '#e9e2d0';
          g.beginPath();
          g.moveTo(-u / 2, u / 2);
          g.lineTo(u / 2, u / 2);
          g.arc(-u / 2, u / 2, u, 0, -Math.PI / 2, true);
          g.fill();
          g.restore();
        }
      },
    };
  },
});
const dom = define<any>({
  id: 'dom', params, score, say: () => '測試',
  mount(host) {
    host.root.style.background = '#e9e2d0';
    const cells = Array.from({ length: N }, () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:50%;top:50%;width:60px;height:60px;margin:-30px;background:#c8452f';
      host.root.append(d);
      return d;
    });
    return {
      layout: () => N,
      draw({ t }) {
        cells.forEach((d, i) => {
          const q = state(host, t, i);
          d.style.transform = `translate(${(i - 3) * 72 + q.x}px, ${q.y}px) rotate(${q.r}rad) scale(${q.k})`;
        });
      },
    };
  },
});

const q = new URLSearchParams(location.search);
if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme')!;
async function main() {
  const id = q.get('piece') ?? 'dummy';
  let entry: Entry = { id, create: id === 'dom' ? dom : dummy, name: '測試', latin: 'Dummy', line: '', options: {}, presets: [], ground: '#e9e2d0', notes: [], kind: 'video' };
  if (id === 'ambiform') entry = (await import('../entries/ambiform')).entry;
  const stage = document.createElement('div');
  const session = new Session(entry, stage);
  const bench = createBench(session, { deck: q.get('deck') !== '0' });
  document.querySelector('#bench')!.append(bench.el);
  const panel = q.get('panel');
  const extra = panel === 'time' ? createTimeline(session) : panel === 'curve' ? createCurve(session) : null;
  if (extra) document.querySelector('#panel')!.append(extra.el);
  Object.assign(window, { session, bench, extra, Session, createBench, createTimeline, createCurve, entry });
}
void main();
