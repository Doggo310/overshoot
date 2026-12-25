'use client';
/**
 * 任何一件 Overshoot 作品的 React 元件。只需要 React 19。MIT 授權，Copyright (c) Overshoot contributors。
 *
 *   <Overshoot of={ambiform} front="光影" side="時間" style={{ height: 480 }} />
 *   <Overshoot of={ambiform} time={progress * 6} />          由捲動、滑桿或影格決定時間
 *   <Overshoot of={tape} live value={cm} onValue={setCm} />  UI 組件：由你的狀態決定值，手或鍵盤改變時通知你
 *   <Overshoot of={ambiform} play={open} ref={piece} />      piece.current 是作品本身，可以呼叫 replay()
 *
 * 選項直接寫成屬性，逐一比對內容，所以 score={{ … }} 寫在行內也不會重新掛載。增加或拿掉一個選項會從頭開始。
 * 系統開了「減少動態效果」時，play 只顯示代表畫面；time 照常，因為是使用者自己在推。
 */
import { createElement, useEffect, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type Ref, type RefObject } from 'react';

/** What the wrapper needs to know about a piece. Every piece fits. */
interface Live {
  readonly ready: Promise<void>;
  readonly score: { hold: number };
  play(): void; pause(): void; replay(): void; destroy(): void;
  seek(t: number, now?: boolean): void;
  set(options: object): void;
  readonly value?: unknown;
  on(event: 'ready' | 'value', fn: () => void): void;
}
type Make = ((target: HTMLElement, options?: any) => Live) & { def: { poster?: number } };
type OptionsFor<C extends Make> = NonNullable<Parameters<C>[1]>;

export interface Control {
  /** Seconds. While this is set the piece only moves when it changes. */
  time?: number;
  /** Draw every `time` at full quality before the render is committed: for frame-by-frame export, too slow for scrolling. */
  exact?: boolean;
  /** true starts it whatever its trigger, false holds it. Leave out to let `trigger` decide. */
  play?: boolean;
}
interface Extra<C extends Make> {
  /** Fonts are in and the first frame is on screen. */
  onReady?: (piece: ReturnType<C>) => void;
  /** UI components in `live` mode: a hand or a key changed the value. */
  onValue?: (value: any, piece: ReturnType<C>) => void;
  handle?: Ref<ReturnType<C> | null>;
}
export type OvershootProps<C extends Make> = OptionsFor<C> & Control & Pick<Extra<C>, 'onReady' | 'onValue'> & {
  of: C; style?: CSSProperties; className?: string; ref?: Ref<ReturnType<C> | null>;
};

/** Put `ref` on an element; `piece.current` is the live instance while it is mounted. */
export function useOvershoot<C extends Make>(of: C, options: OptionsFor<C> & Control, { onReady, onValue, handle }: Extra<C> = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const piece: RefObject<ReturnType<C> | null> = useRef(null);
  const started = useRef(false);
  const told = useRef({ onReady, onValue });
  const { time, exact, play, ...given } = options as Control & Record<string, unknown>;
  const run = time === undefined ? play : undefined;
  if (time !== undefined || run !== undefined) { given.trigger = 'manual'; given.interactive ??= false; }

  // Compared by content, so { score: {…} } or [...] written inline is not a change.
  const now = new Map(Object.entries(given).filter(([, v]) => v !== undefined).map(([k, v]) => [k, JSON.stringify(v)]));
  const names = [...now.keys()].sort().join();
  const last = useRef(now);
  useEffect(() => { told.current = { onReady, onValue }; });

  // An option that disappears must fall back to its default: start over with the new set of names.
  useLayoutEffect(() => {
    const p = of(ref.current!, given) as ReturnType<C>;
    piece.current = p;
    last.current = now;
    started.current = false;
    p.on('value', () => told.current.onValue?.(p.value, p));
    p.on('ready', () => told.current.onReady?.(p)); // asking for p.ready here would build it while still far below the fold
    return () => { piece.current = null; p.destroy(); };
  }, [of, names]);
  useImperativeHandle(handle, () => piece.current as ReturnType<C>, [of, names]);

  useLayoutEffect(() => {
    const changed = [...now].filter(([k, v]) => last.current.get(k) !== v).map(([k]) => [k, given[k]]);
    last.current = now;
    if (changed.length) piece.current?.set(Object.fromEntries(changed));
  });
  // After every option change as well: it may have moved the end.
  useLayoutEffect(() => { if (time !== undefined) piece.current?.seek(time, exact); }, [time, exact, of, JSON.stringify([...now])]);
  useLayoutEffect(() => {
    const p = piece.current;
    if (!p || run === undefined) return;
    let off = false;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!run && !calm) return p.pause();
    const go = () => {
      if (off) return;
      if (calm) return p.seek(p.score.hold * (of.def.poster ?? 1));
      // The first start is from the top, on real fonts; later ones carry on from the pause.
      if (started.current) p.play(); else p.replay();
      started.current = true;
    };
    if (started.current) go(); else void p.ready.then(go);
    return () => { off = true; };
  }, [run, of, names]);
  return { ref, piece };
}

export function Overshoot<C extends Make>({ of, onReady, onValue, style, className, ref, ...options }: OvershootProps<C>) {
  const live = useOvershoot(of, options as unknown as OptionsFor<C> & Control, { onReady, onValue, handle: ref });
  return createElement('div', { ref: live.ref, style, className });
}
