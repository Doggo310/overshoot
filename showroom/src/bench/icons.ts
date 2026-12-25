import { s } from '../lib/dom';

/* All on a 20px grid, 1.5px strokes, square ends: they should look cut, not drawn. */
const icon = (...kids: SVGElement[]) =>
  s('svg.bn-i', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' }, ...kids) as SVGSVGElement;
const line = (d: string, extra: Record<string, unknown> = {}) => s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, ...extra });
const solid = (d: string) => s('path', { d, fill: 'currentColor' });

export const icons = {
  back: () => icon(solid('M12 5v10L5.5 10z'), line('M14.75 5v10')),
  next: () => icon(solid('M8 5v10l6.5-5z'), line('M5.25 5v10')),
  backKey: () => icon(solid('M7 6.6 10.4 10 7 13.4 3.6 10z'), line('M16.5 5 11.8 10l4.7 5')),
  nextKey: () => icon(solid('M13 6.6 16.4 10 13 13.4 9.6 10z'), line('M3.5 5 8.2 10l-4.7 5')),
  undo: () => icon(line('M7.5 4 4 7.5 7.5 11M4.4 7.5H12a4.25 4.25 0 0 1 0 8.5H7')),
  redo: () => icon(line('M12.5 4 16 7.5 12.5 11M15.6 7.5H8a4.25 4.25 0 0 0 0 8.5h5')),
  onion: () => icon(s('circle', { cx: 12.25, cy: 10, r: 4.75, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }), line('M9 4.95a5.5 5.5 0 0 0 0 10.1', { opacity: 0.75 }), line('M5.4 5.2a6 6 0 0 0 0 9.6', { opacity: 0.45 })),
  guides: () => icon(line('M2.75 4.25h14.5v11.5H2.75z'), line('M5.75 7.25h8.5v5.5h-8.5z', { 'stroke-dasharray': '1.75 1.25', 'stroke-width': 1 }), line('M10 9v2M9 10h2', { 'stroke-width': 1 })),
  forget: () => icon(line('M2.5 13.5c2.2-6.5 4.6-8.4 5.7-7.2 1.3 1.5-2.2 6.3-.3 7.4 1.1.6 2.1-.6 2.9-1.9'), line('m12.5 12 4.5 4.5M17 12l-4.5 4.5')),
  close: () => icon(line('m4.5 4.5 11 11M15.5 4.5l-11 11')),
  hand: () => icon(line('M10 3v14M3 10h14M7.8 5.2 10 3l2.2 2.2M7.8 14.8 10 17l2.2-2.2M5.2 7.8 3 10l2.2 2.2M14.8 7.8 17 10l-2.2 2.2')),
  fit: () => icon(line('M3.25 4.5v11M16.75 4.5v11M5.5 10h9M7.9 7.4 5.3 10l2.6 2.6M12.1 7.4l2.6 2.6-2.6 2.6')),
  zoom: () => icon(line('M3.25 4.5v11M16.75 4.5v11M4.5 10h4M15.5 10h-4M6.4 7.6 8.8 10l-2.4 2.4M13.6 7.6 11.2 10l2.4 2.4')),
  reset: () => icon(line('M5.1 7.2A5.75 5.75 0 1 1 4.3 11'), line('M4.6 3.6v4h4')),
  /** Round and round the same stretch. */
  cycle: () => icon(line('M3.5 11V6.75H15M12 3.75l3 3-3 3'), line('M16.5 9v4.25H5M8 16.25l-3-3 3-3')),
  /** Shipped against mine. */
  versus: () => icon(line('M10 2.75v14.5', { 'stroke-width': 1 }), line('M7.5 4.75H3v10.5h4.5', { 'stroke-dasharray': '2 1.5' }), solid('M12.5 4h5v12h-5z')),
  left: () => icon(line('M12 5 7 10l5 5')),
  right: () => icon(line('m8 5 5 5-5 5')),
  arrow: () => icon(line('M3 10h13M12.5 6.5 16 10l-3.5 3.5')),
  ratio: (id: string) => {
    const [w, h] = ({ fill: [15, 12.5], '16:9': [15, 8.5], '1:1': [11.5, 11.5], '9:16': [7.5, 13.5] } as Record<string, [number, number]>)[id];
    const x = 10 - w / 2;
    const y = 10 - h / 2;
    if (id === 'fill') return icon(line(`M${x} ${y + 3.5}V${y}h3.5M${x + w - 3.5} ${y}H${x + w}v3.5M${x + w} ${y + h - 3.5}V${y + h}h-3.5M${x + 3.5} ${y + h}H${x}v-3.5`));
    return icon(line(`M${x} ${y}h${w}v${h}h${-w}z`));
  },
};

/** Triangle ⇄ two bars. One shape cut down the middle: x = 0 plays, x = 1 pauses. */
export function playIcon() {
  const path = solid('');
  const el = icon(path);
  const set = (x: number) => {
    const m = (a: number, b: number) => (a + (b - a) * x).toFixed(2);
    path.setAttribute('d',
      `M${m(5.5, 5)} ${m(3.5, 4)}L${m(10.55, 8.5)} ${m(6.75, 4)}V${m(13.25, 16)}L${m(5.5, 5)} ${m(16.5, 16)}z` +
      `M${m(10.5, 11.5)} ${m(6.72, 4)}L${m(15.6, 15)} ${m(10, 4)}V${m(10, 16)}L${m(10.5, 11.5)} ${m(13.28, 16)}z`);
  };
  set(0);
  return { el, set };
}
