import {
  at, clamp, color, curves, define, ease, font, fontAt, mix, num, pick, sampleKeys, text,
  Sim, type CommonOptions, type Host, type Renderer, type Score, type Values,
} from '../../core';
import { tallyPlaces, tallyRead, tallySet, tallyShare, tallyUnit, type TallyData, type TallyFormat } from './data';
import {
  TALLY_BACK, TALLY_BARS, TALLY_COINS, TALLY_DISCS, TALLY_FALL, TALLY_FIELD, TALLY_FILL, TALLY_ROWS, TALLY_STEPS, TALLY_WORD,
  tallyFit, tallyPlan, type TallyGroup, type TallyPlan,
} from './plan';
import { TallyPaint, type TallyLine } from './paint';
import { tallyForget } from './word';
import { TALLY_DT, tallyFalling, tallyHand, type TallyTouch } from './hand';

/**
 * Tally: a small table, told by the same few hundred dots. They stand as bars, run together into circles, are set as a
 * page, come up to the lens one row at a time and lie down as the total. No dot is ever added or taken away, and
 * every figure on the stage is the number of dots that stand there. Names leave before the dots do, and land after them.
 *
 * hand.ts is what a visitor's fingers do to them.
 * paint.ts draws them. data.ts reads the table, plan.ts gives every dot its place in every pose, word.ts fills a word with an exact number of them.
 */
const params = {
  data: text('Sleep 56 h\nWork 40 h\nScreens 21 h\nMeals 14 h\nHome 14 h\nTravel 7 h\nYours 16 h', '資料', { max: 400, multiline: true, hint: '一行一項：名稱加數字，可帶單位；最多九行' }),
  row: num(7, '主角', { min: 1, max: 9, step: 1, unit: '行', hint: '第幾行用強調色，中段會放大這一行' }),
  title: text('One week', '標題', { max: 60 }),
  word: text('', '最後排成', { max: 16, hint: '留空 = 總和' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '大字用這個粗細，小字自動用中等粗細' }),
  dots: num(700, '點數', { min: 300, max: 1200, step: 50, unit: '點', hint: '大約幾點；一點代表多少會自動取整數' }),
  size: num(0.84, '點的大小', { min: 0.45, max: 1, hint: '1 = 點和點相切' }),
  format: pick('comma', '數字格式', { comma: '1,234.5', space: '1 234.5', point: '1.234,5', short: '1.2K', plain: '1234.5' }),
  weight: num(0.4, '重量', { min: 0, max: 1, hint: '起步前退多少，到位時衝過頭多少' }),
  rest: num(0.5, '停留', { min: 0.1, max: 2, step: 0.05, unit: '秒', hint: '每一種排法站多久' }),
  ground: color('#0a0a0a', '底色', { clear: true }),
  ink: color('#f4f4f2', '點的顏色'),
  hot: color('#f0240a', '強調色'),
};
type Options = Values<typeof params> & CommonOptions;

