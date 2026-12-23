/**
 * React wrapper for any Overshoot piece. Needs React 19, nothing else.
 *
 *   <Overshoot of={ambiform} front="光陰" side="似箭" style={{ height: 480 }} />
 *   <Overshoot of={ambiform} time={frame / fps} />      time in charge: scroll, Remotion, a slider
 *   <Overshoot of={ambiform} paused={!open} ref={piece} />
 */
import { createElement, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';

/** Put `ref` on an element; `piece.current` is the live instance while it is mounted. */
export function useOvershoot(of, options, { onReady, handle } = {}) {
  const ref = useRef(null);
  const piece = useRef(null);
  const started = useRef(false);
  const told = useRef(onReady);
  const { time, play, paused, ...given } = options;
  const run = time !== undefined ? undefined : play ?? (paused === undefined ? undefined : !paused);
  if (time !== undefined || run !== undefined) given.trigger = 'manual';

  // Compared by content, so { score: {…} } or [...] written inline is not a change.
  const now = new Map(Object.entries(given).filter(([, v]) => v !== undefined).map(([k, v]) => [k, JSON.stringify(v)]));
  const names = [...now.keys()].sort().join();
  const last = useRef(now);
  useEffect(() => { told.current = onReady; });

  // An option that disappears must fall back to its default: start over with the new set of names.
  useLayoutEffect(() => {
    const p = of(ref.current, given);
    let gone = false;
    piece.current = p;
    last.current = now;
    started.current = false;
    void p.ready.then(() => { if (!gone) told.current?.(p); });
    return () => { gone = true; piece.current = null; p.destroy(); };
  }, [of, names]);
  useImperativeHandle(handle, () => piece.current, [of, names]);

  useLayoutEffect(() => {
    const changed = [...now].filter(([k, v]) => last.current.get(k) !== v).map(([k]) => [k, given[k]]);
    last.current = now;
    if (changed.length) piece.current?.set(Object.fromEntries(changed));
  });

  useLayoutEffect(() => { if (time !== undefined) piece.current?.seek(time); }, [time, of, names]);
  useLayoutEffect(() => {
    const p = piece.current;
    if (!p || run === undefined) return;
    if (!run) return p.pause();
    // The first start is from the top, on real fonts; later ones carry on from the pause.
    let off = false;
    const go = () => { if (off) return; if (started.current) p.play(); else p.replay(); started.current = true; };
    if (started.current) go(); else void p.ready.then(go);
    return () => { off = true; };
  }, [run, of, names]);

  return { ref, piece };
}

export function Overshoot({ of, onReady, style, className, ref, ...options }) {
  const live = useOvershoot(of, options, { onReady, handle: ref });
  return createElement('div', { ref: live.ref, style, className });
}
