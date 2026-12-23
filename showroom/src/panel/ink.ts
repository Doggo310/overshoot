import { h } from '../lib/dom';

/**
 * Syntax colouring in greys: names carry the ink, literals are heavy, punctuation and comments step
 * back. Line based, so a 2,000-line file can be coloured piece by piece.
 */
const KEYWORDS = /^(?:import|export|from|const|let|var|function|return|new|if|else|for|while|of|in|class|interface|type|extends|implements|readonly|private|async|await|typeof|switch|case|break|continue|default|throw|try|catch|finally|as|satisfies|void|null|undefined|true|false|this|get|set|static)$/;
const TOKEN = /(\/\/.*$|\/\*.*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(`(?:\\.|[^`\\])*`?)|(\b\d[\w.]*\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\sA-Za-z_$\d'"`]+?)/g;

export interface Scan { comment: boolean; template: boolean }

export function inkLine(line: string, state: Scan): Node[] {
  const out: Node[] = [];
  const put = (cls: string, s: string) => { if (s) out.push(cls ? h('span', { class: cls }, s) : document.createTextNode(s)); };
  if (state.comment) {
    const end = line.indexOf('*/');
    if (end < 0) { put('c', line); return out; }
    put('c', line.slice(0, end + 2));
    state.comment = false;
    line = line.slice(end + 2);
  }
  if (state.template) {
    const end = line.indexOf('`');
    if (end < 0) { put('t', line); return out; }
    put('t', line.slice(0, end + 1));
    state.template = false;
    line = line.slice(end + 1);
  }
  const open = line.lastIndexOf('/*');
  let tail = '';
  if (open >= 0 && line.indexOf('*/', open) < 0) { state.comment = true; tail = line.slice(open); line = line.slice(0, open); }
  for (const m of line.matchAll(TOKEN)) {
    const [s, comment, string, template, number, word] = m;
    if (comment) put('c', s);
    else if (string) put('s', s);
    else if (template) { put('t', s); if (s.length < 2 || !s.endsWith('`')) state.template = true; }
    else if (number) put('n', s);
    else if (word) put(KEYWORDS.test(s) ? 'k' : '', s);
    else if (/\s/.test(s)) put('', s);
    else put('p', s);
  }
  put('c', tail);
  return out;
}

/** A listing that knows what it showed before: characters that changed light up and fade. */
export function createListing() {
  const code = h('code');
  const el = h('pre.listing', { tabindex: 0 }, code);
  let shown: string[] = [];
  return {
    el,
    code,
    show(text: string, flash: boolean) {
      const lines = text.replace(/\n$/, '').split('\n');
      // Lines pair up by their name (`paint: …`), so inserting one does not light up the rest.
      const name = (l: string) => /^\s*[\w$'-]+(?=[:=])/.exec(l)?.[0] ?? l;
      const old = new Map(shown.map((l) => [name(l), l]));
      const state: Scan = { comment: false, template: false };
      code.replaceChildren(...lines.map((l) => {
        const row = h('span.ln', null, ...inkLine(l, state));
        const was = old.get(name(l));
        if (flash && was !== l) light(row, l, was ?? '');
        return row;
      }));
      shown = lines;
    },
    /** Large files: coloured in blocks the browser may skip while they are off screen. */
    pour(text: string) {
      const lines = text.replace(/\n$/, '').split('\n');
      const state: Scan = { comment: false, template: false };
      code.replaceChildren();
      shown = [];
      let i = 0;
      const more = () => {
        if (i >= lines.length || !el.isConnected) return;
        const block = h('span.block');
        const end = Math.min(lines.length, i + 120);
        for (; i < end; i++) block.append(h('span.ln', null, ...inkLine(lines[i], state)));
        block.style.containIntrinsicHeight = `${block.childElementCount * 20}px`;
        code.append(block);
        if (i < lines.length) requestAnimationFrame(more);
      };
      more();
    },
  };
}
function light(row: HTMLElement, now: string, was: string) {
  let a = 0;
  while (a < now.length && a < was.length && now[a] === was[a]) a++;
  let b = 0;
  while (b < now.length - a && b < was.length - a && now[now.length - 1 - b] === was[was.length - 1 - b]) b++;
  const end = Math.max(a + 1, now.length - b);
  a = Math.max(a, now.length - now.trimStart().length);
  // Walk the coloured spans and lay a highlight over [a, end).
  let at = 0;
  for (const n of [...row.childNodes]) {
    const s = n.textContent ?? '';
    const from = Math.max(a, at) - at;
    const to = Math.min(end, at + s.length) - at;
    if (to > from) {
      const range = document.createRange();
      const t = n.firstChild ?? n;
      range.setStart(t, from);
      range.setEnd(t, to);
      range.surroundContents(h('mark'));
    }
    at += s.length;
  }
}
