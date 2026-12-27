import * as store from './store.js';
import { asIsbn, findDuplicate } from './core.js';
import { searchBooks } from './lookup.js';
import { createEditor } from './editor.js';
import { h, markdown, cover, toast } from './ui.js';

const main = document.getElementById('main');
const nav = document.getElementById('nav');
const bar = document.getElementById('pending');
const draftKey = (id) => `bn.draft.${id}`;

// Editing happens on your own machine. The published site is read-only.
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

let cleanup = () => {};

const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const byline = (b) => [b.authors?.join(', '), b.year].filter(Boolean).join(' · ');
const VERDICTS = { skip: 'Skip', timepass: 'Timepass', goforit: 'Go for it', perfection: 'Perfection' };
const verdict = (key) => (Object.hasOwn(VERDICTS, key) ? h('span', { class: `verdict ${key}` }, VERDICTS[key]) : null);
const niceDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function autoSave(message) {
  const saved = await store.save();
  renderBar();
  if (!saved) toast('Kept in this browser only. Run “python3 serve.py” to write books.json, or save it by hand.', true);
  else if (message) toast(message);
}

async function exportFile() {
  try {
    const how = await store.saveFile();
    toast(how === 'saved' ? 'Saved. Commit and push to update your site.' : 'Downloaded. Replace data/books.json with it, then commit and push.');
    if (how === 'saved' && !location.hash.startsWith('#/write/')) render();
  } catch (err) {
    if (err.name !== 'AbortError') toast(err.message, true);
  }
}

function renderBar() {
  const n = store.pendingCount();
  bar.hidden = !n || !isLocal;
  if (bar.hidden) return;
  bar.replaceChildren(
    h('span', {}, `${n} ${n === 1 ? 'change' : 'changes'} not yet in books.json`),
    h('button', { class: 'primary', onclick: exportFile }, 'Save books.json'),
    h('button', {
      onclick: () => {
        if (!confirm('Throw away all changes not yet saved to books.json?')) return;
        store.discardPending();
        render();
      },
    }, 'Discard'),
  );
}

/* ---------- Library ---------- */

let chosen = ''; // rating filter, remembered while you move between pages

function libraryView() {
  const all = store.books().filter((b) => isLocal || b.note);
  const shelf = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search your shelf…', 'aria-label': 'Search your shelf', oninput: () => fill() });
  const chips = Object.entries({ '': 'All', ...VERDICTS }).map(([key, label]) => h('button', {
    type: 'button',
    class: `verdict ${key}`,
    'data-key': key,
    onclick: () => { chosen = key; fill(); },
  }, label));

  const dateOf = (b) => b.finishedOn || b.createdAt;

  const card = (b) => h('li', {},
    h('a', { href: `#/book/${b.id}` },
      cover(b),
      h('h2', {}, b.title),
      h('p', {}, b.authors?.join(', ') || ''),
      verdict(b.rating),
      !b.note && h('em', {}, 'No thoughts yet')));

  function fill() {
    const q = search.value.trim().toLowerCase();
    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.key === chosen));
    const shown = all
      .filter((b) => (!chosen || b.rating === chosen) && `${b.title} ${b.authors?.join(' ')} ${b.note}`.toLowerCase().includes(q))
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a)));

    const years = new Map();
    for (const b of shown) {
      const year = b.finishedOn?.slice(0, 4) || 'Undated';
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(b);
    }
    // Newest year first, undated books last.
    const order = [...years.keys()].sort((a, b) => (a === 'Undated') - (b === 'Undated') || b.localeCompare(a));
    shelf.replaceChildren(...order.map((year) => h('section', {},
      h('h2', { class: 'year' }, year, h('span', {}, ` · ${years.get(year).length} ${years.get(year).length === 1 ? 'book' : 'books'}`)),
      h('ul', { class: 'shelf' }, years.get(year).map(card)))));

    if (!shown.length) {
      shelf.replaceChildren(h('div', { class: 'empty' },
        all.length ? 'Nothing matches that.' : 'The shelf is empty.',
        !all.length && isLocal && h('a', { class: 'button primary', href: '#/add' }, 'Add your first book')));
    }
  }

  fill();
  return h('div', {},
    all.length > 1 && h('div', { class: 'filter' }, search, h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by rating' }, chips)),
    shelf);
}

