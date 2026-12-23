import type { Entry } from '../entry';
import { h } from '../lib/dom';
import type { Session } from '../session';
import type { Control } from './row';

const shelf = new Map<string, Promise<HTMLElement | null>>();
let line: Promise<unknown> = Promise.resolve();
const breath = () => new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 60)));

/** The poster frame of a preset, made once by a throwaway instance. One at a time, when the page is idle. */
function thumb(entry: Entry, i: number, wanted: () => boolean) {
  const key = `${entry.id}/${i}`;
  if (!shelf.has(key)) {
    const job = line.then(async () => {
      await new Promise((r) => setTimeout(r, i ? 60 : 900)); // let the piece land first
      if (!wanted()) { shelf.delete(key); return null; }
      await breath();
      const box = h('div.darkroom', { 'aria-hidden': 'true' });
      document.body.append(box);
      try {
        const piece = entry.create(box, { ...entry.options, ...entry.presets[i].options, trigger: 'manual', exit: true, quality: 0.6 } as never);
        await Promise.race([piece.ready, new Promise((r) => setTimeout(r, 4000))]);
        const art = piece.ghost(piece.score.hold * (entry.create.def.poster ?? 1));
        piece.destroy();
        return art;
      } catch { return null; } finally { box.remove(); }
    });
    line = job;
    shelf.set(key, job);
  }
  return shelf.get(key)!;
}

export function presetRow(session: Session): Control {
  const { entry } = session;
  let alive = true;
  const same = (i: number) => {
    const { score, ...rest } = entry.presets[i].options as Record<string, unknown>;
    const now = session.options();
    const edit = JSON.stringify(session.edit() ?? null) === JSON.stringify(score ?? null);
    const keys = new Set([...Object.keys(rest), ...Object.keys(now)]);
    return edit && [...keys].every((k) => JSON.stringify(rest[k] ?? session.base(k)) === JSON.stringify(now[k] ?? session.base(k)));
  };
  const fit = new ResizeObserver((list) => { for (const e of list) (e.target as HTMLElement).style.setProperty('--k', String(e.contentRect.width / 256)); });
  const buttons = entry.presets.map((p, i) => {
    const pane = h('span.thumb', { style: { background: entry.ground } });
    const el = h('button', { type: 'button', 'aria-label': p.name, onclick: () => session.applyPreset(p.options) }, pane, h('span', null, p.name));
    void thumb(entry, i, () => alive).then((art) => {
      if (!art || !alive) return;
      // The picture keeps the size it was laid out at and is scaled as a whole: live text has no other way to shrink.
      art.style.cssText += 'position:absolute;inset:auto;left:0;top:0;width:256px;height:160px;transform-origin:0 0;';
      pane.replaceChildren(h('span.shot', null, art));
      fit.observe(pane);
    });
    return el;
  });
  const sync = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(same(i))));
  const offs = [session.options.watch(sync), session.edit.watch(sync)];
  const el = h('div.presets', { role: 'group', 'aria-label': '範本' }, buttons);
  return { el, off: () => { alive = false; fit.disconnect(); offs.forEach((f) => f()); for (const b of buttons) b.firstElementChild!.replaceChildren(); } };
}
