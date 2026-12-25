import type { Entry } from './entry';

export interface Category {
  name: string;
  /** Its address: #<slug>. */
  slug: string;
  /** Hanging order. Ids without an entry file are skipped. */
  ids: string[];
  entries: Entry[];
}

const files = import.meta.glob<{ entry: Entry }>('./entries/*.ts', { eager: true });
const byId = new Map(Object.values(files).filter((m) => m.entry).map((m) => [m.entry.id, m.entry]));

const category = (name: string, slug: string, ids: string[] = []): Category => ({
  name,
  slug,
  ids,
  entries: ids.flatMap((id) => byId.get(id) ?? []),
});

/** To open a category, list its pieces here. */
export const categories: Category[] = [
  category('文字動態', 'type', ['ambiform', 'bokeh', 'stitch', 'stretch', 'slitscan', 'press', 'carry', 'redline']),
  category('轉場', 'transitions', ['whip', 'burn', 'tear', 'leaf', 'yank', 'shatter', 'halftone', 'miura']),
  category('光與材質', 'light', ['sequin', 'mirror', 'polar', 'ferro', 'litho', 'vacuum', 'grain', 'caustic']),
  category('粒子與物理', 'physics', ['tilt', 'rope', 'domino', 'hum', 'swarm', 'hang', 'ink', 'sag']),
  category('圖形動態', 'graphics', ['module', 'ring', 'construct', 'tally', 'strata', 'barrier', 'nest', 'plot']),
  category('UI 組件', 'ui'),
  category('版面與滾動敘事', 'layout'),
];

export const entries = categories.flatMap((c) => c.entries);
