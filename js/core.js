// Pure data logic: no DOM, no network. Covered by test/core.test.js.

export const emptyData = () => ({ version: 1, updatedAt: new Date(0).toISOString(), books: [] });

export function parseData(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.books)) throw new Error('books.json has no "books" list');
  return data;
}

export const serialize = (data) => JSON.stringify(data, null, 2) + '\n';

/** Lay unsaved changes over a copy of the library. */
export function applyPending(data, pending) {
  const byId = new Map(data.books.map((b) => [b.id, b]));
  for (const [id, change] of Object.entries(pending)) {
    if (change.op === 'del') byId.delete(id);
    else byId.set(id, change.book);
  }
  return { ...data, books: [...byId.values()] };
}

/** Drop changes that books.json already contains. */
export function reconcile(data, pending) {
  const byId = new Map(data.books.map((b) => [b.id, b]));
  return Object.fromEntries(Object.entries(pending).filter(([id, change]) => {
    const live = byId.get(id);
    if (change.op === 'del') return Boolean(live);
    return !live || live.updatedAt !== change.book.updatedAt;
  }));
}

/** Returns a cleaned ISBN-10/13 if the input is a valid one, otherwise null. */
export function asIsbn(input) {
  const s = String(input).replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
    return sum % 11 === 0 ? s : null;
  }
  if (/^97[89]\d{10}$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0 ? s : null;
  }
  return null;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function findDuplicate(books, candidate) {
  return books.find((b) =>
    (candidate.isbn && b.isbn === candidate.isbn) ||
    (norm(b.title) === norm(candidate.title) && norm(b.authors?.[0]) === norm(candidate.authors?.[0])));
}

export const wordCount = (text) => (String(text).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;

/** What pressing Enter should do on a list/quote line. */
export function continuation(line) {
  const m = line.match(/^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> ?)(.*)$/);
  if (!m) return null;
  const [, indent, marker, num, delim, rest] = m;
  if (!rest.trim()) return { end: true };
  let next = marker;
  if (num) next = `${Number(num) + 1}${delim} `;
  else if (marker.includes('[')) next = `${marker[0]} [ ] `;
  return { end: false, insert: `\n${indent}${next}` };
}
