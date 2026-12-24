import { gpuNotes, gpuReport, onGpuNote } from '../../../src/core';
import { h } from '../lib/dom';
import { clip } from '../lib/save';
import type { Print } from '../wall/print';

/** Says how each piece is being drawn, and gives the facts to copy when one is not. */
export function createHealth(all: () => readonly Print[]) {
  const errors: string[] = [];
  addEventListener('error', (e) => { errors.push(`${e.message} @ ${String(e.filename).split('/').pop()}:${e.lineno}`); });
  const button = h('button.health', { type: 'button', onclick: () => show() }, '顯示卡狀態');
  const list = h('ul');
  const facts = h('pre', { tabindex: 0 });
  const copy = h('button.solid', { type: 'button', onclick: async () => {
    const ok = await clip(facts.textContent!);
    if (!ok) { const r = document.createRange(); r.selectNodeContents(facts); getSelection()?.removeAllRanges(); getSelection()?.addRange(r); }
    copy.textContent = ok ? '已複製' : '已選取，請按複製';
    setTimeout(() => { copy.textContent = '複製這份資料'; }, 1800);
  } }, '複製這份資料');
  const again = h('button', { type: 'button', onclick: () => { for (const p of all()) p.retry(); setTimeout(fill, 1500); } }, '重新接上顯示卡');
  const dialog = h('dialog.health-sheet', { 'aria-label': '顯示卡狀態', onclick: (e: Event) => { if (e.target === dialog) dialog.close(); } },
    h('div', null,
      h('header', null, h('h2', null, '顯示卡狀態'), h('button', { type: 'button', onclick: () => dialog.close() }, '關閉')),
      list, facts, h('footer', null, copy, again)));
  function fill() {
    const prints = all();
    list.replaceChildren(...prints.map((p) => h('li', { class: p.state === '錄影' || p.state === '簡化版' ? 'off' : undefined }, h('b', null, p.entry.name), h('span', null, p.state))));
    const live = prints.filter((p) => p.piece && p.state === '即時').length;
    facts.textContent = `${gpuReport()}\npieces   ${prints.map((p) => `${p.entry.id}: ${p.report}`).join('\n         ')}\nlive     ${live}/${prints.length}${errors.slice(0, 8).map((e) => `\nerror    ${e}`).join('')}`;
    again.hidden = !prints.some((p) => p.state === '錄影' || p.state === '簡化版');
  }
  function show() {
    fill();
    dialog.showModal();
  }
  const flag = () => button.classList.toggle('alert', gpuNotes.some((n) => n.what !== 'slow') && all().some((p) => p.piece?.failed));
  onGpuNote(() => { setTimeout(flag, 50); if (dialog.open) fill(); });
  return { button, dialog, show, flag };
}
