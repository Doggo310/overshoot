import {
  Sim, clamp, color, define, font, fontAt, media, mediaKit, num, rgba, sampleKeys, scrollKit, scrollParams, text,
  type CommonOptions, type Host, type Renderer, type Score, type Values,
} from '../../core';
import { spreadHand, spreadUnder, type SpreadGrip } from './hand';
import {
  SPREAD_WALLS, scoreSpread, spreadBetween, spreadCells, spreadFind, spreadForm, spreadForms, spreadPush, spreadUpright, spreadWall,
  type SpreadForm, type SpreadPage, type SpreadRect, type SpreadWalls,
} from './plan';
import { setSpread, spreadCopy, spreadFigure, spreadPad, type SpreadCopy, type SpreadSetting } from './setting';

/**
 * Spread: a magazine page whose grid is made of walls that travel. Red moves first and pushes; pictures are not
 * resized, their frames open and shut over them; words hang on the walls and are towed to their place, one after the
 * other. plan.ts has the walls and their timing, setting.ts sets the type, hand.ts lets a finger take a wall.
 */
const params = {
  ...scrollParams,
  items: text([
    'Shade | The sun crosses fifteen degrees of sky an hour, which makes any row of columns a clock. Come back after lunch: every shadow has moved, and none of them lost its place. | 15°',
    'Boards | Concrete is tested after twenty-eight days. What it learned on the first stays for good: the knots, the grain, the gap between two planks that are long gone. | 28 days',
    'Open | The round hole in the roof of the Pantheon has no glass and never had. Rain falls in and leaves through small drains in the floor. | 0 panes',
  ].join('\n'), '內容', { multiline: true, hint: '一行一個跨頁，最多五個：標題 | 內文 | 紅塊裡的數字 單位' }),
  picture1: media('', '圖一', { hint: '第一版的整欄大圖' }),
  picture2: media('', '圖二', { hint: '最後一版只剩這一張' }),
  picture3: media('', '圖三'),
  picture4: media('', '圖四'),
  font: font('600 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '標題字體', { hint: '紅塊裡的數字也用它' }),
  small: font('450 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '內文字體'),
  stay: num(1.5, '每版停留', { min: 0.4, max: 6, step: 0.1, unit: '秒', hint: '兩次換版之間靜止多久' }),
  weight: num(0.6, '重量', { min: 0, max: 1, hint: '紅塊起步前退多少、字被拖著走時落後多少' }),
  gutter: num(1.2, '溝寬', { min: 0, max: 4, step: 0.1, unit: '%', hint: '格與格之間的空白，佔短邊的比例' }),
  hot: color('#f0240a', '推動的那一塊', { hint: '塊上的字自動取黑或白' }),
  paper: color('#f4f4f2', '底色', { clear: true, hint: '文字顏色自動取黑或白' }),
};
type Options = Values<typeof params> & CommonOptions;

const spreadLight = (css: string) => { const [r, g, b, a] = rgba(css); return a < 0.5 ? 1 : 0.3 * r + 0.59 * g + 0.11 * b; };
const spreadInk = (ground: string) => (spreadLight(ground) > 0.32 ? '#0a0a0a' : '#f4f4f2');
/** Seconds the furthest word may trail behind the wall it hangs on. */
const SPREAD_TOW = 0.26;
/** Room around a picture for its own movement. */
const SPREAD_PLAY = 1.05;

interface SpreadStop { form: SpreadForm; copy: SpreadCopy; walls: SpreadWalls; setting: SpreadSetting }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const front = canvas.getContext('2d')!;
  const spare = document.createElement('canvas');
  const back = spare.getContext('2d')!;
  let page!: SpreadPage;
  let stops: SpreadStop[] = [];
  let ways: SpreadWalls[] = []; // spreads and what lies between them, in CSS pixels
  let sharp: SpreadWalls[] = []; // the same on whole device pixels
  let grain = 0;
  let plates: [width: number, height: number][] = [];
  let camera: number[][] = [];
  let sim: Sim<SpreadGrip> | null = null;
  let seen = 0; // where the reader stands, for a hand on a scrolled page

  const fonts = () => ({ head: host.opts.font, body: host.opts.small });
  const pads = () => spreadPad(page);

  const plan = () => {
    const { opts: o, width: w, height: h } = host, short = Math.min(w, h);
    const tall = w / h < 0.95;
    page = { w, h, tall, gutter: (short * o.gutter) / 100, slim: short * 0.035, least: Math.max(26, short * 0.05) };
    const copies = spreadCopy(o.items), kinds = spreadForms(copies.length);
    const units = (v: SpreadWalls) => spreadPush(page, v.map((u, i) => (u / 12) * (spreadUpright(page, i) ? w : h)));
    stops = kinds.map((kind, k) => {
      const f = spreadForm(page, kind), copy = copies[Math.min(k, copies.length - 1)];
      const { walls, setting } = setSpread(page, f, units(f.walls), copy, fonts(), true);
      return { form: f, copy, walls, setting };
    });
    ways = stops.flatMap((s, k) => [s.walls, spreadBetween(page, s.walls, stops[(k + 1) % stops.length].walls, k === stops.length - 1)]);
    ways.push(stops[0].walls);
    grain = 0;
    sim = null;
  };
  /** Stations on whole pixels of this canvas, so that an edge at rest is an edge. */
  const align = (s: number) => {
    if (s === grain) return;
    grain = s;
    page.gutter = (2 * Math.round((Math.min(page.w, page.h) * host.opts.gutter * s) / 200)) / s;
    sharp = ways.map((v) => v.map((u) => Math.round(u * s) / s));
  };
  const station = (wall: number) => (v: number) => {
    const u = clamp(v, 0, sharp.length - 1), i = Math.min(sharp.length - 2, Math.floor(u));
    return sharp[i][wall] + (sharp[i + 1][wall] - sharp[i][wall]) * (u - i);
  };
  const wallsAt = (t: number): SpreadWalls => spreadPush(page, SPREAD_WALLS.map((id, i) => spreadWall(host.score, id, t, station(i))));
  /**
   * Each picture is asked for once, as large as its frames ever get. The camera has a place for every station; a
   * frame that is about to open finds its picture already at the size it opens to.
   */
  const cast = () => {
    const seat = ways.map((v) => spreadCells(page, spreadPush(page, v.slice())).pictures);
    const most = [0, 1, 2, 3].map((): [number, number] => [0, 0]);
    for (let i = 0; i <= 150; i++) spreadCells(page, wallsAt((i / 150) * host.score.end)).pictures.forEach((r, k) => {
      if (r.w > 3 && r.h > 3) most[k] = [Math.max(most[k][0], r.w), Math.max(most[k][1], r.h)];
    });
    plates = most.map(([w, h], k) => {
      const shapes = stops.map((_, i) => seat[2 * i][k]).filter((r) => r.w > 3 && r.h > 3).map((r) => r.w / r.h);
      // Enough to the sides for its widest frame, unless that would leave a flat strip of the picture for the others.
      const shape = shapes.length ? Math.min(Math.max(...shapes), Math.max(1.45, Math.min(...shapes))) : 0.1;
      return [Math.ceil(Math.max(8, w, h * shape) * SPREAD_PLAY), Math.ceil(Math.max(8, h) * SPREAD_PLAY)];
    });
    camera = plates.map(([w, h], k) => {
      const need = seat.map((row) => (row[k].w > 3 && row[k].h > 3 ? SPREAD_PLAY * Math.max(row[k].w / w, row[k].h / h) : 0));
      const n = need.length - 1;
      return need.map((z, i) => {
        for (let j = 1; !z && j <= n; j++) z = need[(i + j) % n]; // the next one that opens
        return z || 1;
      });
    });
  };
  const reach = () => (matchMedia('(pointer: coarse)').matches ? 22 : 12);
  const base = (t: number) => wallsAt(host.scrolled ? seen : Math.min(t, host.score.hold));
  const hands = () => new Sim(spreadHand(page, reach(), host.opts.weight, base), host.input);

  const current = (clock: number, t: number) => {
    const walls = wallsAt(t);
    return host.input.touches.length ? spreadUnder(page, walls, (sim ??= hands()).at(clock).off) : walls;
  };
  let last = { t: 0, clock: 0 };
  const under = (x: number, y: number) => (stops.length && grain ? spreadFind(page, current(last.clock, last.t), x * page.w, y * page.h, reach()) : -1);
  const hover = (e: PointerEvent) => {
    if (e.buttons) return;
    const r = host.root.getBoundingClientRect(), wall = under((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    host.root.style.cursor = wall < 0 ? '' : spreadUpright(page, wall) ? 'col-resize' : 'row-resize';
  };
  host.root.addEventListener('pointermove', hover);

  let stale = true;
  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.items}H`);
      host.needFont(o.small, `${o.items}H`);
      if (['*', 'size', 'font', 'small', 'items', 'gutter'].some((k) => changed.has(k))) plan();
      sim = null;
      stale = true;
      return stops.length;
    },
    grab: (x, y) => under(x, y) >= 0,
    onInput: (t) => (host.scrolled ? (sim = sim && t > 0 ? sim : null)?.forget(t) : sim?.forget(t)),
    dispose: () => host.root.removeEventListener('pointermove', hover),
    draw({ t, clock, still }) {
      const { opts: o, score } = host, s = canvas.width / page.w;
      last = { t, clock };
      seen = t;
      align(s);
      if (stale) { cast(); stale = false; }
      const pictures = plates.map(([w, h], k) => host.plate(`picture${k + 1}`, w, h).canvas);
      const touched = host.input.touches.length > 0;
      if (touched) sim ??= hands();

      /* Where the walls were a moment ago. Words and pictures follow from there. */
      const memo = new Map<number, SpreadWalls>();
      const past = (ago: number): SpreadWalls => {
        const key = Math.round(ago * 960);
        let v = memo.get(key);
        if (!v) {
          v = wallsAt(t - key / 960);
          if (touched) v = spreadUnder(page, v, sim!.at(clock - key / 960).off);
          memo.set(key, v);
        }
        return v;
      };

      const turn = sampleKeys(score.tracks.turn.keys, t), index = Math.round(turn) % stops.length;
      const stop = stops[index];
      // Under a hand the copy is set again for the page as the hand has divided it.
      let setting = stop.setting;
      const off = touched ? sim!.at(clock).off : null;
      if (off && off.some((v) => v !== 0)) setting = setSpread(page, stop.form, spreadUnder(page, stop.walls, off), stop.copy, fonts(), false).setting;

      const ink = spreadInk(o.paper), onRed = spreadInk(o.hot), clear = o.paper === 'transparent';
      const tow = SPREAD_TOW * (0.25 + 1.25 * o.weight);

      const scene = (ctx: CanvasRenderingContext2D, ago: number) => {
        const walls = past(ago), cells = spreadCells(page, walls);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (clear) ctx.clearRect(0, 0, canvas.width, canvas.height);
        else { ctx.fillStyle = o.paper; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.setTransform(s, 0, 0, s, 0, 0);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        const within = (r: SpreadRect, paint: () => void) => {
          if (r.w < 0.4 || r.h < 0.4) return;
          ctx.save();
          ctx.beginPath();
          ctx.rect(r.x, r.y, r.w, r.h);
          ctx.clip();
          paint();
          ctx.restore();
        };

        /* ---- pictures: the frame moves, the picture comes after ---- */
        const look = sampleKeys(score.tracks.look.keys, t - ago);
        cells.pictures.forEach((r, k) => {
          if (r.w < 0.4 || r.h < 0.4) return;
          let [cx, cy] = [0, 0];
          for (let i = 0; i < 6; i++) {
            const q = spreadCells(page, past(ago + i * 0.07)).pictures[k];
            cx += (q.x + q.w / 2) / 6;
            cy += (q.y + q.h / 2) / 6;
          }
          const img = pictures[k], z = camera[k], q = Math.min(z.length - 2, Math.floor(look));
          const zoom = Math.max(z[q] + (z[q + 1] - z[q]) * (look - q), r.w / plates[k][0], r.h / plates[k][1]);
          const w = plates[k][0] * zoom, h = plates[k][1] * zoom;
          const x = clamp(cx - w / 2, r.x + r.w - w, r.x), y = clamp(cy - h / 2, r.y + r.h - h, r.y);
          const u = img.width / w;
          ctx.drawImage(img, (r.x - x) * u, (r.y - y) * u, r.w * u, r.h * u, r.x, r.y, r.w, r.h);
        });

        /* ---- red ---- */
        const red = cells.red;
        ctx.fillStyle = o.hot;
        ctx.fillRect(red.x, red.y, red.w, red.h);
        const u = sampleKeys(score.tracks.turn.keys, t - ago), low = Math.floor(u);
        within(red, () => {
          ctx.fillStyle = onRed;
          for (const i of u === low ? [low] : [low, low + 1]) {
            const copy = stops[i % stops.length].copy, rise = (i - u) * red.h;
            const m = Math.min(pads(), 0.17 * Math.min(red.w, red.h));
            if (copy.figure) {
              const f = spreadFigure(copy.figure, o.font);
              const size = Math.min((red.w - 2 * m) / f.width, (red.h - 2 * m) / (f.up + f.down), red.h * 0.9);
              if (size > 2) {
                ctx.font = fontAt(o.font, size);
                ctx.fillText(copy.figure, red.x + m + f.left * size, red.y + m + f.up * size + rise);
              }
            }
            if (copy.unit) {
              const size = stops[i % stops.length].setting.body;
              ctx.font = fontAt(o.small, size);
              const need = ctx.measureText(copy.unit).width + 2 * m;
              // Too narrow for the word: the block pushes it out through its foot.
              ctx.fillText(copy.unit, red.x + red.w - need + m, red.y + red.h - m + Math.max(0, need - red.w) * 1.5 + rise);
            }
          }
        });

        /* ---- words: pushed at once, towed late ---- */
        const [x0, y0] = page.tall ? [-1, 4] : [0, 4];
        const at = (v: SpreadWalls, wall: number) => (wall < 0 ? 0 : v[wall]);
        const hang = (wall: number, late: number) => (wall < 0 ? 0 : Math.max(at(walls, wall), at(past(ago + late), wall)));
        const count = Math.max(1, setting.letters.length - 1);
        ctx.fillStyle = ink;
        within(cells.title, () => {
          if (setting.size > 0) {
            ctx.font = fontAt(o.font, setting.size);
            setting.letters.forEach((g, i) => {
              const late = tow * 0.62 * Math.min(1, i / Math.max(4, count));
              ctx.fillText(g.ch, hang(x0, late) + g.x, hang(y0, late) + g.y);
            });
          }
          if (!setting.apart) lines(x0, y0);
        });
        if (setting.apart) within(cells.note, () => lines(x0, page.tall ? 0 : -1));
        function lines(across: number, down: number) {
          ctx.font = fontAt(o.small, setting.body);
          setting.lines.forEach((l, i) => {
            // Under a headline the paragraph waits for the last letter.
            const late = tow * ((setting.apart ? 0.3 : 0.64) + 0.7 * (i / Math.max(6, setting.lines.length)));
            const [x, y] = [hang(across, late), hang(down, late)];
            const rest = x === at(walls, across) && y === at(walls, down);
            ctx.fillText(l.s, x + l.x, rest ? Math.round((y + l.y) * s) / s : y + l.y);
          });
        }
      };

      /* ---- shutter: only for what is fast, and never for a reader who sets the pace himself ---- */
      const open = 1 / 55;
      let n = 1;
      if (!host.scrolled) {
        const [p, q] = [past(-open / 2), past(open / 2)];
        const turned = Math.abs(sampleKeys(score.tracks.turn.keys, t + open / 2) - sampleKeys(score.tracks.turn.keys, t - open / 2)) * page.h;
        const far = Math.max(turned, ...p.map((v, i) => Math.abs(v - q[i]))) * s;
        n = far < 2.5 ? 1 : Math.min(still ? 40 : 8, Math.ceil(far / (still ? 2 : 5)));
      }
      if (n === 1) { scene(front, 0); return; }
      if (spare.width !== canvas.width || spare.height !== canvas.height) { spare.width = canvas.width; spare.height = canvas.height; }
      front.setTransform(1, 0, 0, 1, 0, 0);
      front.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < n; i++) {
        scene(back, ((i + 0.5) / n - 0.5) * open);
        front.globalCompositeOperation = clear ? 'lighter' : 'source-over';
        front.globalAlpha = clear ? 1 / n : 1 / (i + 1);
        front.drawImage(spare, 0, 0);
      }
      front.globalAlpha = 1;
      front.globalCompositeOperation = 'source-over';
    },
  };
}

/** While scrolling, a spread at rest gets more of the way than the change to the next one. */
const spreadPace = (share: number, score: Score): number => {
  const cuts = [0, ...(score.marks ?? []).filter((m) => m.label !== '換字' && m.t <= score.hold + 1e-6).map((m) => m.t)];
  const parts = cuts.slice(1).map((t, i) => ({ from: cuts[i], to: t, way: (t - cuts[i]) * (i % 2 ? 1 : 1.45) }));
  let left = clamp(share) * parts.reduce((sum, p) => sum + p.way, 0);
  for (const p of parts) {
    if (left <= p.way) return (p.from + (p.to - p.from) * (p.way ? left / p.way : 0)) / score.hold;
    left -= p.way;
  }
  return 1;
};

export const spread = define({
  id: 'spread',
  params,
  score: (o) => scoreSpread(spreadForms(spreadCopy(o.items).length).length, o.stay, o.weight, o.seed),
  mount,
  poster: 0.5,
  ratio: 0.8462,
  interactive: 'press',
  settle: 1.5,
  media: mediaKit,
  scroll: scrollKit,
  pace: spreadPace,
  say: (o: Options) => spreadCopy(o.items).map((c) => [c.head, c.text, [c.figure, c.unit].filter(Boolean).join(' ')].filter(Boolean).join('. ')).join('\n'),
});
