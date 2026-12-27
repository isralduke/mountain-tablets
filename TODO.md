# TODO

Reanalyzed on 2026-12-19. Scope: data structure, information architecture, and
Eleventy. Unchecked items are open defects or decisions. The previous content of
this file is in git history.

Checks run: `npm test` (15 passing), `npx eleventy --dryrun` (no build errors),
and read-only scans of books, chapters, topics, and references. The sync script
was run only on a temporary copy.

## Automated checks before merging into main

Run the existing checks automatically on GitHub so contributors do not have to
remember every local command. Show a pass/fail result on each pull request and
prevent changes that fail the checks from being merged into `main`.

- [ ] Add a GitHub Actions workflow for pull requests targeting `main`, running:
  - `npm ci` to install the locked dependencies.
  - `npm test` to validate source data and tested behavior.
  - `npm run build` to check source-link synchronization and build the site.
- [ ] Configure branch protection or a ruleset to require the workflow to pass
  before merging. A workflow alone reports failures but does not block merging.
- [ ] As a separate follow-up, add focused automated browser tests for book
  expansion/collapse, replacement-button focus, live-region announcements, and
  skip-link focus transfer. These behaviors have been checked manually, but are
  not fully covered by the current automated tests.

Start with the existing tests and build; browser-testing tools are not required
for the initial merge gate. This checks proposed changes without automatically
publishing the site.

## Search

Built with Pagefind and topic `keywords`; see the Search section of
[readme.md](./readme.md).

- [ ] Add `keywords` to more topics. Only Divination has them so far; other
  topics are found by title and text.
- [ ] Settle the keyword format. A comma-separated line and a list with one word
  or phrase per line both work.
- [ ] Generate Divination's "Other words used to create this list" sentence from
  its keywords, so the words are kept in one place.