/* ---------- Reading ---------- */

function article(b, note) {
  return h('article', { class: 'entry' },
    h('header', {},
      cover(b),
      h('div', {},
        h('h1', {}, b.title),
        h('p', { class: 'byline' }, byline(b)),
        verdict(b.rating),
        b.finishedOn && h('p', { class: 'muted' }, `Finished ${niceDate(b.finishedOn)}`),
        b.isbn && h('p', { class: 'muted' }, `ISBN ${b.isbn}`))),
    note.trim() ? markdown(note) : h('p', { class: 'muted' }, 'No thoughts written yet.'));
}

function bookView(id) {
  const b = store.book(id);
  if (!b) return missing();
  return h('div', {},
    h('p', { class: 'back' }, h('a', { class: 'button', href: '#/' }, '← Back to shelf')),
    article(b, b.note),
    isLocal && h('div', { class: 'actions' },
      h('a', { class: 'button primary', href: `#/write/${b.id}` }, b.note ? 'Edit' : 'Write thoughts'),
      h('button', {
        class: 'danger',
        onclick: () => {
          if (!confirm(`Delete “${b.title}” and your notes on it?`)) return;
          store.remove(b.id);
          store.local.remove(draftKey(b.id));
          go('#/');
          autoSave('Deleted. Commit and push to update your site.');
        },
      }, 'Delete')));
}

const missing = () => h('p', { class: 'empty' }, 'That page isn’t here. ', h('a', { href: '#/' }, 'Back to the shelf'));

/* ---------- Writing ---------- */

function writeView(id) {
  const b = store.book(id);
  if (!b) return missing();
  const original = {
    title: b.title, authors: (b.authors || []).join(', '), isbn: b.isbn || '', year: String(b.year || ''),
    cover: b.cover || '', rating: b.rating || '', finishedOn: b.finishedOn || '', note: b.note || '',
  };
  const draft = store.local.get(draftKey(id));
  const fields = { ...original, ...draft };
  let editor;

  const save = () => {
    try {
      if (JSON.stringify(fields) === JSON.stringify(original)) store.local.remove(draftKey(id));
      else store.local.set(draftKey(id), fields);
      return 'Draft saved';
    } catch {
      return 'Could not save draft (browser storage full or blocked)';
    }
  };
  const set = (key, value) => { fields[key] = value; save(); };

  const current = () => ({
    ...b,
    title: fields.title.trim() || b.title,
    authors: fields.authors.split(',').map((s) => s.trim()).filter(Boolean),
    isbn: fields.isbn.trim(),
    year: Number(fields.year) || null,
    cover: fields.cover.trim(),
    rating: Object.hasOwn(VERDICTS, fields.rating) ? fields.rating : '',
    finishedOn: fields.finishedOn,
    note: fields.note,
  });

  function post() {
    if (!fields.note.trim()) return toast('Write something first.', true);
    store.put(current());
    store.local.remove(draftKey(id));
    go(`#/book/${id}`);
    autoSave('Posted to books.json. Commit and push to update your site.');
  }

  const input = (label, key, props = {}) =>
    h('label', {}, label, h('input', { value: fields[key], oninput: (ev) => set(key, ev.target.value), ...props }));

  editor = createEditor({
    value: fields.note,
    onChange: (note) => { fields.note = note; return save(); },
    renderPreview: (note) => article(current(), note),
    onSubmit: post,
  });
  cleanup = editor.close;
  setTimeout(editor.focus);

  const choice = (key, label) => h('label', {},
    h('input', { type: 'radio', name: 'rating', value: key, checked: fields.rating === key, onchange: () => set('rating', key) }),
    h('span', { class: `verdict ${key}` }, label));
  const rating = h('fieldset', { class: 'verdicts' },
    h('legend', {}, 'Rating'),
    choice('', 'Unrated'),
    Object.entries(VERDICTS).map(([key, label]) => choice(key, label)));

  return h('div', { class: 'write' },
    h('div', { class: 'head' }, cover(b), h('div', {}, h('h1', {}, b.title), h('p', { class: 'byline' }, byline(b)))),
    draft && h('p', { class: 'notice' }, 'Restored your unposted draft. ',
      h('button', { class: 'link', onclick: () => { store.local.remove(draftKey(id)); render(); } }, 'Discard it')),
    h('div', { class: 'meta' },
      rating,
      input('Finished on', 'finishedOn', { type: 'date' })),
    h('details', {},
      h('summary', {}, 'Book details'),
      h('div', { class: 'grid' },
        input('Title', 'title'),
        input('Authors (comma separated)', 'authors'),
        input('ISBN', 'isbn'),
        input('Year', 'year', { inputMode: 'numeric' }),
        input('Cover image URL', 'cover', { type: 'url' }))),
    editor.element,
    h('div', { class: 'actions' },
      h('button', { onclick: () => { editor.showPreview(); window.scrollTo(0, 0); } }, 'Preview'),
      h('button', { class: 'primary', onclick: post }, 'Post'),
      h('a', { class: 'button', href: `#/book/${id}` }, 'Close'),
      h('span', { class: 'muted' }, '⌘/Ctrl+Enter: preview, then post')));
}

