import { h } from '../lib/dom';
import type { Session } from '../session';
import { segments } from './basics';
import { callCode } from './callcode';
import { createListing } from './ink';

type View = 'js' | 'react' | 'source';
let lastView: View = 'js';
const files = new Map<string, Promise<string | null>>();
/** Built by tools/bundle.mjs. A piece that has not been bundled yet simply has no source to show. */
const load = (name: string) => {
  if (!files.has(name)) {
    files.set(name, fetch(`./src-dist/${name}`).then(async (r) => {
      const text = r.ok ? await r.text() : '';
      return text && !/^\s*<!doctype/i.test(text) ? text : null;
    }).catch(() => null).then((t) => { if (t === null) files.delete(name); return t; }));
  }
  return files.get(name)!;
};
const kb = (s: string) => `${(new Blob([s]).size / 1024).toFixed(1)} KB`;

export function createCode(session: Session) {
  const { id, notes } = session.entry;
  let view = lastView;
  let kind: 'ts' | 'js' = 'ts';
  let text = '';
  const listing = createListing();
  const tabs = segments<View>({ js: '原生 JS', react: 'React', source: '原始碼' }, '程式碼種類', (v) => { view = lastView = v; tabs.set(v); render(false); });
  const kinds = segments<'ts' | 'js'>({ ts: 'TypeScript', js: 'JavaScript' }, '語言', (v) => { kind = v; kinds.set(v); render(false); });
  const facts = h('p.facts');
  const steps = h('div.steps');
  const label = h('span', null, '複製');
  const count = h('span.count');
  const copy = h('button.copy', { type: 'button', onclick: () => void take() }, label, count);
  const body = h('div.sheet', null, listing.el, h('i.scan'));
  const el = h('div.code', null,
    tabs.el, h('div.meta', null, facts, kinds.el), copy, body, steps,
    notes.length ? h('section.notes', null, h('h3', null, '重用筆記'), notes.map((n) => h('p', null, n))) : null);

  let turn = 0;
  async function render(flash: boolean) {
    const mine = ++turn;
    kinds.el.hidden = view !== 'source';
    body.classList.toggle('long', view === 'source');
    settle();
    if (view === 'source') {
      const got = await load(`${id}.${kind}`);
      if (mine !== turn) return;
      if (got === null) {
        text = '';
        facts.textContent = '這件作品的單檔原始碼還沒打包';
        listing.show('', false);
        body.hidden = copy.hidden = true;
        steps.replaceChildren();
        return;
      }
      text = got;
      facts.textContent = `${id}.${kind}，${got.trimEnd().split('\n').length} 行，${kb(got)}`;
      listing.pour(got);
      steps.replaceChildren(step(`存成 overshoot/${id}.${kind}`), step('沒有相依套件，一個檔案就是全部'));
    } else {
      const next = callCode(session, view);
      if (next === text && listing.code.childElementCount) return;
      text = next;
      listing.show(next, flash);
      facts.textContent = '';
      steps.replaceChildren(...(view === 'js'
        ? [step(`原始碼分頁的 ${id}.js 存到 overshoot/`), step('頁面放一個有高度的 <div id="stage">')]
        : [step(`${id}.ts 和 react.tsx 存到 overshoot/`, wrapper()), step('React 19 以上')]));
    }
    body.hidden = copy.hidden = false;
    count.textContent = `${text.length.toLocaleString('en')} 字元`;
  }
  const step = (s: string, extra?: Node) => h('p', null, s, extra);
  function wrapper() {
    const b = h('button.quiet', { type: 'button' }, '複製 react.tsx');
    void load('react.tsx').then((t) => {
      if (t === null) { b.remove(); return; }
      b.addEventListener('click', () => void write(t).then((ok) => { b.textContent = ok ? `已複製 ${t.length.toLocaleString('en')} 字元` : '無法複製'; setTimeout(() => (b.textContent = '複製 react.tsx'), 1600); }));
    });
    return b;
  }

  async function write(s: string) {
    try { await navigator.clipboard.writeText(s); return true; } catch { return false; }
  }
  /** A line runs down the sheet and the button reports exactly what was taken. */
  let resting = 0;
  async function take() {
    const ok = await write(text);
    if (!ok) {
      const r = document.createRange();
      r.selectNodeContents(listing.code);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      label.textContent = '已選取，請按複製';
    } else {
      label.textContent = '已複製';
      copy.classList.remove('done');
      body.classList.remove('swept');
      void copy.offsetWidth;
      copy.classList.add('done');
      body.classList.add('swept');
    }
    clearTimeout(resting);
    resting = setTimeout(settle, 2200) as unknown as number;
  }
  function settle() {
    clearTimeout(resting);
    label.textContent = '複製';
    copy.classList.remove('done');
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