function score(o: Values<typeof params>): Score {
  const w = o.weight, s = o.rest;
  const pour = 0.36 + s * 0.6, pourFor = 0.54 + 0.14 * w, pourOver = 0.46;
  const lay = pour + pourFor + pourOver + 0.18 + s * 0.6, layFor = 0.54 + 0.1 * w, layOver = 0.46;
  const leave = lay + layFor + layOver + 0.34 + s * 0.8, leaveFor = 0.56, leaveOver = 0.12;
  const pull = leave + leaveFor + leaveOver + 0.1 + s * 1.7, pullFor = 0.92 + 0.1 * w, lie = pull + 0.2, lieFor = 0.66 + 0.1 * w, lieOver = 0.22;
  const whole = lie + lieFor + lieOver, hold = whole + 1.5;
  const fall = hold + 0.02, end = fall + TALLY_FALL + TALLY_FILL + 0.3;
  const each = (over: number) => over / TALLY_STEPS, count = TALLY_STEPS + 1;
  return {
    tracks: {
      pour: { label: '收成圓', count, each: each(pourOver), keys: [{ t: pour, v: 0, e: [0.62, -0.1 - 0.3 * w, 0.24, 1 + 0.14 * w] }, { t: pour + pourFor, v: 1 }] },
      turn: { label: '圓盤轉動', unit: '圈', count: 1, keys: [{ t: pour, v: -0.62, e: [0.2, 0.5, 0.3, 1] }, { t: pour + pourFor + pourOver, v: 0, e: [0.4, 0.1, 0.8, 0.4] }, { t: lay, v: 0.03, e: [0.5, 0.1, 0.7, 0.8] }, { t: lay + layFor + layOver, v: 0.8 }] },
      lay: { label: '排成段落', count, each: each(layOver), keys: [{ t: lay, v: 0, e: [0.5, 0, 0.16, 1 + 0.08 * w] }, { t: lay + layFor, v: 1 }] },
      leave: { label: '離群', count, each: leaveOver / 20, keys: [{ t: leave, v: 0, e: [0.66, -0.1 - 0.35 * w, 0.14, 1] }, { t: leave + leaveFor, v: 1 }] },
      pull: { label: '退後', count: 1, keys: [{ t: pull, v: 0, e: [0.4, -0.06 - 0.1 * w, 0.4, 1 + 0.06 * w] }, { t: pull + pullFor, v: 1 }] },
      lie: { label: '排成大字', count, each: each(lieOver), keys: [{ t: lie, v: 0, e: [0.45, 0, 0.25, 1 + 0.08 * w] }, { t: lie + lieFor, v: 1 }] },
      swell: { label: '掃過大字', count: 1, keys: [{ t: whole - 0.1, v: 0, e: [0.45, 0, 0.4, 1] }, { t: hold - 0.05, v: 1 }] },
      fall: { label: '落回長條', count, each: each(TALLY_FILL), keys: [{ t: fall, v: 0, e: 'linear' }, { t: fall + TALLY_FALL, v: 1 }] },
    },
    marks: [{ t: pour, label: '收成圓' }, { t: lay, label: '排開' }, { t: leave, label: '離群' }, { t: pull, label: '成字' }, { t: fall, label: '落下' }],
    hold,
    end,
  };
}

/** The track that brings the dots to each pose. */
const TALLY_WAYS = ['', 'pour', 'lay', 'leave', 'lie', 'fall'] as const;
/** Half the time that the shutter is open, in seconds. */
const TALLY_SHUTTER = 0.5 / 90;

interface TallyWay { from: number; to: number; each: number; keys: Score['tracks'][string]['keys'] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const paint = new TallyPaint(canvas);
  const ctx = paint.pen;
  let plan!: TallyPlan;
  let data!: TallyData;
  let unit = 1, places = 0, unitPlaces = 0, sum = 0, plain = '';
  let ways: TallyWay[] = [];
  let timed: Score | null = null;
  /** When a name can land in each pose without a dot in its way. */
  let come: number[][] = [];
  /** When the first dot sets out for a pose, and when the last one has reached it. */
  let first: number[] = [], last: number[] = [];
  /** The header leaves for the close-up, whose own line takes its place, and comes back over the word at this time. */
  let back = 0, header = 1;
  const spot = { x: 0, y: 0, r: 0 };
  let ax = new Float32Array(0), ay = ax, bx = ax, by = ax, rr = ax;
  /** What is written over this frame, in which colour, and the windows it needs in the crowd. */
  let lines: TallyLine[] = [], windows: number[][] = [], tint = '';

  const figure = (v: number, p = places) => data.before + tallySet(v, p, host.opts.format as TallyFormat);
  const withUnit = (said: string) => said + (data.after ? (data.after === '%' || data.after === '°' ? '' : '\u2009') + data.after : '');

  const time = () => {
    timed = host.score;
    ways = TALLY_WAYS.map((id) => {
      const track = id ? host.score.tracks[id] : { keys: [{ t: -1, v: 1 }], each: 0 };
      return { from: track.keys[0].t, to: track.keys[track.keys.length - 1].t, each: track.each ?? 0, keys: track.keys };
    });
    const pull = host.score.tracks.pull.keys;
    first = ways.map((w, k) => (k === TALLY_WORD ? Math.min(w.from, pull[0].t) : w.from));
    last = ways.map((w, k) => (k ? w.to + w.each * plan.lag[k].reduce((a, b) => Math.max(a, b), 0) : 0));
    last[TALLY_WORD] = Math.max(last[TALLY_WORD], pull[pull.length - 1].t);
    come = ways.map((_, k) => clearing(k));
  };

