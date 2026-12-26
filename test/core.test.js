import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPending, reconcile, asIsbn, findDuplicate, continuation, wordCount, parseData } from '../js/core.js';

const data = { books: [{ id: 'a', updatedAt: '1' }, { id: 'b', updatedAt: '1' }] };

test('pending changes add, update and delete', () => {
  const out = applyPending(data, { a: { op: 'del' }, b: { op: 'put', book: { id: 'b', updatedAt: '2' } }, c: { op: 'put', book: { id: 'c' } } });
  assert.deepEqual(out.books.map((x) => x.id), ['b', 'c']);
  assert.equal(data.books.length, 2);
});

test('changes already saved are dropped', () => {
  const left = reconcile(data, { a: { op: 'put', book: { id: 'a', updatedAt: '1' } }, gone: { op: 'del' }, b: { op: 'del' } });
  assert.deepEqual(Object.keys(left), ['b']);
});

test('ISBN detection', () => {
  assert.equal(asIsbn('978-0-7352-1129-2'), '9780735211292');
  assert.equal(asIsbn('0 306 40615 2'), '0306406152');
  assert.equal(asIsbn('9780735211293'), null);
  assert.equal(asIsbn('1984'), null);
});

test('duplicates by ISBN or title and author', () => {
  const books = [{ title: 'Atomic Habits', authors: ['James Clear'], isbn: '' }];
  assert.ok(findDuplicate(books, { title: 'atomic habits', authors: ['James  Clear'] }));
  assert.ok(!findDuplicate(books, { title: 'Deep Work', authors: ['Cal Newport'], isbn: '' }));
});

test('list and quote continuation', () => {
  assert.equal(continuation('- one').insert, '\n- ');
  assert.equal(continuation('  9. nine').insert, '\n  10. ');
  assert.equal(continuation('- [x] done').insert, '\n- [ ] ');
  assert.equal(continuation('> quote').insert, '\n> ');
  assert.equal(continuation('- ').end, true);
  assert.equal(continuation('plain'), null);
});

test('word count and bad data', () => {
  assert.equal(wordCount('## It’s a well-made book!'), 4);
  assert.throws(() => parseData('{}'));
});
