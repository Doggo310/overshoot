import { s } from '../lib/dom';

/** One pen: 1.6 px, square corners, 20 px box. */
const icon = (d: string) => () => s('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }, s('path', { d }));

export const icons = {
  back: icon('M17 10H4M9 4.5 3.5 10 9 15.5'),
  prev: icon('M12.5 4 6.5 10l6 6'),
  next: icon('M7.5 4l6 6-6 6'),
  plus: icon('M10 4v12M4 10h12'),
  close: icon('M4.5 4.5l11 11M15.5 4.5l-11 11'),
  arrow: icon('M3 10h13M11 5l5 5-5 5'),
  down: icon('M5 8l5 5 5-5'),
};