  /** Where the name of row g stands in pose k: left, top, right, bottom. */
  const plot = (k: number, g: TallyGroup): [number, number, number, number] => {
    const { small, mid, type, margin, bars, word, table, wide, rail, coins } = plan, right = host.width - margin;
    if (k === TALLY_DISCS) return wide
      ? [g.disc.x - g.disc.r, g.disc.foot + type.discFigure * 0.2, g.disc.x - g.disc.r + Math.max(g.disc.r * 2, small * 3), g.disc.foot + type.discFigure * 1.1 + type.discName * 1.6]
      : [rail, g.disc.y - type.discFigure * 0.4, right, g.disc.y + type.discFigure * 0.4];
    if (k === TALLY_FIELD) return [g.head.x, g.head.y + plan.deepest * g.head.size - g.head.h, g.head.x + g.head.w, g.head.y + plan.deepest * g.head.size];
    if (k === TALLY_COINS) return [coins.x, plan.head - mid * 0.8, right, plan.head + mid * 0.2];
    if (k === TALLY_WORD) {
      const y = table ? table.y + plan.groups.indexOf(g) * table.line : word.y + word.h + mid * 1.5;
      return [table ? margin : word.x, y - mid * 0.8, right, y + mid * 0.2];
    }
    const top = bars.base - Math.ceil(g.count / bars.columns) * bars.pitch;
    return [g.bar.x, top - type.barFigure, g.bar.x + g.bar.w, top - type.barFigure * 0.3];
  };

  /** For every row the moment when it stands complete in pose k and no dot crosses its name any more: found by going back from the end. */
  const clearing = (k: number): number[] => {
    const { groups, n } = plan;
    if (!k) return groups.map(() => -9);
    const w = ways[k], out = groups.map((g) => {
      if (!g.count) return last[k];
      let t = k === TALLY_WORD ? last[k] - 0.1 : 0;
      for (let i = g.from; i < g.from + g.count; i++) t = Math.max(t, w.from + plan.lag[k][i] * w.each + (w.to - w.from) * (k === TALLY_BACK ? plan.drop[i] : 0.86));
      return t;
    });
    const open: { i: number; at: number[] }[] = groups.map((g, i) => ({ i, at: plot(k, g) })).filter(({ i }) => groups[i].count);
    if (k === TALLY_WORD) { back = first[k] + 0.2; open.push({ i: -1, at: [0, 0, host.width, plan.head + plan.small * 0.3] }); }
    for (let t = last[k] - 0.03; t > first[k] && open.length; t -= 0.03) {
      wind(t, t);
      for (let i = 0; i < n && open.length; i++) {
        if (t >= ways[k].to + plan.lag[k][i] * ways[k].each && k !== TALLY_WORD) continue;
        place(i, t);
        for (let q = open.length - 1; q >= 0; q--) {
          const [x0, y0, x1, y1] = open[q].at;
          if (spot.x + spot.r < x0 || spot.x - spot.r > x1 || spot.y + spot.r < y0 || spot.y - spot.r > y1) continue;
          if (open[q].i < 0) back = t + 0.03;
          else out[open[q].i] = Math.max(out[open[q].i], t + 0.03);
          open.splice(q, 1);
        }
      }
    }
    return out;
  };

  /** Axes of a route: the one that leads, and the one that follows. They make the bend; the track makes the timing. */
  const lead = (e: number) => (e <= 0 ? e * 1.6 : e >= 1 ? 1 + (e - 1) * 0.5 : 1 - (1 - e) * (1 - e));
  const follow = (e: number) => (e <= 0 ? e * 0.4 : e >= 1 ? 1 + (e - 1) * 1.6 : e * e * (1.4 - 0.4 * e));

