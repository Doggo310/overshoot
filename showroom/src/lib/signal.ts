/** A value you can watch. The whole state layer of the showroom. */
export interface Signal<T> {
  (): T;
  set(next: T | ((prev: T) => T)): void;
  /** Runs now and on every change. Returns the unsubscribe. */
  watch(fn: (value: T, prev: T | undefined) => void, now?: boolean): () => void;
}
export function signal<T>(value: T): Signal<T> {
  const subs = new Set<(v: T, p: T | undefined) => void>();
  const get = (() => value) as Signal<T>;
  get.set = (next) => {
    const v = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
    if (Object.is(v, value)) return;
    const prev = value;
    value = v;
    for (const fn of [...subs]) fn(v, prev);
  };
  get.watch = (fn, now = true) => {
    subs.add(fn);
    if (now) fn(value, undefined);
    return () => subs.delete(fn);
  };
  return get;
}
