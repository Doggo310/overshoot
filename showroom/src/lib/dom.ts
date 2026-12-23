type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** h('button.key', { onclick, 'aria-label': '播放' }, icon) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name) as HTMLElementTagNameMap[K];
  if (cls.length) el.className = cls.join(' ');
  apply(el, props);
  add(el, kids);
  return el;
}
export function s(tag: string, props?: Props | null, ...kids: Child[]): SVGElement {
  const [name, ...cls] = tag.split('.');
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  if (cls.length) el.setAttribute('class', cls.join(' '));
  apply(el, props);
  add(el, kids);
  return el;
}
function apply(el: Element, props?: Props | null) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, x] of Object.entries(v as Record<string, string>)) (el as HTMLElement).style.setProperty(p, String(x));
    } else el.setAttribute(k, v === true ? '' : String(v));
  }
}
function add(el: Element, kids: Child[]) {
  for (const k of kids) {
    if (Array.isArray(k)) add(el, k);
    else if (k || k === 0) el.append(k as Node | string);
  }
}

/** A critically tunable spring for interface motion. Calls `fn` until it rests. */
export function spring(from: number, fn: (x: number) => void, o: { stiffness?: number; damping?: number } = {}) {
  const { stiffness = 420, damping = 34 } = o;
  let x = from, v = 0, to = from, raf = 0, last = 0;
  const step = (now: number) => {
    let dt = Math.min(0.032, (now - last) / 1000 || 0.016);
    last = now;
    while (dt > 0) {
      const d = Math.min(dt, 1 / 240);
      v += (stiffness * (to - x) - damping * v) * d;
      x += v * d;
      dt -= d;
    }
    if (Math.abs(to - x) < 1e-3 && Math.abs(v) < 1e-2) { x = to; v = 0; raf = 0; fn(x); return; }
    fn(x);
    raf = requestAnimationFrame(step);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  return {
    get value() { return x; },
    to(next: number, kick = 0) {
      to = next;
      if (still.matches) { x = next; v = 0; fn(x); return; }
      v += kick;
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    },
    jump(next: number) { to = x = next; v = 0; fn(x); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}
