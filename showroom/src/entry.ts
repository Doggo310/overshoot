import type { Create } from '../../src/core';

/** A named set of options. `score` edits may be included. */
export interface Preset {
  name: string;
  options: Record<string, unknown>;
}

/** What the showroom knows about a piece. The piece itself knows nothing about the showroom. */
export interface Entry {
  id: string;
  create: Create<any>;
  /** Chinese name, 2–4 characters. */
  name: string;
  /** Latin name, one word. */
  latin: string;
  /** One plain sentence: what you see and what makes it possible. ≤ 40 characters. */
  line: string;
  /** Options on top of the piece's defaults while it is shown here (fonts, mostly). */
  options: Record<string, unknown>;
  presets: Preset[];
  /** Colour of the piece's ground, for the frame around it before it has drawn. */
  ground: string;
  /** Reuse notes: when to use it, size and performance advice, things to know. 2–4 short lines. */
  notes: string[];
  /** 'video' = frames can be exported; 'dom' = it is live DOM and cannot. */
  kind: 'video' | 'dom';
  /** Draws on the graphics card. `film` is the shape its stand-in film is shot in, `phone` that of a second one for a wall of one column, `load` how heavy it is to play (1 light, 9 heavy). */
  gpu?: { film: [width: number, height: number]; phone?: [width: number, height: number]; load: number };
  /** For components: the sizes in CSS pixels it is tried in on a page, and what the page may set from outside (button, options). */
  use?: { sizes: [width: number, height: number][]; set?: [name: string, options: Record<string, unknown>][] };
  /** What a hand can do on the stage, in a few words. Without it a general line is shown. */
  hand?: string;
}
