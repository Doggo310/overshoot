import { h } from '../lib/dom';
import { clip, save } from '../lib/save';
import type { Session } from '../session';
import { segments } from './basics';
import { callCode, type Style } from './callcode';
import { icons } from './icons';
import { createListing } from './ink';
import { shareable, write } from './link';

type View = Style | 'source';
type Kind = 'ts' | 'js';
let lastView: View = 'js';
/** The source opens in the language of the call you were looking at. */
let kind: Kind = 'js';
const PEEK = 14;
const files = new Map<string, Promise<string | null>>();
/** Built by tools/bundle.mjs. A piece that has not been bundled yet simply has no source to show. */
const load = (name: string) => {
  if (!files.has(name)) {
    files.set(name, fetch(`./src-dist/${name}${import.meta.env.PROD ? '.txt' : ''}`).then(async (r) => {
      const text = r.ok ? await r.text() : '';
      return text && !/^\s*<!doctype/i.test(text) ? text : null;
    }).catch(() => null).then((t) => { if (t === null) files.delete(name); return t; }));
  }
  return files.get(name)!;
};
const kb = (s: string) => `${Math.round(new Blob([s]).size / 1024)} KB`;
const lines = (s: string) => s.trimEnd().split('\n').length;

export function createCode(session: Session) {
  const { id, notes } = session.entry;
  let view = lastView;
  let text = '';
  const listing = createListing();
  const tabs = segments<View>({ js: '原生 JS', react: 'React', html: '整頁 HTML', source: '原始碼' }, '程式碼種類', (v) => {
    view = lastView = v;
    if (v !== 'source') kind = v === 'react' ? 'ts' : 'js';
    tabs.set(v);
    kinds.set(kind);
    void render(false);
  });
  const kinds = segments<Kind>({ ts: 'TypeScript', js: 'JavaScript' }, '語言', (v) => { kind = v; kinds.set(v); void render(false); });
  const facts = h('p.facts');
  const meta = h('div.meta', null, facts, kinds.el);
  const steps = h('div.steps');
  const label = h('span', null, '複製');
  const count = h('span.count');
  const copy = h('button.copy', { type: 'button', onclick: () => void take() }, label, count);
  const fetchIt = h('button.copy.plain', { type: 'button', onclick: () => void keep(`${id}.${kind}`, text, fetchIt) }, '下載');
  const actions = h('div.actions', null, copy, fetchIt);
  const more = h('button.more', { type: 'button', onclick: () => openSheet() });
  const body = h('div.sheet', null, listing.el, h('i.scan'), more);
  const el = h('div.code', null,
    tabs.el, meta, actions, body, steps, share(),
    notes.length ? h('section.notes', null, h('h3', null, '重用筆記'), notes.map((n) => h('p', null, n))) : null);

  let turn = 0;
  async function render(flash: boolean) {
    const mine = ++turn;
    const source = view === 'source';
    meta.hidden = !source;
    body.classList.toggle('peek', source);
    more.hidden = fetchIt.hidden = !source;
    settle();
    if (source) {
      const got = await load(`${id}.${kind}`);
      if (mine !== turn) return;
      if (got === null) {
        text = '';
        facts.textContent = '這件作品的單檔原始碼還沒打包';
        listing.show('', false);
        body.hidden = actions.hidden = true;
        steps.replaceChildren();
        return;
      }
      text = got;
      facts.textContent = `${kb(got)}，不需要其他套件`;
      listing.show(got.split('\n').slice(0, PEEK).join('\n'), false);
      more.replaceChildren(`展開全部 ${lines(got).toLocaleString('en')} 行`, icons.next());
      steps.replaceChildren();
    } else {
      const next = callCode(session, view as Style);
      if (next === text && listing.code.childElementCount) return;
      text = next;
      listing.show(next, flash);
      steps.replaceChildren(...{
        js: [need(`${id}.js`), step('頁面上放 <div id="stage">，給它一個高度')],
        react: [need(`${id}.ts`), need('react.tsx'), step('React 19 以上')],
        html: [need(`${id}.js`), step('上面這段存成 index.html，放在 overshoot 資料夾旁邊')],
      }[view as Style]);
    }
    body.hidden = actions.hidden = false;
    count.textContent = `${text.length.toLocaleString('en')} 字元`;
  }
  const step = (...kids: (Node | string)[]) => h('p', null, ...kids);
  /** A file the snippet leans on, ready to be taken from here. */
  function need(name: string) {
    const get = h('button.quiet', { type: 'button', disabled: true, onclick: () => void load(name).then((t) => (t === null ? undefined : keep(name, t, get))) }, '下載');
    const take = h('button.quiet', { type: 'button', disabled: true, onclick: () => void load(name).then(async (t) => { if (t !== null) say(take, (await clip(t)) ? '已複製' : '無法複製'); }) }, '複製');
    const row = h('p.need', null, h('span', null, '存成 ', h('b', null, `overshoot/${name}`)), h('span', null, get, take));
    void load(name).then((t) => {
      if (t === null) row.replaceChildren(`${name} 還沒打包`);
      else get.disabled = take.disabled = false;
    });
    return row;
  }
  const words = new WeakMap<HTMLElement, string>();
  function say(b: HTMLElement, s: string) {
    if (!words.has(b)) words.set(b, b.textContent!);
    b.textContent = s;
    setTimeout(() => { b.textContent = words.get(b)!; }, 1600);
  }
  async function keep(name: string, content: string, b: HTMLElement) {
    try { await save(new Blob([content], { type: 'text/plain;charset=utf-8' }), name); say(b, '已下載'); } catch { say(b, '沒有存檔'); }
  }
  /** The edited piece as an address. */
  function share() {
    if (!shareable()) return null;
    const b = h('button.quiet', { type: 'button', onclick: async () => {
      const url = write(session.entry, { options: session.options(), edit: session.edit() });
      say(b, (await clip(url)) ? '已複製' : '無法複製');
    } }, '複製連結');
    return h('div.steps.share', null, h('p', null, '打開連結就是現在這個版本，參數和時間都在', b));
  }

  /** The whole file, over everything, with nothing else on the page that scrolls. */
  function openSheet() {
    const full = createListing();
    const cp = h('button.quiet', { type: 'button', onclick: async () => say(cp, (await clip(text)) ? '已複製' : '無法複製') }, '複製');
    const dl = h('button.quiet', { type: 'button', onclick: () => void keep(`${id}.${kind}`, text, dl) }, '下載');
    const box = h('dialog.whole', { 'aria-label': `${id}.${kind}` },
      h('header', null, h('b', null, `${id}.${kind}`), h('span', null, `${lines(text).toLocaleString('en')} 行`), dl, cp,
        h('button.key', { type: 'button', 'aria-label': '關閉', title: '關閉', onclick: () => box.close() }, icons.close())),
      full.el);
    // The bench's own keys must not hear what is pressed in here.
    box.addEventListener('keydown', (e) => e.stopPropagation());
    box.addEventListener('close', () => { box.remove(); more.focus(); });
    document.body.append(box);
    box.showModal();
    full.pour(text);
    full.el.focus();
  }

  /** A line runs down the sheet and the button reports exactly what was taken. */
  let resting = 0;
  async function take() {
    const ok = await clip(text);
    if (!ok) {
      const r = document.createRange();
      r.selectNodeContents(listing.code);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      label.textContent = view === 'source' ? '無法複製，請用下載' : '已選取，請按複製';
    } else {
      label.textContent = '已複製';
      body.classList.remove('swept');
      void copy.offsetWidth;
      body.classList.add('swept');
    }
    clearTimeout(resting);
    resting = setTimeout(settle, 2200) as unknown as number;
  }
  function settle() {
    clearTimeout(resting);
    label.textContent = '複製';
    body.classList.remove('swept');
  }

  let queued = false;
  const live = () => {
    if (queued || view === 'source') return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (view !== 'source') void render(true); });
  };
  const offs = [session.options.watch(live, false), session.edit.watch(live, false)];
  tabs.set(view);
  kinds.set(kind);
  void render(false);
  return { el, destroy: () => { turn++; offs.forEach((f) => f()); tabs.off(); kinds.off(); clearTimeout(resting); } };
}
