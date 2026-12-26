import { emptyData, parseData, serialize, applyPending, reconcile } from './core.js';

const KEYS = { pending: 'bn.pending' };

export const local = {
  get(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
  remove(key) { localStorage.removeItem(key); },
};

let base = emptyData();
let pending = local.get(KEYS.pending, {});

export const pendingCount = () => Object.keys(pending).length;
export const books = () => applyPending(base, pending).books;
export const book = (id) => books().find((b) => b.id === id);

function savePending(next) {
  pending = next;
  local.set(KEYS.pending, pending);
}

export async function load() {
  const res = await fetch('data/books.json', { cache: 'no-cache' });
  if (!res.ok && res.status !== 404) throw new Error(`Could not load books.json (${res.status})`);
  const served = res.ok ? parseData(await res.text()) : emptyData();
  base = served;
  savePending(reconcile(base, pending));
}

export function put(entry) {
  const saved = { ...entry, updatedAt: new Date().toISOString() };
  savePending({ ...pending, [saved.id]: { op: 'put', book: saved } });
  return saved;
}

export function remove(id) {
  savePending(reconcile(base, { ...pending, [id]: { op: 'del' } }));
}

export function discardPending() { savePending({}); }

/* ---------- Saving ---------- */

const libraryText = () => serialize({ ...applyPending(base, pending), updatedAt: new Date().toISOString() });

let queue = Promise.resolve();

/** Writes changes to data/books.json through serve.py. Resolves to false if that isn't possible. */
export function save() {
  queue = queue.then(async () => {
    await load(); // pick up anything pulled into books.json since the page opened
    if (!pendingCount()) return true;
    const res = await fetch('data/books.json', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: libraryText(),
    });
    if (!res.ok) return false;
    await load();
    return true;
  }).catch(() => false);
  return queue;
}

/** Writes the library, with your changes, to a file you choose, or downloads it. */
export async function saveFile() {
  const handle = window.showSaveFilePicker && await window.showSaveFilePicker({
    id: 'books-json',
    suggestedName: 'books.json',
    types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
  });
  await load(); // pick up anything pulled into books.json since the page opened
  const text = libraryText();
  if (handle) {
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    await load(); // clears the changes that are now in the served file
    return 'saved';
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'books.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
