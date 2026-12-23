import { h } from './dom';

/** The artifact viewer hands out files through this; elsewhere it does not exist. */
interface Downloads { save(file: { filename: string; data: Blob }): Promise<unknown> }
type Claude = { use?: (name: 'downloads') => Promise<Downloads | null> };
const claude = () => (window as { claude?: Claude }).claude;

/** A viewer that saves on our behalf wants a fresh tap; a normal page may save right away. */
export const needsTap = () => !!claude()?.use;

/** Give the visitor a file. Rejects when they turn it down. */
export async function save(blob: Blob, name: string) {
  const downloads = (await claude()?.use?.('downloads')) ?? null;
  if (downloads) { await downloads.save({ filename: name, data: blob }); return; }
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export async function clip(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
