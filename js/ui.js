/** Tiny DOM builder. Text is always inserted as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function markdown(source) {
  const node = h('div', { class: 'prose' });
  const html = window.marked.parse(source || '', { gfm: true, breaks: true });
  node.innerHTML = window.DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] });
  for (const a of node.querySelectorAll('a[href]')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return node;
}

/** Book cover, with a typeset stand-in when there's no image. */
export function cover(book) {
  const box = h('div', { class: 'cover' });
  const hue = [...(book.title || '')].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 360, 7);
  const fallback = () => {
    box.style.setProperty('--hue', hue);
    box.classList.add('blank');
    box.replaceChildren(h('strong', {}, book.title), h('span', {}, book.authors?.[0] || ''));
  };
  if (!book.cover) fallback();
  else box.append(h('img', { src: book.cover, alt: `Cover of ${book.title}`, loading: 'lazy', onerror: fallback }));
  return box;
}

export function toast(message, isError = false) {
  const node = h('div', { class: `toast${isError ? ' error' : ''}`, role: 'status' }, message);
  document.getElementById('toasts').append(node);
  setTimeout(() => node.remove(), isError ? 8000 : 3500);
}
