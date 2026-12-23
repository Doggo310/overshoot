import type { Session } from '../session';
import { h, s } from '../lib/dom';
import { EncoderError, distrust, expose, findCodec, type Codec, type Format } from './film';
import { Strip } from './strip';
import './export.css';

/** The artifact viewer hands out files through this; elsewhere it does not exist. */
interface Downloads { save(file: { filename: string; data: Blob }): Promise<unknown> }
type Claude = { use?: (name: 'downloads') => Promise<Downloads | null> };
const claude = () => (window as { claude?: Claude }).claude;

const sizes = [['1080x1920', '直式'], ['1920x1080', '橫式'], ['1080x1080', '方形']] as const;
const LEAST = 16;
const MOST = 3840;
const digits = (n: number) => n.toLocaleString('en-US');
const weight = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e8 ? 1 : 0)} MB`);

const unsaved = '沒有存檔。';

let serial = 0;

/** Turns the piece on the stage into a file, frame by frame, without leaving the page. */
export function createExport(session: Session): { el: HTMLElement; destroy(): void } {
  if (session.entry.kind === 'dom') {
    return { el: h('div.export', null, h('p.export-note', null, '這件作品由即時 DOM 組成，瀏覽器讀不到它的畫面，不能在這裡匯出。', h('code', null, 'examples/video/render.mjs'), ' 可以逐格輸出。')), destroy() {} };
  }

  const id = `export-${++serial}`;
  const { piece, entry } = session;
  const canVideo = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  let format: Format = canVideo ? 'video' : 'frames';
  let size = '1920x1080';
  let custom: [number, number] = [1440, 1080];
  let fps = 30;
  let codec: Codec | null = null;
  let file: { blob: Blob; name: string; saved: boolean } | null = null;
  let job: AbortController | null = null;
  let dead = false;

  /* ---- controls: real radio buttons, drawn as segments ---- */
  const choice = <T extends string | number>(label: string, name: string, now: T, list: readonly (readonly [T, ...(string | Node)[]])[], pick: (v: T) => void) =>
    h('fieldset.export-choice', null, h('legend', null, label),
      h('div.export-segments', null, ...list.map(([value, ...face]) => h('label', null,
        h('input', { type: 'radio', name: `${id}-${name}`, value, checked: value === now, onchange: () => { pick(value); settle(); } }),
        h('span', null, ...face)))));
  const shape = (w: number, ht: number) => { const k = 18 / Math.max(w, ht); return s('svg', { width: 20, height: 20, viewBox: '-10 -10 20 20', 'aria-hidden': 'true' }, s('rect', { x: (-w * k) / 2, y: (-ht * k) / 2, width: w * k, height: ht * k })); };

  const formats = choice<Format>('格式', 'format', format, [...(canVideo ? [['video', '影片'] as const] : []), ['frames', 'PNG 序列'], ['still', '單格 PNG']], (v) => { format = v; });
  const box = (k: 0 | 1, label: string) => h('input', { type: 'number', inputmode: 'numeric', min: LEAST, max: MOST, step: 2, value: custom[k], 'aria-label': label,
    oninput: (e: Event) => { custom[k] = Number((e.target as HTMLInputElement).value); settle(); },
    onblur: (e: Event) => { const n = (e.target as HTMLInputElement); custom[k] = even(custom[k]); n.value = String(custom[k]); settle(); } });
  const own = h('div.export-own', { hidden: true }, box(0, '寬'), h('span', null, '×'), box(1, '高'), h('span', null, 'px'));
  const frame = choice('尺寸', 'size', size, [
    ...sizes.map(([v, name]) => { const [w, ht] = v.split('x').map(Number); return [v as string, shape(w, ht), h('b', null, name), h('small', null, `${w}×${ht}`)] as const; }),
    ['custom', h('b', null, '自訂')],
  ], (v) => { size = v; });
  const rate = choice('每秒格數', 'fps', fps, [[24, '24'], [30, '30'], [60, '60']], (v) => { fps = v; });

  const strip = new Strip();
  const facts = h('p.export-facts');
  const news = h('p.export-news', { role: 'status' });
  const go = h('button.export-go', { type: 'button', onclick: () => void press() });
  const el = h('div.export', null, formats, frame, own, rate, strip.el, facts, news, go);

  const even = (n: number) => Math.round(Math.min(MOST, Math.max(LEAST, n || LEAST)) / 2) * 2;
  const dims = (): [number, number] => (size === 'custom' ? [even(custom[0]), even(custom[1])] : (size.split('x').map(Number) as [number, number]));
  const count = () => Math.max(1, Math.round(piece.duration * fps));

  /* ---- idle: say exactly what will come out ---- */
  let asked = 0;
  async function settle() {
    if (dead || job) return;
    file = null;
    news.textContent = '';
    const [w, ht] = dims();
    own.hidden = size !== 'custom';
    rate.hidden = format === 'still';
    strip.shape(w, ht, format === 'still' ? 1 : count());
    const turn = ++asked;
    if (format === 'video') codec = await findCodec(w, ht, fps);
    if (turn !== asked || dead || job) return;
    describe();
  }
  function describe() {
    const impossible = format === 'video' && !codec;
    go.disabled = impossible;
    go.textContent = file ? (file.saved ? '再存一次' : '存檔') : '匯出';
    if (file) facts.textContent = `${file.name} · ${weight(file.blob.size)}`;
    else if (impossible) facts.textContent = '這個瀏覽器編不了這個尺寸的影片，請縮小尺寸或改用 PNG 序列。';
    else if (format === 'still') facts.textContent = `播放頭所在的那一格 · PNG`;
    else facts.textContent = `${piece.duration.toFixed(2)} 秒 · ${digits(count())} 格 · ${format === 'video' ? codec!.label : 'PNG，ZIP 打包'}`;
  }

  /* ---- work ---- */
  async function press() {
    if (job) return job.abort();
    if (file) return save();
    const [width, height] = dims();
    const run = (job = new AbortController());
    const wasPlaying = piece.playing;
    const time = piece.time;
    piece.pause();
    // The stage is borrowed for drawing. Leave a picture of it standing there meanwhile.
    const { width: w, height: ht } = piece.root.getBoundingClientRect();
    const stand = h('div', { style: `position:relative;width:${w}px;height:${ht}px;overflow:hidden`, 'aria-hidden': 'true' }, piece.ghost(time));
    piece.root.before(stand);

    el.classList.add('is-busy');
    el.querySelectorAll('fieldset').forEach((f) => { f.disabled = true; });
    own.querySelectorAll('input').forEach((f) => { f.disabled = true; });
    go.textContent = '取消';
    news.textContent = '';
    strip.clear();
    const began = performance.now();
    let hollow = false;
    let said = 0;
    const suffix = format === 'still' ? `${time.toFixed(2)}s.png` : `${fps}fps.${format === 'video' ? codec!.ext : 'zip'}`;
    const name = `${entry.id}-${width}x${height}-${suffix}`;
    try {
      const blob = await expose({
        piece, format, width, height, fps, time, codec, name: entry.id, ground: entry.ground, signal: run.signal,
        onFrame(canvas, i, total) {
          hollow = strip.expose(canvas, i, total) || hollow;
          const now = performance.now();
          if (now - said < 200 && i < total - 1) return;
          said = now;
          const left = i > 4 ? Math.ceil((((now - began) / i) * (total - i)) / 1000) : 0;
          facts.textContent = `第 ${digits(i + 1)} / ${digits(total)} 格${left > 1 ? ` · 約剩 ${left < 90 ? `${left} 秒` : `${Math.ceil(left / 60)} 分鐘`}` : ''}`;
        },
      });
      file = { blob, name, saved: false };
      if (hollow && format === 'video') news.textContent = '影片不能透明，已補上底色。要去背請用 PNG 序列。';
      if (!claude()?.use) void save(); // a normal page may download right away; the viewer wants a fresh tap
    } catch (e) {
      if (dead) return;
      strip.clear();
      if (run.signal.aborted) news.textContent = '已取消。';
      else if (e instanceof EncoderError) {
        distrust(codec!);
        codec = await findCodec(width, height, fps);
        news.textContent = codec ? `編碼器中途停止。改用 ${codec.label}，請再匯出一次。` : '這個瀏覽器的影片編碼器無法完成，請改用 PNG 序列。';
      } else if (e instanceof Error && e.message === 'zip-full') news.textContent = '超過 4 GB，ZIP 放不下。請縮小尺寸或降低格數。';
      else { news.textContent = '匯出失敗，請縮小尺寸再試。'; console.error(e); }
    } finally {
      stand.remove();
      job = null;
      if (!dead) {
        el.classList.remove('is-busy');
        el.querySelectorAll('fieldset').forEach((f) => { f.disabled = false; });
        own.querySelectorAll('input').forEach((f) => { f.disabled = false; });
        describe();
        if (wasPlaying) piece.play();
      }
    }
  }

  async function save() {
    if (!file) return;
    const from = file;
    const { blob, name } = from;
    try {
      const downloads = (await claude()?.use?.('downloads')) ?? null;
      if (downloads) await downloads.save({ filename: name, data: blob });
      else {
        const url = URL.createObjectURL(blob);
        h('a', { href: url, download: name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      from.saved = true;
      if (news.textContent === unsaved) news.textContent = '';
      if (!job) describe();
    } catch {
      news.textContent = unsaved;
    }
  }

  // A new length or new options make the finished file out of date.
  let before = '';
  const watch = () => {
    const now = JSON.stringify([piece.options, piece.duration]);
    if (job || now === before) return;
    before = now;
    void settle();
  };
  const off = [piece.on('change', watch), piece.on('take', watch)];
  strip.onresize = () => { if (!job && !file) strip.clear(); };
  watch();

  return {
    el,
    destroy() {
      dead = true;
      job?.abort();
      off.forEach((fn) => fn());
      strip.destroy();
    },
  };
}
