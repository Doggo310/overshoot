'use client';
/**
 * React wrapper for any Overshoot piece. Needs React 19, nothing else.
 *
 *   <Overshoot of={ambiform} front="光陰" side="似箭" style={{ height: 480 }} />
 *   <Overshoot of={ambiform} time={frame / fps} />      time in charge: scroll, Remotion, a slider
 *   <Overshoot of={ambiform} paused={!open} ref={piece} />
 */
import { createElement, useEffect, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type Ref, type RefObject } from 'react';

/** What the wrapper needs to know about a piece. Every piece fits. */
interface Live {
  readonly ready: Promise<void>;
  play(): void; pause(): void; replay(): void; destroy(): void;
  seek(t: number, now?: boolean): void;
  set(options: object): void;
}
type Make = (target: HTMLElement, options?: any) => Live;
type OptionsFor<C extends Make> = NonNullable<Parameters<C>[1]>;

export interface Control {
  /** Seconds. While this is set the piece only moves when it changes. */
  time?: number;
  /** true starts it whatever its trigger, false holds it. Leave out to let `trigger` decide. */
  play?: boolean;
  /** The opposite of `play`, for when that reads better. */
  paused?: boolean;
}
interface Extra<C extends Make> {
  /** Fonts are in and the first frame is on screen. */
  onReady?: (piece: ReturnType<C>) => void;
  handle?: Ref<ReturnType<C> | null>;
}
export type OvershootProps<C extends Make> = OptionsFor<C> & Control & Pick<Extra<C>, 'onReady'> & {
  of: C;
  style?: CSSProperties;
  className?: string;
  ref?: Ref<ReturnType<C> | null>;
};

/** Put `ref` on an element; `piece.current` is the live instance while it is mounted. */
export function useOvershoot<C extends Make>(of: C, options: OptionsFor<C> & Control, { onReady, handle }: Extra<C> = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const piece: RefObject<ReturnType<C> | null> = useRef(null);
  const started = useRef(false);
  const told = useRef(onReady);
  const { time, play, paused, ...given } = options as Control & Record<string, unknown>;
  const run = time !== undefined ? undefined : play ?? (paused === undefined ? undefined : !paused);
  if (time !== undefined || run !== undefined) { given.trigger = 'manual'; given.interactive ??= false; }

  // Compared by content, so { score: {…} } or [...] written inline is not a change.
  const now = new Map(Object.entries(given).filter(([, v]) => v !== undefined).map(([k, v]) => [k, JSON.stringify(v)]));
  const names = [...now.keys()].sort().join();
  const last = useRef(now);
  useEffect(() => { told.current = onReady; });

  // An option that disappears must fall back to its default: start over with the new set of names.
  useLayoutEffect(() => {
    const p = of(ref.current!, given) as ReturnType<C>;
    let gone = false;
    piece.current = p;
    last.current = now;
    started.current = false;
    void p.ready.then(() => { if (!gone) told.current?.(p); });
    return () => { gone = true; piece.current = null; p.destroy(); };
  }, [of, names]);
  useImperativeHandle(handle, () => piece.current as ReturnType<C>, [of, names]);

  useLayoutEffect(() => {
    const changed = [...now].filter(([k, v]) => last.current.get(k) !== v).map(([k]) => [k, given[k]]);
    last.current = now;
    if (changed.length) piece.current?.set(Object.fromEntries(changed));
  });

  useLayoutEffect(() => { if (time !== undefined) piece.current?.seek(time, true); }, [time, of, names]);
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

export function Overshoot<C extends Make>({ of, onReady, style, className, ref, ...options }: OvershootProps<C>) {
  const live = useOvershoot(of, options as unknown as OptionsFor<C> & Control, { onReady, handle: ref });
  return createElement('div', { ref: live.ref, style, className });
}
