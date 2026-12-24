import type { Session } from '../session';
import { h, spring } from '../lib/dom';
import { signal, type Signal } from '../lib/signal';
import { choice, key, lamp } from './controls';
import { icons } from './icons';
import { createOnion } from './onion';
import { bag, sized } from './util';

const RATIOS = [
  { value: 'fill', name: '填滿' },
  { value: '16:9', name: '16:9' },
  { value: '1:1', name: '1:1' },
  { value: '9:16', name: '9:16' },
] as const;
type Ratio = (typeof RATIOS)[number]['value'];

/** How the picture is being looked at. Nothing here changes the piece. */
export interface View {
  onion: Signal<boolean>;
  count: Signal<number>;
  step: Signal<number>;
  /** The aspect as a single key that walks through the choices, for narrow layouts. */
  ratioKey: HTMLElement;
  guideKey: HTMLElement;
}

/** Pieces already handled in this visit. */
const tried = new Set<string>();

export function createStage(session: Session) {
  const b = bag();
  const ratio = signal<Ratio>('fill');
  const guides = signal(false);
  const onion = signal(false);
  const count = signal(2);
  const step = signal(3);

  /* ---- controls ---- */
  const ratioKey = key(b, '畫面比例', icons.ratio('fill'), () => {
    ratio.set((r) => RATIOS[(RATIOS.findIndex((x) => x.value === r) + 1) % RATIOS.length].value);
  }, 'bn-ratio');
  const flip = () => guides.set((v) => !v);
  const guideKey = key(b, '安全框', icons.guides(), flip, 'bn-guide');
  const railGuide = key(b, '安全框', icons.guides(), flip);
  const pick = choice<Ratio>(b, { label: '畫面比例', value: 'fill', vertical: true, items: RATIOS.map((r) => ({ value: r.value, name: r.name, face: icons.ratio(r.value) })), change: ratio.set });

  /* ---- frame ---- */
  const safe = h('div.bn-safe', { 'aria-hidden': 'true', hidden: true }, h('i'), h('i'), h('b'));
  const skin = createOnion(session, { on: onion, count, step });
  b.add(skin.destroy);
  const frame = h('div.bn-frame', null, session.stage, skin.el, safe);
  const crops = ['tl', 'tr', 'br', 'bl'].map((c) => h(`i.bn-crop.${c}` as 'i.x'));
  const size = h('span.bn-size', { 'aria-hidden': 'true' });
  const ticks = h('div.bn-ticks', { 'aria-hidden': 'true' }, ...crops, size);
  const { entry, piece } = session;
  const versus = h('div.bn-plate-note.bn-mine', { hidden: true }, '原版');
  const field = h('div.bn-field-of-view', null, frame, ticks, versus);
  /* Said once, where the hand is: this picture can be touched. Gone after the first try. */
  if (entry.create.def.interactive && !piece.failed && !piece.taken && !tried.has(entry.id)) {
    const say = matchMedia('(pointer: coarse)').matches ? '按住拖曳看看' : entry.create.def.interactive === 'hover' ? '用滑鼠碰碰看' : '可以拖曳';
    const hand = h('div.bn-plate-note.bn-hand', null, icons.hand(), entry.hand ?? say);
    ticks.append(hand);
    b.add(piece.on('take', () => { tried.add(entry.id); hand.classList.add('out'); setTimeout(() => hand.remove(), 400); }));
  }
  const trouble = h('button.bn-plate-note.bn-hand.bn-trouble', { type: 'button', hidden: true, onclick: () => dispatchEvent(new Event('os-health')) }, '顯示卡沒接上，先用替代畫面。看原因');
  ticks.append(trouble);
  const tell = () => { trouble.hidden = !piece.failed; };
  tell();
  b.add(piece.on('fail', tell), piece.on('recover', tell));
  b.add(session.comparing.watch((on) => { versus.hidden = !on; }));
  const rail = h('div.bn-rail', null, pick.el, railGuide);
  const el = h('div.bn-stage', null, rail, field);

  /*
   The picture takes its new size at once (resizing a shader every frame of a transition would
   stutter); the crop marks travel there on a spring and the picture is unmasked behind them.
  */
  let W = 0;
  let H = 0;
  type Box = [number, number, number, number]; // left, top, width, height
  let from: Box = [0, 0, 0, 0];
  let box: Box = [0, 0, 0, 0];
  let goal: Box = [0, 0, 0, 0];
  const place = (p: number) => {
    box = goal.map((v, i) => from[i] + (v - from[i]) * p) as Box;
    ticks.style.cssText = `left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px`;
    const inset = [box[1] - goal[1], goal[0] + goal[2] - box[0] - box[2], goal[1] + goal[3] - box[1] - box[3], box[0] - goal[0]].map((v) => Math.max(0, v));
    frame.style.clipPath = p === 1 || inset.every((v) => v < 0.5) ? '' : `inset(${inset.map((v) => `${v}px`).join(' ')})`;
  };
  const travel = spring(1, place, { stiffness: 260, damping: 25 });
  b.add(travel.stop);
  function fit(glide: boolean) {
    if (!W || !H) return;
    const pad = W < 700 ? 14 : 26;
    const w = W - pad * 2;
    const hh = H - pad * 2;
    let [fw, fh] = [w, hh];
    if (ratio() !== 'fill') {
      const [a, c] = ratio().split(':').map(Number);
      fw = Math.min(w, (hh * a) / c);
      fh = (fw * c) / a;
    }
    fw = Math.max(20, Math.round(fw));
    fh = Math.max(20, Math.round(fh));
    goal = [Math.round((W - fw) / 2), Math.round((H - fh) / 2), fw, fh];
    frame.style.cssText = `left:${goal[0]}px;top:${goal[1]}px;width:${fw}px;height:${fh}px`;
    size.textContent = `${fw} × ${fh}`;
    from = box.slice() as Box;
    if (glide && from[2]) { travel.jump(0); travel.to(1); } else travel.jump(1);
  }
  sized(field, b, (w, hh) => { W = w; H = hh; fit(false); });
  b.add(
    ratio.watch((r) => {
      ratioKey.replaceChildren(icons.ratio(r));
      ratioKey.title = `畫面比例 ${RATIOS.find((x) => x.value === r)!.name}`;
      pick.set(r);
      fit(true);
    }),
    guides.watch((on) => { safe.hidden = !on; lamp(guideKey, on); lamp(railGuide, on); }),
  );
  const view: View = { onion, count, step, ratioKey, guideKey };
  return { el, view, destroy: b.empty };
}
