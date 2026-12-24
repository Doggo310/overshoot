import { mediaKit, type Media, type MediaParam } from '../../../src/core';
import { h } from '../lib/dom';
import type { Session } from '../session';
import { follow, row, type Control } from './row';

/** A picture on the stage: a tap or a drop puts the visitor's own there. It never leaves this browser. */
export function mediaRow(session: Session, key: string, p: MediaParam): Control {
  let src: Media = '';
  const thumb = h('span.shot');
  const show = () => {
    const { width, height } = session.piece.root.getBoundingClientRect();
    const tall = 132;
    const wide = Math.round(tall * Math.min(1.7, Math.max(0.6, width / Math.max(1, height) || 1.6)));
    thumb.replaceChildren(kit.get(key, src, wide, tall, 2).canvas);
  };
  const kit = mediaKit(show);
  const file = h('input', { type: 'file', accept: 'image/*,video/*', hidden: true, tabindex: -1, 'aria-hidden': 'true' });
  const say = h('span', null, '換圖');
  const pick = h('button.drop', { type: 'button', 'aria-label': `${p.label}：選一張圖或一段影片` , onclick: () => file.click() }, thumb, say);
  const take = (f: File | undefined | null) => {
    if (!f || !/^(image|video)\//.test(f.type)) return;
    session.setOption(key, URL.createObjectURL(f) + (f.type.startsWith('video') ? '#video' : ''));
  };
  file.addEventListener('change', () => { take(file.files?.[0]); file.value = ''; });
  pick.addEventListener('dragover', (e) => { e.preventDefault(); pick.classList.add('over'); });
  pick.addEventListener('dragleave', () => pick.classList.remove('over'));
  pick.addEventListener('drop', (e) => { e.preventDefault(); pick.classList.remove('over'); take(e.dataTransfer?.files[0]); });
  const { el, off } = row(session, key, p, 'media', pick, file);
  const stop = follow<Media>(session, key, (v) => { src = v ?? ''; show(); });
  return { el, off: () => { off(); stop(); } };
}