  let turned = 0; // of the largest disc, in turns, at the moment asked for
  const stand = (k: number, i: number) => {
    spot.r = plan.r[k];
    spot.x = plan.x[k][i];
    spot.y = plan.y[k][i];
    if (k === TALLY_COINS && hung) { spot.x = plan.wall.x[i]; spot.y = plan.wall.y[i]; }
    if (k !== TALLY_DISCS) return;
    // The discs run in one another like gears: neighbours turn against each other, small ones faster.
    const g = plan.groups[plan.of[i]].disc;
    const a = turned * Math.PI * 2 * (plan.of[i] & 1 ? -1 : 1) * Math.min(3, plan.r[1] > 0 ? discMost / g.r : 1);
    const c = Math.cos(a), s = Math.sin(a), px = spot.x;
    spot.x = g.x + c * px - s * spot.y;
    spot.y = g.y + s * px + c * spot.y;
  };
  let discMost = 1;
  /** The crowd has gone round to its place in the wall. It does so between two frames, while it is out of the picture. */
  let hung = false;
  /** Stepping back from the wall: its middle, and how large it is. Equal steps in time are equal ratios in size. */
  let wx = 0, wy = 0, scale = 1;
  const wind = (t: number, frame: number) => {
    turned = at(host.score, 'turn', t);
    hung = frame >= Math.min(first[TALLY_WORD], Math.max(last[TALLY_COINS], first[TALLY_WORD] - 0.05));
    const back = at(host.score, 'pull', t), w = plan.wall;
    wx = mix(w.ax, w.bx, back); wy = mix(w.ay, w.by, back); scale = (w.q / w.p) ** back;
  };

  /** Where dot i is at time t. */
  const place = (i: number, t: number) => {
    let k = TALLY_BACK, local = 0;
    for (; k > 0; k--) {
      local = t - plan.lag[k][i] * ways[k].each;
      if (k === TALLY_WORD ? t > first[k] : local > ways[k].from) break;
    }
    if (!k) return stand(0, i);
    const w = ways[k];
    if (k === TALLY_WORD && t < last[k]) {
      // The lens pulls back from the wall while its lines give way to the outline of the word.
      const e = local <= w.from ? 0 : local >= w.to ? 1 : sampleKeys(w.keys, local), { wall } = plan, grown = wall.p / wall.q;
      spot.x = wx + mix(wall.x[i] - wall.ax, (plan.x[k][i] - wall.bx) * grown, e) * scale;
      spot.y = wy + mix(wall.y[i] - wall.ay, (plan.y[k][i] - wall.by) * grown, e) * scale;
      spot.r = plan.r[TALLY_COINS] * scale * mix(1, (plan.r[k] / plan.r[TALLY_COINS]) * grown, clamp(e));
      return;
    }
    if (local >= w.to) return stand(k, i);
    const e = sampleKeys(w.keys, local);
    stand(k - 1, i);
    const { x, y, r } = spot;
    stand(k, i);
    if (k === TALLY_BACK) {
      const u = clamp(e / plan.drop[i]), down = spot.y > y;
      spot.x = mix(x, spot.x, u * u * (3 - 2 * u));
      spot.y = mix(y, spot.y, down ? u * u : u * (2 - u));
      spot.r = mix(r, spot.r, u);
      return;
    }
    spot.x = mix(x, spot.x, k === TALLY_COINS ? e : follow(e));
    spot.y = mix(y, spot.y, k === TALLY_COINS ? e : lead(e));
    spot.r = Math.max(0.1, mix(r, spot.r, clamp(e, -0.2, 1)));
  };

  const line = (said: string, x: number, y: number, size: number, shown: number, align: CanvasTextAlign = 'left') => {
    if (shown > 0 && said) lines.push({ font: ctx.font, paint: tint, said, x, y, size, shown, align });
  };
  const name = (said: string, x: number, y: number, size: number, width: number, shown: number) => {
    const [cut, fitted] = tallyFit(ctx, said, plain, size, width);
    ctx.font = fontAt(plain, fitted);
    line(cut, x, y, size, shown);
  };
  const show = (k: number, g: number, t: number, stays = false) => {
    if (k > TALLY_BARS && k < TALLY_BACK && !plan.groups[g].count) return 0;
    return ease(curves.settle, (t - come[k][g]) / 0.3) * (stays || k === TALLY_BACK ? 1 : 1 - ease(curves.gather, (t - first[k + 1] + 0.16) / 0.16));
  };

