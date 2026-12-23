import type { Key, Piece, Score, ScoreEdit } from '../../src/core';
import type { Entry } from './entry';
import { signal } from './lib/signal';

type Options = Record<string, unknown>;
interface Snapshot { options: Options; edit: ScoreEdit | undefined }

/**
 * One piece being worked on: its live instance, everything the visitor changed, and undo.
 * Panels only talk to the session; none of them touches the piece's options directly.
 */
export class Session {
  readonly piece: Piece<any>;
  /** Only what differs from the piece's own defaults. This is what gets copied. */
  readonly options = signal<Options>({});
  readonly edit = signal<ScoreEdit | undefined>(undefined);
  /** The segment open in the curve editor: track id and index of its first key. */
  readonly segment = signal<{ track: string; index: number } | null>(null);
  /** Bumped whenever the piece's score, length or layout may have changed. */
  readonly version = signal(0);
  /** The shipped version is on the stage for comparison; the visitor's own is kept and comes back. */
  readonly comparing = signal(false);
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private lastTag = '';
  private lastAt = 0;
  private grip: Snapshot | null = null;
  private off: () => void;

  readonly entry: Entry;
  readonly stage: HTMLElement;
  constructor(entry: Entry, stage: HTMLElement, piece?: Piece<any>) {
    this.entry = entry;
    this.stage = stage;
    // The showroom always loops and plays exits; neither is part of what the visitor changed.
    this.piece = piece ?? entry.create(stage, { ...entry.options, loop: true, exit: true, keepTake: true });
    this.piece.set({ keepTake: true });
    this.off = this.piece.on('change', () => this.version.set((v) => v + 1));
  }

  /** The value in force, default included. */
  value(key: string): unknown {
    return (this.piece.options as Options)[key];
  }
  /** The value a control returns to: the showroom's choice if there is one, else the piece's default. */
  base(key: string): unknown {
    const p = this.entry.create.def.params[key];
    return this.entry.options[key] ?? p?.default ?? { speed: 1, loop: true, exit: true, rest: 0.6, seed: 1, trigger: 'visible' }[key];
  }
  changed(key: string): boolean {
    return key in this.options() && JSON.stringify(this.options()[key]) !== JSON.stringify(this.base(key));
  }

  /** Everything that happens until commit() is one step of undo: one drag, one step. */
  begin() {
    this.compare(false);
    this.grip ??= this.snap();
  }
  commit() {
    const before = this.grip;
    this.grip = null;
    this.lastTag = '';
    // A hand that went out and came back has changed nothing.
    if (before && JSON.stringify(before) !== JSON.stringify(this.snap())) this.push(before);
  }

  get touched() { return Object.keys(this.options()).length > 0 || !!this.edit(); }
  /** Put the shipped version on the stage, or take it off again. */
  compare(on: boolean) {
    if (on === this.comparing() || (on && !this.touched)) return;
    this.comparing.set(on);
    const base: Options = {};
    for (const k of Object.keys(this.options())) base[k] = this.base(k);
    this.piece.set(on ? { ...base, score: undefined } : { ...this.options(), score: this.edit() });
  }

  setOption(key: string, value: unknown) {
    this.compare(false);
    this.remember(`o:${key}`);
    const next = { ...this.options(), [key]: value };
    if (JSON.stringify(value) === JSON.stringify(this.base(key))) delete next[key];
    this.options.set(next);
    this.piece.set({ [key]: value });
  }
  setKeys(track: string, keys: Key[]) {
    this.compare(false);
    this.remember(`k:${track}`);
    this.commitEdit({ ...this.edit(), tracks: { ...this.edit()?.tracks, [track]: { ...this.edit()?.tracks?.[track], keys } } });
  }
  setEach(track: string, each: number) {
    this.compare(false);
    this.remember(`e:${track}`);
    this.commitEdit({ ...this.edit(), tracks: { ...this.edit()?.tracks, [track]: { ...this.edit()?.tracks?.[track], each } } });
  }
  setSpan(span: { hold?: number; end?: number }) {
    this.compare(false);
    this.remember('span');
    this.commitEdit({ ...this.edit(), ...span });
  }
  resetTrack(track: string) {
    this.remember('');
    const tracks = { ...this.edit()?.tracks };
    delete tracks[track];
    this.commitEdit({ ...this.edit(), tracks });
  }
  /** The score as the piece ships it with these options, for the ghost behind an edited curve. */
  original(): Score {
    const v = this.version();
    if (this.shipped?.v !== v) this.shipped = { v, score: this.entry.create.def.score(this.piece.options as never, this.piece.units) };
    return this.shipped.score;
  }
  private shipped: { v: number; score: Score } | null = null;
  applyPreset(options: Options) {
    this.remember('');
    const { score, ...rest } = options as Options & { score?: ScoreEdit };
    this.load({ options: rest, edit: score });
    this.piece.replay();
  }
  reset() {
    this.remember('');
    this.load({ options: {}, edit: undefined });
  }
  undo() { this.commit(); this.step(this.past, this.future); }
  redo() { this.commit(); this.step(this.future, this.past); }

  destroy() {
    this.off();
    this.piece.destroy();
  }

  private commitEdit(edit: ScoreEdit) {
    if (edit.tracks && !Object.keys(edit.tracks).length) delete edit.tracks;
    const next = Object.keys(edit).length ? edit : undefined;
    this.edit.set(next);
    this.piece.set({ score: next });
  }
  private snap(): Snapshot {
    return { options: this.options(), edit: this.edit() };
  }
  /** Consecutive changes to the same thing within a second are one undo step. */
  private remember(tag: string) {
    if (this.grip) return;
    const now = performance.now();
    if (!tag || tag !== this.lastTag || now - this.lastAt > 1000) this.push(this.snap());
    this.lastTag = tag;
    this.lastAt = now;
  }
  private push(s: Snapshot) {
    this.past.push(s);
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.flags();
  }
  private step(from: Snapshot[], to: Snapshot[]) {
    const s = from.pop();
    if (!s) return;
    to.push(this.snap());
    this.lastTag = '';
    this.load(s);
    this.flags();
  }
  private load(s: Snapshot) {
    this.comparing.set(false);
    const all: Options = {};
    for (const k of Object.keys(this.options())) all[k] = this.base(k);
    this.options.set(s.options);
    this.edit.set(s.edit);
    this.piece.set({ ...all, ...s.options, score: s.edit });
  }
  private flags() {
    this.canUndo.set(this.past.length > 0);
    this.canRedo.set(this.future.length > 0);
  }
}
