import type { Key, ScoreEdit } from '../../../src/core';
import type { Entry } from '../entry';

/**
 * The work travels in the address: #stretch~<base64url>. What comes in is a stranger's text, so only
 * names the piece knows, of the type it expects, are let through.
 */
type Options = Record<string, unknown>;
export interface Work { options: Options; edit?: ScoreEdit }

export function write(entry: Entry, work: Work): string {
  const { origin, pathname, search } = location;
  const home = `${origin}${pathname}${search}#${entry.id}`;
  // A file picked here stays here.
  const options = Object.fromEntries(Object.entries(work.options).filter(([, v]) => !String(v).startsWith('blob:')));
  if (!Object.keys(options).length && !work.edit) return home;
  const bytes = new TextEncoder().encode(JSON.stringify([options, work.edit ?? 0]));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return `${home}~${btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

const finite = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
function ease(e: unknown): Key['e'] | undefined {
  if (e === 'linear' || e === 'hold') return e;
  if (Array.isArray(e) && e.length === 4 && e.every((x) => finite(x, -10, 10))) return e as unknown as Key['e'];
  const sp = (e as { spring?: unknown } | null)?.spring;
  if (Array.isArray(sp) && sp.length === 2 && finite(sp[0], 0, 40) && finite(sp[1], 0, 1)) return { spring: [sp[0], sp[1]] };
  return undefined;
}

export function read(entry: Entry, code: string): Work | null {
  try {
    const raw = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
    const [o, e] = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))) as [Options, ScoreEdit | 0];
    const { def } = entry.create;
    const known: Options = { speed: 1, loop: true, exit: true, rest: 0.6, seed: 1, trigger: 'visible' };
    for (const [k, p] of Object.entries(def.params as Record<string, { default: unknown }>)) known[k] = p.default;
    const options: Options = {};
    for (const [k, v] of Object.entries(o ?? {})) {
      if (!Object.hasOwn(known, k)) continue;
      if (def.params[k]?.kind === 'media' && !/^scene:[a-z-]{1,24}$/.test(String(v))) continue; // nobody's link may load a stranger's address
      const d = known[k];
      if (Array.isArray(d) ? Array.isArray(v) && v.length < 24 && v.every((x) => typeof x === 'string' && x.length < 40)
        : typeof d === 'number' ? finite(v, -1e9, 1e9) : typeof v === typeof d && String(v).length < 600) options[k] = v;
    }
    if (!e) return { options };
    const shipped = def.score({ ...known, ...entry.options, ...options } as never, 4);
    const edit: ScoreEdit = {};
    if (finite(e.hold, 0, 600)) edit.hold = e.hold;
    if (finite(e.end, 0, 600)) edit.end = e.end;
    for (const [id, t] of Object.entries(e.tracks ?? {})) {
      const base = Object.hasOwn(shipped.tracks, id) ? shipped.tracks[id] : null;
      if (!base) continue;
      const out: { keys?: Key[]; each?: number } = {};
      if (finite(t.each, -10, 10)) out.each = t.each;
      if (Array.isArray(t.keys) && t.keys.length < 400 && t.keys.every((k, i, a) => finite(k.t, 0, 600) && finite(k.v, -1e9, 1e9) && (!i || k.t >= a[i - 1].t))) {
        out.keys = t.keys.map((k) => { const c = ease(k.e); return { t: k.t, v: k.v, ...(c === undefined ? {} : { e: c }) }; });
      }
      (edit.tracks ??= {})[id] = out;
    }
    return { options, ...(Object.keys(edit).length ? { edit } : {}) };
  } catch { return null; }
}

/** Inside a viewer's frame the address is not one anybody else can open. */
export const shareable = () => { try { return window.top === window && /^https?:$/.test(location.protocol); } catch { return false; } };