  /** The pose that the story is in, or on its way to. */
  const bound = (t: number) => {
    let pose = TALLY_BACK;
    while (pose > 0 && t <= first[pose]) pose--;
    return pose;
  };

  let sim: Sim<TallyTouch> | null = null;
  const hands = () => new Sim<TallyTouch>(tallyHand({
    plan: () => plan,
    size: () => [host.width, host.height],
    halt: (t) => {
      const pose = Math.min(TALLY_WORD, bound(t));
      return { pose, stop: Math.max(t, last[pose]) };
    },
    story: (t, x, y, r) => {
      wind(t, t);
      for (let i = 0; i < plan.n; i++) { place(i, t); x[i] = spot.x; y[i] = spot.y; r[i] = spot.r; }
    },
    weight: () => host.opts.weight,
    home: () => host.opts.loop,
  }), host.input);

  /** How far each name has come up in each pose, and how many dots stand there. */
  const seen = Array.from({ length: 6 }, () => new Float32Array(TALLY_ROWS));
  const here = Array.from({ length: 6 }, () => new Int32Array(TALLY_ROWS));
  /** Highest stack of every bar, in rows. */
  const tops = new Float32Array(TALLY_ROWS);

  const tell = (t: number, held = -1) => {
    const { n, groups, of } = plan;
    here.forEach((h) => h.fill(0));
    for (let i = 0; i < n; i++) {
      let k = held < 0 ? TALLY_BACK : held;
      while (held < 0 && k > 0 && t <= (k === TALLY_WORD ? first[k] : ways[k].from + plan.lag[k][i] * ways[k].each)) k--;
      const landed = k ? ways[k].from + plan.lag[k][i] * ways[k].each + (ways[k].to - ways[k].from) * (k === TALLY_BACK ? plan.drop[i] : 0.86) : -9;
      if (t >= landed) here[k][of[i]]++;
    }
    groups.forEach((g, i) => {
      for (let k = 0; k < 6; k++) seen[k][i] = held < 0 ? show(k, i, t) : k === held ? show(k, i, t, true) : 0;
      tops[i] = Math.ceil(g.count / plan.bars.columns);
    });
    const off = 1 - ease(curves.gather, (t - first[TALLY_COINS] + 0.16) / 0.16), on = ease(curves.settle, (t - back) / 0.3);
    header = !n || (held >= 0 && held < TALLY_COINS) ? 1 : held === TALLY_COINS ? off : Math.max(off, on);
  };

  /** The same, once a hand has been in it. */
  const tellTouch = (s: TallyTouch, t: number) => {
    const { n, groups, bars } = plan;
    const falling = s.fell >= 0;
    const pose = bound(s.stop);
    if (pose === TALLY_BACK) tell(s.stop);
    else tell(t, falling ? pose : s.pose);
    if (falling) {
      const since = t - s.fell, was = seen.map((v) => v.some((p) => p > 0));
      for (let k = 1; k < 5; k++) for (let i = 0; i < groups.length; i++) seen[k][i] *= 1 - ease(curves.gather, since / 0.18);
      if (!was[0]) groups.forEach((g, i) => {
        let down = g.count ? 0 : TALLY_FALL;
        for (let q = g.from; q < g.from + g.count; q++) down = Math.max(down, s.wait[q] + s.long[q]);
        seen[0][i] = ease(curves.settle, (since - down) / 0.3);
      });
      header = Math.max(header, ease(curves.settle, (since - TALLY_FALL - TALLY_FILL) / 0.3));
    }
    if (s.pose !== TALLY_BARS) return;
    here[0].fill(0); tops.fill(0);
    for (let i = 0; i < n; i++) {
      const gone = falling ? tallyFalling(s, plan, i, t, spot) : 1;
      const column = gone > 0 ? s.column[i] : s.oldColumn[i], level = gone > 0 ? s.level[i] : s.oldLevel[i];
      if (column < 0 || (falling ? gone > 0 && gone < 1 : s.y[i] < s.ay[i] - bars.pitch * 0.6)) continue;
      const bar = Math.floor(column / bars.columns);
      here[0][bar]++;
      tops[bar] = Math.max(tops[bar], level + 1);
    }
  };

