/**
 * What the graphics card has been through, for every piece on the page. A copy you can read or hand
 * to someone is `gpuReport()`; the pieces themselves use the rest to notice trouble and get over it.
 */
export interface GpuNote {
  /** Milliseconds since the page opened. */
  at: number;
  id: string;
  what: 'refused' | 'compile' | 'draw' | 'lost' | 'back' | 'slow' | 'gave up';
  detail: string;
}
export const gpuNotes: GpuNote[] = [];
const watchers = new Set<() => void>();
export const onGpuNote = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };
export function gpuNote(id: string, what: GpuNote['what'], detail = '') {
  const last = gpuNotes[gpuNotes.length - 1];
  if (last && last.id === id && last.what === what && last.detail === detail) return;
  gpuNotes.push({ at: Math.round(performance.now()), id, what, detail });
  if (gpuNotes.length > 200) gpuNotes.splice(20, 1); // the first troubles say the most
  watchers.forEach((fn) => fn());
}

/** What a canvas with a graphics context can tell the piece that owns it. */
export interface Backend {
  /** Shaders are still being compiled in the background. */
  busy(): boolean;
  lost(): boolean;
  /** The first thing that went wrong since the last call, or ''. Waits for the graphics card: ask rarely. */
  fault(): string;
  /** Start a stopwatch behind everything drawn so far; the answer says whether the card has got that far. */
  mark(): () => boolean;
}
export const backends = new WeakMap<HTMLCanvasElement, Backend>();

let card: string | undefined;
/** The graphics card as the browser names it. */
export function gpuName(): string {
  if (card) return card;
  const c = document.createElement('canvas');
  let why = '';
  c.addEventListener('webglcontextcreationerror', (e) => { why = (e as WebGLContextEvent).statusMessage; });
  const gl = c.getContext('webgl2');
  if (!gl) return `WebGL2 unavailable${why ? `: ${why}` : ''}`;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (name && name !== 'null') card = name;
  return name;
}
/** Everything worth sending to whoever has to find out why a piece does not move. */
export function gpuReport(): string {
  return [
    `browser  ${navigator.userAgent}`,
    `graphics ${gpuName()}`,
    `screen   ${innerWidth}x${innerHeight} at ${window.devicePixelRatio}`,
    ...(gpuNotes.length ? gpuNotes.map((n) => `${(n.at / 1000).toFixed(1).padStart(7)} s  ${n.id}  ${n.what}  ${n.detail}`.trimEnd()) : ['no trouble so far']),
  ].join('\n');
}
