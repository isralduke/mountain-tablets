# Search with Pagefind: research and plan

Status: implemented December 26, 2026; see the Search section of [readme.md](./readme.md).
The notes below are the original research.
Written: December 24, 2026. Latest Pagefind version at the time: 1.6.0.

## Goal

Add search to Mountain Tablets that shows topic pages first, then books.

## Recommendation

Use [Pagefind](https://pagefind.app) with two result groups, **Topics** first
and **Books** second, instead of relying on ranking alone to keep topics on top.

## Why Pagefind fits

- **No server.** It indexes the finished HTML after the build, so it works with
  GitHub Pages. The deploy workflow already runs `npm ci` and `npm run build`,
  so it should not need changes if Pagefind is a dev dependency and runs as part
  of the build.
- **Small downloads.** Readers fetch only the parts of the index a search needs,
  and each result's details load separately.
- **Links to the right spot.** Results can point to any heading with an `id`,
  which chapter section headings have. Verse numbers also have IDs (`#2:5`), so
  a custom script can link to a verse using the result's `anchors` and
  `locations` data.

## Why two groups

Measured on the built site, counting words inside `<main>`:

| | Pages | Words | Median words per page |
| --- | --- | --- | --- |
| Topics | 213 | about 61,000 | 147 |
| Chapters | 1,189 | about 877,000 | 698 |

Pages with a word starting with the search term:

| Term | Topics | Chapters |
| --- | --- | --- |
| grace | 7 | 91 |
| baptism | 4 | 20 |
| slavery | 4 | 83 |
| satan | 11 | 64 |
| tithe | 3 | 17 |
| marriage | 4 | 38 |
| salvation | 11 | 67 |

Chapter counts include the "Topics in this chapter" lists, which should be left
out of the index (step 1).

Weighting only nudges the order, so a chapter could still outrank a topic.
Labeling each page and searching each group separately guarantees the order.

## Plan

### 1. Index the right content

- Add `data-pagefind-body` to the main content of topic and chapter pages. Once
  any page has it, pages without it (home, topics index, book pages) are left out.
- Label pages with a filter, such as `data-pagefind-filter="type:Topic"` and
  `type:Book`.
- Add `data-pagefind-ignore` to breadcrumbs, charts, buttons, chapter navigation,
  and the "Topics in this chapter" lists. Without this, chapters would match on
  topic names. `<nav>`, `<footer>`, and `<script>` are skipped automatically.

### 2. Rank within each group

- Pagefind boosts headings by default: `h1` 7, `h2` 6, `h3` 5, down to `h6` 2.
  Other text is 1. Title matches also get a boost (`metaWeights.title`, default 5).
- Use `data-pagefind-weight` (0 to 10, roughly quadratic) to raise key verses
  above other verse notes.
- In chapters, section headings already outrank verse text.
- If needed, tune `pageLength`, `termFrequency`, and `termSaturation`.

### 3. Build a search page at `/search/`

- Link it from the site header.
- Show about five topics, then chapters, each with "Show more".
- Write a small script on Pagefind's search API so results match the site's
  design. Run one search per group:

  ```js
  const pagefind = await import("/pagefind/pagefind.js");
  const topics = await pagefind.search(query, { filters: { type: "Topic" } });
  const books = await pagefind.search(query, { filters: { type: "Book" } });
  ```

- Use `debouncedSearch` or an equivalent delay while the reader types.
- Pagefind's ready-made Component UI is an alternative, with less control over
  the grouping and design.

### 4. Handle Bible references separately

Pagefind strips most punctuation, so "John 3:16" will not work reliably. A small
lookup could recognize references and offer "Go to John 3:16" above the results.

### 5. Test

- Try real searches: "grace", "slavery", "satan", "John 3:16".
- Check the index size, build time, phone layout, keyboard use, and dark mode.
- Add tests that the right content is labeled and ignored.

Suggested order: steps 1, 2, 3, and 5 first, then step 4.

## Things to know

- **JavaScript is required.** Without it, the search page should point readers to
  Topics and Books.
- **Local preview.** `npm run dev` would not refresh the index. Run a full build
  to update search.
- **Offline use.** Search can work with the app described in
  [pwa-spec.md](./pwa-spec.md), but the index adds to the download. Pagefind's
  `metaCacheTag` option should be set to a value that changes with each build so
  a service worker can cache it.

## Not measured yet

Index size, build time, and actual result quality all need Pagefind installed.

## Open decisions

- A separate search page only, or also a search box on the home page?
- Should book results link to the chapter, the section, or the exact verse?
- Should verses opened from search be highlighted, as they are from topic links?
  Highlighting currently works only from topic pages and the home page.

## Sources

- [Installation](https://pagefind.app/docs/installation/)
- [What is indexed](https://pagefind.app/docs/indexing/)
- [Weighting](https://pagefind.app/docs/weighting/)
- [Ranking](https://pagefind.app/docs/ranking/)
- [Filtering with the API](https://pagefind.app/docs/js-api-filtering/)
- [Search API](https://pagefind.app/docs/api/)
- [Sub-results](https://pagefind.app/docs/sub-results/)
- [Browser options](https://pagefind.app/docs/search-config/)