  let touched = '';
  return {
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      const px = x * host.width, py = y * host.height;
      for (let i = 0; i < plan.n; i++) if (Math.hypot((ax[i] + bx[i]) / 2 - px, (ay[i] + by[i]) / 2 - py) < Math.max(24, rr[i] + 14)) return true;
      return false;
    },
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || changed.has('size') || keys.some((k) => changed.has(k));
      plain = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '600 ');
      host.needFont(o.font, `${o.word}0123456789,.`);
      host.needFont(plain, `${o.data}${o.title}0123456789`);
      if (changed.has('font')) tallyForget();
      if (any('data', 'dots', 'format', 'size', 'row', 'word', 'font')) {
        data = tallyRead(o.data);
        const values = data.rows.map((q) => q.value);
        sum = values.reduce((a, b) => a + b, 0);
        unit = tallyUnit(sum, o.dots);
        places = tallyPlaces(values);
        unitPlaces = tallyPlaces([unit]);
        const counts = tallyShare(values, unit);
        let hot = Math.min(Math.round(o.row), data.rows.length) - 1;
        if (!counts[hot]) hot = counts.findIndex((c) => c > 0);
        plan = tallyPlan({
          rows: data.rows, counts, hot, width: host.width, height: host.height, size: o.size, font: o.font, plain,
          said: o.word.trim() || figure(sum), heads: data.rows.map((q) => `${q.label} ${withUnit(figure(q.value))}`.trim()), figures: data.rows.map((q) => figure(q.value)),
        });
        discMost = Math.max(1, ...plan.groups.map((g) => g.disc.r));
        ax = new Float32Array(plan.n); ay = new Float32Array(plan.n); bx = new Float32Array(plan.n); by = new Float32Array(plan.n); rr = new Float32Array(plan.n);
        paint.seat(plan.n);
        timed = null;
      }
      return 1;
    },
    draw({ t, clock }) {
      if (timed !== host.score) time();
      const { opts: o, width: W, height: H, score: s } = host;
      const { n, groups, of } = plan;
      const G = groups.length;
      const px = canvas.width / W;
      let bullet: number[] | null = null;
      lines = []; windows = [];

      /* ---- where the dots are, and how far they go while the shutter is open ---- */
      const open = TALLY_SHUTTER;
      const key = JSON.stringify([W, H, o.data, o.dots, o.row, o.weight, o.loop, s.hold, s.end, plan.x[0][0]]);
      if (key !== touched) { touched = key; sim = null; }
      const hand = host.input.touches.length ? (sim ??= hands()).at(clock) : null, mine = hand?.on ? hand : null;
      if (mine) {
        const lead = clock - Math.floor(clock / TALLY_DT + 1e-6) * TALLY_DT;
        for (let i = 0; i < n; i++) {
          if (mine.fell >= 0) {
            tallyFalling(mine, plan, i, clock - open, spot); ax[i] = spot.x; ay[i] = spot.y;
            tallyFalling(mine, plan, i, clock + open, spot); bx[i] = spot.x; by[i] = spot.y; rr[i] = spot.r;
            continue;
          }
          ax[i] = mine.x[i] + mine.vx[i] * (lead - open); ay[i] = mine.y[i] + mine.vy[i] * (lead - open);
          bx[i] = mine.x[i] + mine.vx[i] * (lead + open); by[i] = mine.y[i] + mine.vy[i] * (lead + open); rr[i] = mine.r[i];
        }
        tellTouch(mine, clock);
      } else {
        wind(t - open, t);
        for (let i = 0; i < n; i++) { place(i, t - open); ax[i] = spot.x; ay[i] = spot.y; }
        wind(t + open, t);
        for (let i = 0; i < n; i++) { place(i, t + open); bx[i] = spot.x; by[i] = spot.y; rr[i] = spot.r; }
        tell(t);
      }
      // One wave runs through the word. It lifts what it passes; a hand that comes down stops it.
      const wave = at(s, 'swell', mine ? mine.stop : t), calm = !mine ? 1 : mine.pose === TALLY_WORD ? clamp(1 - (clock - mine.stop) / 0.2) : 0;
      if (wave > 0 && wave < 1 && calm > 0) {
        const { x, w } = plan.word, width = w * 0.12, middle = x - width * 2.4 + (w + width * 4.8) * wave, much = Math.min(0.96 / o.size - 1, 0.13) * calm, lift = plan.wall.q * 1.1 * calm;
        for (let i = 0; i < n; i++) {
          const up = Math.exp(-(((ax[i] - middle) / width) ** 2));
          rr[i] *= 1 + much * up;
          ay[i] -= lift * up; by[i] -= lift * up;
        }
      }

      for (let i = 0; i < n; i++) {
        // However fast it goes, a smear stays short enough to be told as one dot.
        const long = Math.hypot(bx[i] - ax[i], by[i] - ay[i]), over = long > rr[i] * 1.4 ? 0.5 - (rr[i] * 0.7) / long : 0;
        if (over > 0) {
          const dx = (bx[i] - ax[i]) * over, dy = (by[i] - ay[i]) * over;
          ax[i] += dx; ay[i] += dy; bx[i] -= dx; by[i] -= dy;
        }
        paint.run[i * 4] = ax[i] * px; paint.run[i * 4 + 1] = ay[i] * px; paint.run[i * 4 + 2] = bx[i] * px; paint.run[i * 4 + 3] = by[i] * px;
        paint.kind[i * 2] = rr[i] * px; paint.kind[i * 2 + 1] = of[i] === plan.hot ? 1 : 0;
      }

      /* ---- figures: so many dots have arrived ---- */
      const amount = (k: number, g: number) => (here[k][g] === groups[g].count ? groups[g].value : here[k][g] * unit);
      const { small, mid, type, margin } = plan;
      groups.forEach((g, i) => {
        tint = g.hot ? o.hot : o.ink;
        /* bars */
        for (const k of [TALLY_BARS, TALLY_BACK]) {
          const p = seen[k][i];
          if (p <= 0) continue;
          const pitch = plan.bars.pitch, x = g.bar.x + (pitch * (1 - o.size)) / 2;
          name(g.label, x, plan.bars.base + small * 1.45, type.barName, (i < G - 1 ? groups[i + 1].bar.x : W - margin * 0.4 + small * 0.4) - g.bar.x - small * 0.4, p);
          ctx.font = fontAt(plain, type.barFigure);
          line(figure(amount(k, i)), x, plan.bars.base - tops[i] * pitch - type.barFigure * 0.3, type.barFigure, p);
        }
        if (!g.count) return;
        /* discs */
        let p = seen[TALLY_DISCS][i];
        if (p > 0) {
          const said = figure(amount(1, i));
          ctx.font = fontAt(plain, type.discFigure);
          if (plan.wide) {
            const x = g.disc.x - g.disc.r;
            line(said, x, g.disc.foot + type.discFigure * 1.1, type.discFigure, p);
            name(g.label, x, g.disc.foot + type.discFigure * 1.1 + type.discName * 1.35, type.discName, W * 0.3, p);
          } else {
            const y = g.disc.y + type.discFigure * 0.36;
            line(said, W - margin, y, type.discFigure, p, 'right');
            name(g.label, plan.rail, y, type.discName, W - margin * 1.6 - plan.rail - ctx.measureText(said).width, p);
          }
        }
        /* field */
        p = seen[TALLY_FIELD][i];
        if (p > 0) {
          const { x, y, size, w, h } = g.head;
          ctx.font = fontAt(plain, size);
          // What a hand pushes about passes behind the name.
          windows.push([x - 1, y + plan.deepest * size - h * p, w + 2, h * p]);
          line(`${g.label} ${withUnit(figure(amount(2, i)))}`.trim(), x, y, size, p);
        }
        /* coins */
        p = g.hot ? seen[TALLY_COINS][i] : 0;
        if (p > 0) {
          const y = plan.head, gap = plan.r[3] * (1 / o.size - 1);
          ctx.font = fontAt(plain, mid);
          const share = `${Number(((here[3][i] / n) * 100).toFixed(1))}%`, wide = ctx.measureText(share).width;
          name(`${g.label} ${withUnit(figure(amount(3, i)))}`.trim(), plan.coins.x + gap, y, mid, plan.coins.w - gap * 2 - wide - mid, p);
          ctx.font = fontAt(plain, mid);
          line(share, plan.coins.x + plan.coins.w - gap, y, mid, p, 'right');
        }
        /* the word */
        p = seen[TALLY_WORD][i];
        if (p > 0 && plan.table) {
          const y = plan.table.y + i * plan.table.line;
          ctx.font = fontAt(plain, small);
          line(g.label, margin, y, small, p);
          line(withUnit(figure(amount(4, i))), W - margin, y, small, p, 'right');
        } else if (p > 0 && g.hot) {
          ctx.font = fontAt(plain, mid);
          const said = `${g.label} ${withUnit(figure(amount(4, i)))}`.trim(), wide = ctx.measureText(said).width;
          name(said, Math.max(margin, Math.min(plan.word.hotX, W - margin - wide)), plan.word.y + plan.word.h + mid * 1.5, mid, W - margin * 2, p);
        }
      });
      // A word instead of the total: then the total stands under it, unless the name of the red share is in its place.
      const p = n && o.word.trim() && !plan.table ? seen[TALLY_WORD][plan.hot] : 0;
      if (p > 0) {
        tint = o.ink;
        ctx.font = fontAt(plain, mid);
        const said = withUnit(figure(sum)), left = plan.word.hotX - plan.word.x > ctx.measureText(said).width + mid;
        line(said, left ? plan.word.x : plan.word.x + plan.word.w, plan.word.y + plan.word.h + mid * 1.5, mid, p, left ? 'left' : 'right');
      }

      if (mine?.gripped) {
        // What the hand holds, written beside it.
        ctx.font = fontAt(plain, plan.type.barFigure);
        const size = plan.type.barFigure, said = figure(mine.gripped * unit), wide = ctx.measureText(said).width;
        const over = mine.hy - plan.r[0] * 1.3 * Math.sqrt(mine.gripped) - size * 0.35, x = clamp(mine.hx, margin + wide / 2, W - margin - wide / 2);
        windows.push([x - wide / 2 - size * 0.16, over - size * 0.84, wide + size * 0.32, size * 0.96]);
        tint = o.ink;
        line(said, x, over, size, 1, 'center');
      }

      /* ---- header ---- */
      if (header > 0) {
        tint = o.ink;
        const legend = n ? `= ${withUnit(figure(unit, unitPlaces))}` : '';
        ctx.font = fontAt(plain, small);
        const wide = legend ? ctx.measureText(legend).width : 0;
        line(legend, W - margin, plan.head, small, header, 'right');
        if (legend) bullet = [W - margin - wide - small * 0.8, plan.head - small * 0.36, small * 0.36 * clamp(header * 1.5 - 0.5)];
        const [title, size] = tallyFit(ctx, o.title, plain, small, W - margin * 3 - wide);
        ctx.font = fontAt(plain, size);
        line(title, margin, plan.head, small, header);
      }
      paint.draw(n, windows, lines, bullet, px, o);
    },
    dispose: () => paint.dispose(),
  };
}

export const tally = define({
  id: 'tally',
  params,
  score,
  mount,
  poster: 0.96,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.8,
  least: () => 1,
  say: (o: Options) => {
    const { rows, before, after } = tallyRead(o.data);
    const list = rows.map((q) => `${q.label} ${before}${q.value}${after}`).join(', ');
    return [o.title, list, o.word.trim() || String(Number(rows.reduce((a, q) => a + q.value, 0).toFixed(3)))].filter(Boolean).join('. ');
  },
});
