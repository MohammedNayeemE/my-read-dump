import { asIsbn } from './core.js';

async function json(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
  return res.json();
}

async function openLibrary(query, isbn, signal) {
  const params = new URLSearchParams({
    q: isbn ? `isbn:${isbn}` : query,
    limit: '12',
    fields: 'key,title,author_name,first_publish_year,cover_i',
  });
  const { docs } = await json(`https://openlibrary.org/search.json?${params}`, signal);
  return docs.map((d) => ({
    title: d.title,
    authors: d.author_name || [],
    year: d.first_publish_year || null,
    isbn: isbn || '',
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
  }));
}

async function googleBooks(query, isbn, signal) {
  const params = new URLSearchParams({ q: isbn ? `isbn:${isbn}` : query, maxResults: '12' });
  const { items = [] } = await json(`https://www.googleapis.com/books/v1/volumes?${params}`, signal);
  return items.map(({ volumeInfo: v }) => ({
    title: v.title,
    authors: v.authors || [],
    year: Number(v.publishedDate?.slice(0, 4)) || null,
    isbn: isbn || '',
    cover: (v.imageLinks?.thumbnail || '').replace(/^http:/, 'https:').replace('&edge=curl', ''),
  }));
}

/** Open Library first; Google Books when it has nothing or is down. */
export async function searchBooks(query, signal) {
  const isbn = asIsbn(query);
  let failure;
  for (const source of [openLibrary, googleBooks]) {
    try {
      const results = await source(query, isbn, signal);
      // For an ISBN, show results that have a cover first.
      if (results.length) return results.sort((a, b) => Number(!a.cover) - Number(!b.cover));
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      failure ??= err;
    }
  }
  if (failure) throw failure;
  return [];
}
