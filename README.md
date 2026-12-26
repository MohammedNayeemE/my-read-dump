# My Read Dump

A static site for writing down your thoughts about books. No build step, server or database:
everything you post lives in `data/books.json`.

## Run locally

    python3 serve.py     # then open http://localhost:8000

Opening `index.html` directly from disk does not work, because browsers block loading the JSON.

## Writing

Add book (title, author or ISBN) → write → Preview → Post.
Shortcuts: ⌘/Ctrl+B bold, +I italic, +K link, +Enter preview then post, Esc leaves preview/focus.
Unposted text is autosaved as a draft in your browser.

## Publishing

Editing works only on localhost. The published site is read-only, with no sign-in or token.

1. Run `python3 serve.py` and write. Post, add and delete update `data/books.json` directly.
2. Commit and push. Your static host picks up the new file.

`serve.py` listens only on your own machine. With any other local server, changes stay in your
browser and a bar offers **Save books.json** instead.

## Good to know

- Everything in `books.json` is public once pushed. Books with no thoughts yet are hidden from the
  shelf on the published site, but they are still in the file.
- Pull before writing if you have edited the file on another machine.
- Covers and search come from Open Library (Google Books as a fallback). Cover images are linked, not copied.

## Tests

    node --test