/* ---------- Adding ---------- */

function addBook(found) {
  const duplicate = findDuplicate(store.books(), found);
  if (duplicate) {
    toast('That book is already on your shelf.');
    return go(`#/write/${duplicate.id}`);
  }
  const saved = store.put({
    id: crypto.randomUUID(), ...found, rating: '', finishedOn: today(), note: '', createdAt: new Date().toISOString(),
  });
  go(`#/write/${saved.id}`);
  autoSave();
}

function addView() {
  const results = h('ul', { class: 'results' });
  const message = h('p', { class: 'muted', role: 'status' });
  const query = h('input', { type: 'search', placeholder: 'Title, author or ISBN', 'aria-label': 'Title, author or ISBN', autocomplete: 'off' });
  let request;
  cleanup = () => request?.abort();

  async function search(ev) {
    ev.preventDefault();
    const q = query.value.trim();
    if (!q) return;
    request?.abort();
    request = new AbortController();
    message.textContent = asIsbn(q) ? 'Looking up that ISBN…' : 'Searching…';
    results.replaceChildren();
    try {
      const found = await searchBooks(q, request.signal);
      message.textContent = found.length ? 'Pick your book:' : 'No match. You can add it by hand below.';
      results.replaceChildren(...found.map((b) => h('li', {},
        h('button', { onclick: () => addBook(b) }, cover(b), h('span', {}, h('strong', {}, b.title), h('small', {}, byline(b)))))));
    } catch (err) {
      if (err.name !== 'AbortError') message.textContent = `${err.message}. Try again, or add it by hand below.`;
    }
  }

  const manual = h('form', {
    class: 'grid',
    onsubmit: (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const title = f.get('title').trim();
      if (!title) return;
      addBook({ title, authors: [f.get('author').trim()].filter(Boolean), isbn: f.get('isbn').trim(), year: null, cover: f.get('cover').trim() });
    },
  },
  h('label', {}, 'Title', h('input', { name: 'title', required: true })),
  h('label', {}, 'Author', h('input', { name: 'author' })),
  h('label', {}, 'ISBN', h('input', { name: 'isbn' })),
  h('label', {}, 'Cover image URL', h('input', { name: 'cover', type: 'url' })),
  h('button', {}, 'Add by hand'));

  setTimeout(() => query.focus());
  return h('div', {},
    h('h1', {}, 'Add a book'),
    h('form', { class: 'search', onsubmit: search }, query, h('button', { class: 'primary' }, 'Search')),
    message, results,
    h('details', {}, h('summary', {}, 'Add by hand'), manual));
}

/* ---------- Router ---------- */

function render() {
  cleanup();
  cleanup = () => {};
  const [, page = '', id] = location.hash.split('/');
  let view;
  if (page === '') view = libraryView();
  else if (page === 'book') view = bookView(id);
  else if (page === 'add' && isLocal) view = addView();
  else if (page === 'write' && isLocal) view = writeView(id);
  else view = missing();
  main.replaceChildren(view);
  nav.replaceChildren(...(isLocal ? [h('a', { class: 'button primary', href: '#/add' }, '+ Add book')] : []));
  renderBar();
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

store.load()
  .then(() => {
    render();
    if (isLocal && store.pendingCount()) autoSave('Saved earlier changes to books.json.');
  })
  .catch((err) => main.replaceChildren(h('p', { class: 'empty' }, `${err.message}. If you opened index.html directly, serve the folder instead (see README).`)));
