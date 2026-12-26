import { continuation, wordCount } from './core.js';
import { h, markdown } from './ui.js';

const PROMPTS = [
  ['What stayed with me', '## What stayed with me\n\n'],
  ['A line I loved', '> \n\n'],
  ['Where I disagree', '## Where I disagree\n\n'],
  ['What I’ll do differently', '## What I’ll do differently\n\n- '],
];

/** Markdown writing surface. Returns { element, value, focus }. */
export function createEditor({ value, onChange, renderPreview, onSubmit }) {
  const area = h('textarea', {
    class: 'page',
    placeholder: 'What did this book leave you with?',
    spellcheck: true,
    'aria-label': 'Your thoughts, in markdown',
  });
  area.value = value;
  const preview = h('div', { class: 'preview' });
  const count = h('span', { class: 'count' });
  const status = h('span', { class: 'status' });
  let mode = 'write';

  // execCommand keeps the browser's undo history; setRangeText does not.
  function replace(start, end, text) {
    area.focus();
    area.setSelectionRange(start, end);
    const ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
    if (!ok) {
      area.setRangeText(text, start, end, 'end');
      area.dispatchEvent(new Event('input'));
    }
  }

  function wrap(mark, placeholder) {
    const { selectionStart: s, selectionEnd: e, value: v } = area;
    if (v.slice(s - mark.length, s) === mark && v.slice(e, e + mark.length) === mark) {
      const inner = v.slice(s, e);
      replace(s - mark.length, e + mark.length, inner);
      area.setSelectionRange(s - mark.length, s - mark.length + inner.length);
      return;
    }
    const inner = v.slice(s, e) || placeholder;
    replace(s, e, mark + inner + mark);
    area.setSelectionRange(s + mark.length, s + mark.length + inner.length);
  }

  function prefixLines(prefix) {
    const { selectionStart: s, selectionEnd: e, value: v } = area;
    const from = v.lastIndexOf('\n', s - 1) + 1;
    const found = v.indexOf('\n', e);
    const to = found === -1 ? v.length : found;
    const lines = v.slice(from, to).split('\n');
    const all = lines.every((l) => l.startsWith(prefix));
    replace(from, to, lines.map((l) => (all ? l.slice(prefix.length) : prefix + l)).join('\n'));
  }

  function link() {
    const { selectionStart: s, selectionEnd: e, value: v } = area;
    const label = v.slice(s, e) || 'link text';
    replace(s, e, `[${label}](https://)`);
    const at = s + label.length + 3;
    area.setSelectionRange(at, at + 8);
  }

  function insertBlock(text) {
    const before = area.value.slice(0, area.selectionStart);
    const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const start = area.selectionStart;
    replace(start, area.selectionEnd, gap + text);
    if (text.startsWith('> ')) area.setSelectionRange(start + gap.length + 2, start + gap.length + 2);
  }

  const tool = (label, title, action, cls = '') =>
    h('button', { type: 'button', class: `tool ${cls}`, title, 'aria-label': title, onmousedown: (ev) => ev.preventDefault(), onclick: action }, label);

  const tools = h('div', { class: 'tools' },
    tool('H', 'Heading', () => prefixLines('## ')),
    tool('B', 'Bold (⌘B)', () => wrap('**', 'bold'), 'b'),
    tool('I', 'Italic (⌘I)', () => wrap('_', 'italic'), 'i'),
    tool('❝', 'Quote', () => prefixLines('> ')),
    tool('•', 'Bulleted list', () => prefixLines('- ')),
    tool('1.', 'Numbered list', () => prefixLines('1. ')),
    tool('🔗', 'Link (⌘K)', link),
    tool('</>', 'Code', () => wrap('`', 'code')),
    tool('—', 'Divider', () => insertBlock('---\n\n')),
  );

  const tabs = ['write', 'split', 'preview'].map((name) =>
    h('button', { type: 'button', class: 'tab', 'data-mode': name, onclick: () => setMode(name) },
      { write: 'Write', split: 'Side by side', preview: 'Preview' }[name]));

  const focusButton = h('button', { type: 'button', class: 'tab', onclick: () => setFocus(!element.classList.contains('focus')) }, 'Focus');

  const element = h('section', { class: 'editor', 'data-mode': mode },
    h('div', { class: 'toolbar' }, tools, h('div', { class: 'tabs' }, ...tabs, focusButton)),
    h('div', { class: 'prompts' }, PROMPTS.map(([label, text]) => tool(`+ ${label}`, label, () => insertBlock(text), 'chip'))),
    h('div', { class: 'panes' }, area, preview),
    h('div', { class: 'meter' }, count, status),
  );

  function setFocus(on) {
    element.classList.toggle('focus', on);
    document.body.classList.toggle('focusing', on);
    focusButton.textContent = on ? 'Exit focus (Esc)' : 'Focus';
    grow();
  }

  function setMode(next) {
    mode = next;
    element.dataset.mode = next;
    for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.mode === next));
    refresh();
    if (next !== 'preview') area.focus({ preventScroll: true });
  }

  function grow() {
    const y = window.scrollY;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight}px`;
    window.scrollTo(window.scrollX, y);
  }

  function refresh() {
    const words = wordCount(area.value);
    count.textContent = `${words} ${words === 1 ? 'word' : 'words'} · ${Math.max(1, Math.round(words / 220))} min read`;
    if (mode !== 'write') preview.replaceChildren(renderPreview ? renderPreview(area.value) : markdown(area.value));
    requestAnimationFrame(grow);
  }

  area.addEventListener('input', () => {
    refresh();
    status.textContent = onChange(area.value);
  });

  element.addEventListener('keydown', (ev) => {
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key === 'Enter') {
      ev.preventDefault();
      if (mode === 'preview') onSubmit();
      else setMode('preview');
      return;
    }
    if (ev.key === 'Escape') {
      if (mode === 'preview') setMode('write');
      else setFocus(false);
      return;
    }
    if (ev.target !== area || ev.isComposing) return;
    const key = ev.key.toLowerCase();
    if (mod && key === 'b') { ev.preventDefault(); wrap('**', 'bold'); }
    else if (mod && key === 'i') { ev.preventDefault(); wrap('_', 'italic'); }
    else if (mod && key === 'k') { ev.preventDefault(); link(); }
    else if (ev.key === 'Enter' && !ev.shiftKey && !mod && area.selectionStart === area.selectionEnd) {
      const at = area.selectionStart;
      const from = area.value.lastIndexOf('\n', at - 1) + 1;
      const next = continuation(area.value.slice(from, at));
      if (!next) return;
      ev.preventDefault();
      if (next.end) replace(from, at, '');
      else replace(at, at, next.insert);
    } else if (ev.key === 'Tab') {
      // Only indent list lines, so Tab still moves focus elsewhere.
      const from = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
      const line = area.value.slice(from).split('\n')[0];
      if (!/^\s*([-*+]|\d+[.)]) /.test(line)) return;
      ev.preventDefault();
      const at = area.selectionStart;
      const delta = ev.shiftKey ? -Math.min(2, line.match(/^ */)[0].length) : 2;
      if (delta > 0) replace(from, from, '  ');
      else if (delta < 0) replace(from, from - delta, '');
      area.setSelectionRange(at + delta, at + delta);
    }
  });

  setMode(mode);
  return {
    element,
    get value() { return area.value; },
    focus: () => area.focus({ preventScroll: true }),
    showPreview: () => setMode('preview'),
    close: () => document.body.classList.remove('focusing'),
  };
}
