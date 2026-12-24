import type { Entry } from './entry';

export interface Category {
  name: string;
  /** Hanging order. Ids without an entry file are skipped. */
  ids: string[];
  entries: Entry[];
}

const files = import.meta.glob<{ entry: Entry }>('./entries/*.ts', { eager: true });
const byId = new Map(Object.values(files).filter((m) => m.entry).map((m) => [m.entry.id, m.entry]));

const category = (name: string, ids: string[] = []): Category => ({
  name,
  ids,
  entries: ids.flatMap((id) => byId.get(id) ?? []),
});

/** To open a category, list its pieces here. */
export const categories: Category[] = [
  category('文字動態', ['ambiform', 'bokeh', 'stitch', 'stretch', 'slitscan', 'press', 'carry', 'redline']),
  category('轉場'),
  category('光與材質'),
  category('粒子與物理'),
  category('圖形動態'),
  category('UI 組件'),
  category('版面與滾動敘事'),
];

export const entries = categories.flatMap((c) => c.entries);
