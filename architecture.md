# Information Architecture and Data Model

## Summary

Geistbuch is a file-backed, build-time publishing system, not a database-backed
application. Eleventy combines Markdown, YAML front matter, directory JSON,
JavaScript-derived data, and Nunjucks templates into a static site.

Its information architecture has two complementary structures:

1. A **hierarchy** for sequential reading: home, testament grouping, book,
   chapter, and sections or verses within a chapter.
2. A **network** for topical study: topic, referenced verses, their chapters,
   and other chapters associated with that topic.

The data model supplies the identities, ordering, membership, and relationships
that make those navigation structures possible. Templates are views over that
model rather than independently maintained navigation lists.

## Scope and observed inventory

Analysis covered [Eleventy configuration](./.eleventy.js), the
[book-data loader](./_input/_data/books.js), [reference utilities](./lib/verseRefs.js),
[synchronization script](./scripts/sync-topic-source-links.js),
[layouts](./_input/_layouts/), [includes](./_input/_includes/), directory metadata,
representative content, and [package scripts](./package.json).

The snapshot measured on December 19, 2026 contains:

| Item | Count |
| --- | ---: |
| Books | 66 |
| Chapter documents | 1,189 |
| Topic documents, excluding the topics index | 213 |
| Primary topic reference entries, including repeated references | 4,520 |
| Directed target references | 23 |
| Reference endpoints resolving to an existing book and chapter | 4,543 |
| Unresolved reference endpoints | 0 |
| Resource records | 6 |
| Generated HTML files | 1,476 |
| Nonempty rendered pages | 1,470 |
| Empty resource HTML files | 6 |

The 1,470 nonempty pages comprise the home page, 66 book indexes, 1,189 chapters,
the topics index, and 213 topic pages. The six resource records also produce
empty HTML files; these are current build artifacts, not reader-facing pages.
Resources intentionally form a data-only collection whose items are not intended
to have published output URLs. Reference
endpoint counts include both primary entries and directed targets, including
repeated references. These are dated measurements, not schema limits.

## Reader-facing information architecture

| Reader task | Navigation | Data driving it |
| --- | --- | --- |
| Choose a book | Home page, grouped into Old and New Testaments | Book index `title` and numeric `order` |
| Choose a chapter | Book page with ordered chapter links | Shared book tag and numeric chapter `title` |
| Read sequentially | Previous/next links within the current book | Filtered, numerically sorted chapter collection |
| Locate a passage | Chapter headings and verse fragment links | Chapter H2 headings and explicit verse anchors |
| Browse subjects | Alphabetical topics index | `topic` collection and topic `title` |
| Study a subject | Topic page with grouped verse links and notes | Topic `verses`, group names, `ref`, and `note` |
| Discover related material | Chapter topic links and associated chapters | Build-time reverse index of resolved references |

The home page uses `order <= 39` for the Old Testament and `order >= 40`
for the New Testament. Testament membership is therefore a presentation rule
over ordering, not a separate globally modeled entity.

The home page opens with the chapter map of one topic, as on topic pages.
[`topicRange`](./lib/topicVerses.js) embeds the maps of the topics it picks from
in the page, and [`topic-range.js`](./_input/js/topic-range.js) draws one with the
same markup as `chapter-map.njk`. Each distinct passage counts once, including
the targets of directed references. Each page load shows a random topic, and a
button picks another. Without JavaScript, the map is hidden.
The optional `home_topics_description` in site data supplies the chart guidance;
the home page appends the total topic count. Missing, empty, or whitespace-only
values omit the paragraph, and the chart skip link leads to the books instead.
Topic pages have their chapter map above Key Verses and All Verses.
[`topicChapters`](./lib/topicVerses.js) lists the references and
[`chapter-map.njk`](./_input/_includes/chapter-map.njk) draws a square with the
verses of each one. The number after a book's name counts its references. It needs no
JavaScript. Each square links to those verses in their chapter. A topic can have many squares, so a skip link comes before the map.

With JavaScript, each testament initially shows seven books, with a Show all
button that includes the total. Without JavaScript, all books are visible.
The topics index
places its numbered-topic group after A-Z, including in its jump navigation.

Selecting text on any page shows a Copy link tooltip; see
[`copy-link.js`](./_input/js/copy-link.js). The link is a text fragment
(`#:~:text=…`) that browsers scroll to and highlight. In a chapter it also names the
verse, for browsers without text fragments. In a list that starts closed it names
the list, which `disclosure.js` opens. The home page's chart is left out, because it
shows a random topic.

Chapter navigation stops at book boundaries. The first chapter links back to
its book index; the last has no next-chapter link. Breadcrumbs express the
home/book/chapter hierarchy using computed `chapterBook` data. Book indexes
list all chapters; there is no chapter-picker disclosure. Topic breadcrumbs
follow Home > Topics > current topic, and each topic retains a bottom return link.

Every page layout starts with a keyboard-focus-visible skip link targeting its
focusable main content. Actions use native buttons; navigation uses anchors.
Muted, faint, and link text colors were checked in both themes against a 4.5:1
minimum, including button hover backgrounds and highlighted verse numbers.

## Physical and logical data model

### Books and chapters

The filesystem acts as both storage and part of the schema:

```text
_input/books/55-timothy-2/
  55-timothy-2.json
  index.md
  01.md
  02.md
  ...
```

The [book loader](./_input/_data/books.js) derives `{ folder, tag, order, title }`
from each directory and its index. It strips the numeric folder prefix to
derive the collection tag, reads the display title from index front matter,
and prefers index `order` over the numeric folder prefix.

[Directory data](./_input/books/55-timothy-2/55-timothy-2.json) supplies the
inherited book `tags`, `order`, and default `chapter.njk` layout. The
[book index](./_input/books/01-genesis/index.md) overrides the layout with
`book.njk`. Because both index and chapters inherit the tag, consumers must
distinguish them; chapter-navigation code explicitly excludes the book index.

A chapter stores its numeric `title`, UUID, and optional generated topic metadata
in front matter, with passage text, H2 section headings, and verse targets in its
body. It inherits its book tag and order; computed `chapterBook` supplies the
book title and folder. Chapters do not store a duplicate `parent` label.
Displayed chapter numbers omit filename padding.
Verses are **not separate records**: they are inline HTML anchors identified
by chapter-and-verse labels. A reference such as `2 Timothy 2:25` ultimately
links to `/books/55-timothy-2/02/#2:25`.

### Topics and reference relationships

[Topic directory data](./_input/topics/topics.json) supplies the `topic` tag
and default `topic.njk` layout. A topic filename supplies its slug and default
URL; its front matter supplies its display title and reference relationships.
Its Markdown body is optional explanatory prose, rendered before the links.

For example, the authored portion of a reference can be:

```yaml
verses:
  - all_verses:
      - ref: 2 Timothy 2:25
        note: A reminder to respond gently
```

The [normalization utilities](./lib/verseRefs.js) support one outer format:
an ordered array of single-key named groups, each containing a list of entries.
Missing `verses`, empty lists, and empty groups are valid. Flat reference lists
and mappings of groups are not supported.

Entries can be plain strings or objects with `ref` and optional `note`.
Groups organize presentation; they do not change relationship semantics.
Known group names use labels from global site data; custom names are displayed
literally. Empty groups are omitted from the rendered reference list.

Entries can also carry optional `targets: [{ ref }]`, identifying passages
referenced by the primary `ref`. This directed relationship is retained on the
topic page, while both endpoints contribute to chapter topic membership.
Synchronization generates independent `file` and `fragment` fields for the
referrer and each target. Entries without targets retain their existing behavior.

Conceptually, topics and chapters have a **many-to-many relationship** mediated
by reference entries. Each entry belongs to a topic, resolves to one chapter,
and identifies a verse or same-chapter verse range. Group and note annotate
that association. The model allows multiple entries for the same topic and
chapter, including repeated references with different notes.

### Identity and consistency rules

There are several cooperating identity systems rather than one stable ID:

| Identity | Used for |
| --- | --- |
| Content UUID | Stable source identity, uniqueness checks, and topic-to-resource references |
| Numbered book folder | Storage location, canonical ordering fallback, default URL path |
| Book tag | Joining a book to its Eleventy page collection |
| Book display title | Resolving human-authored reference text |
| Numeric chapter title | Selecting and ordering chapter pages |
| Topic filename | Topic URL and generated source back-reference slug |
| Chapter/verse anchor | Addressing a position within the chapter body |

Book-title matching trims whitespace and ignores case, but does not support
aliases. Directory-data tags must match the tags derived from folder names.
Chapter titles must agree with the intended chapter number. Changing names,
tags, folders, or anchors therefore has navigation consequences as well as
editorial consequences.

### Resource records

Resources intentionally form a data-only collection referenced by topic UUIDs.
Items are not intended to have published output URLs or standalone site pages.
Their authored `url` fields identify external resources. Validation checks record
structure and UUID relationships. Topic pages resolve these UUIDs against
Eleventy's page collection and display resource cards before the verse sections,
in one grid with videos first, preserving authored order within the video and
non-video resources. Each card links to the external URL and shows the title,
source, site, and optional note and `image`. An `image` is a file in
`_input/images/resources/`. Videos link to YouTube rather than embedding a player
and show a play button, with or without an image. Missing resource records fail
the build.

Verses are grouped by book in canonical order, and entries repeated word for word
are listed once; see [`versesByBook`](./lib/topicVerses.js). With JavaScript, Key
Verses shows its first three books and All Verses starts closed. A topic without
key verses shows the first three books of All Verses instead. Buttons run by
[`disclosure.js`](./_input/js/disclosure.js) open and close each list. Without
JavaScript, every entry is visible.
Verse-group summaries from global site data appear below their headings and
above their lists when configured.
Topics without resources omit this section; resources still do not need
standalone pages.

## From authored data to navigation

```text
Book folders + index metadata + directory data
  -> global books data and tagged page collections
  -> book lists, chapter lists, breadcrumbs, previous/next navigation

Topic verses + book titles + chapter collections
  -> parsed and resolved reference entries
  -> topic-to-verse links
  -> computed chapterTopicsByUrl reverse index
  -> one chapter-to-topic link per topic

Chapter body H2 headings and verse anchors
  -> collision-safe heading IDs and passage destinations
```

The [topic template](./_input/_layouts/topic.njk) resolves each authored `ref`
against real chapter page objects instead of guessing padded filenames.
A range displays its full label but links to its starting verse, with the range in the address; it
does not create a separate range page or validate every verse in the range.

[Computed `chapterTopicsByUrl` data](./_input/_data/eleventyComputed.js) uses the
[shared lookup helper](./lib/chapterTopics.js) to traverse primary and target
references and index them by chapter URL. A WeakMap caches one lookup per
collections object and refreshes it on rebuilds. It is not an Eleventy collection.
The
[chapter topic include](./_input/_includes/chapter-topics.njk) uses that index
to display one link per topic with its verses, deduplicated by topic URL. The
same verses are wrapped in the chapter text by [`typesetChapter`](./lib/typeset.js),
and [`verse-highlight.js`](./_input/js/verse-highlight.js) highlights the linked
ones only when the reader came from a topic page or the home page chart. Multiple references
within the chapter do not create repeated topic rows, and other chapters
sharing the topic are not listed in this block. From 1366px, the block is the
right column of every chapter; one without topics shows `section_empty` from site
data there, and nothing on narrower screens.

## Authoritative versus derived data

| Data | Authority and role |
| --- | --- |
| Book/chapter metadata and content | Authored source for page identity, order, and destinations |
| Topic `ref`, `note`, groups, and prose | Authored source for topical organization |
| Topic-entry `file` and `fragment` | Generated convenience fields for source inspection |
| Chapter `topics` front matter | Generated source-side reverse associations |
| Global `books` and computed `chapterBook` | Derived book identity shared by templates |
| Computed `chapterTopicsByUrl` | Recomputed published navigation index |
| [_output/](./_output/) | Generated publication, ignored by Git |

The [sync script](./scripts/sync-topic-source-links.js) regenerates topic-entry
`file` and `fragment` fields and chapter `topics` lists from authored references.
It preserves reference grouping and leaves content bodies untouched. Writing
runs only when explicitly invoked with `npm run topics:sync-links`.
`npm run topics:check-links` compares generated metadata without writing;
`npm run build` runs this check first and stops on stale metadata or processing
errors. Local development startup is not gated by this check.

Crucially, the live site does not read those synchronized link fields as
authoritative: it resolves `ref` again during every build. Consequently,
source convenience metadata can become stale without making preview links
stale, but the production build requires that metadata to be synchronized.
Editing generated fields cannot repair a bad authored reference.

## Architectural strengths and constraints

### Strengths

- Canonical browsing and topical discovery reuse the same chapter content.
- Authors maintain topic relationships in one direction; the build derives
  reverse navigation rather than requiring hand-edited chapter links.
- Actual page resolution accommodates different chapter filename padding.
- The [canonical source schema](./_input/legend.txt) and
  [validator](./lib/sourceSchema.js) check field ownership, supported shapes,
  UUID uniqueness, resource references, and source metadata.
- Content tests verify canonical book metadata, chapter counts, filenames,
  titles, and final-newline formatting.
- Static output needs no application server or database at runtime.
- Content, structure, and rendering are inspectable and version-controlled.

### Constraints and risks

- **Display names are relationship keys.** Renaming a book title can break
  reference resolution. Renaming folders or topic files changes default
  URLs; no redirect mechanism is configured.
- **Verse integrity is outside reference resolution.** The resolver checks
  syntax, book, and chapter existence, but not anchor existence, uniqueness,
  range order, or range bounds. Resolvable does not mean fully validated.
- **Section identifiers are text-derived.** H2 labels drive generated
  fragments. The [heading processor](./lib/headings.js) retains explicit IDs
  and suffixes generated IDs to avoid collisions. Renaming headings still
  changes generated URLs, and duplicate authored IDs are not automatically
  corrected.
- **Build success is not a quality guarantee.** The configured test script
  validates the source corpus and exercises rendering and synchronization,
  but it does not provide exhaustive accessibility, browser, or external-link
  checks. Unresolved editorial references deliberately warn rather than fail.
  No GitHub Actions workflow currently enforces the checks before merging.

## Verification and recommendations

On December 19, 2026:

- `npm test` passed all 47 tests, including corpus validation and skip-link
  rendering across the five page layouts.
- `npm run build -- --quiet` passed the read-only synchronization gate and
  generated 1,476 HTML files using Eleventy 3.1.2.
- A read-only inventory using the shared reference utilities found zero
  unresolved endpoints out of 4,543.
- A generated-output audit checked 17,777 internal anchor links, with zero
  missing paths, zero missing fragment targets, and zero duplicate HTML IDs.
- All 1,470 nonempty output pages have first-body skip links pointing to
  focusable main elements.

Recent browser checks at `http://localhost:8080` verified representative narrow
layouts, native book-control keyboard behavior, skip-link visibility and focus
transfer, script-unavailable fallback behavior, and light/dark text contrast.
The lowest measured contrast among the adjusted text cases was 4.64:1.
These browser and generated-link checks were performed during review; they
are not all part of `npm test`. Measurements are a snapshot, not a permanent
guarantee or a clean-install, translation, or complete accessibility audit.
No content references were changed for this documentation update.

Recommended next steps, separate from this documentation change:

1. Enforce the existing validation, tests, and build with CI before merging.
2. Automate generated-link and fragment checks and focused browser regressions
   for keyboard controls, live announcements, and text contrast.
3. If renaming becomes common, introduce stable book identities or aliases
   and a deliberate URL migration policy.

**Conclusion:** the information architecture is a rendered projection of a
hierarchical content model plus a reference-based relationship graph. Reliable
navigation depends primarily on consistent source identities and valid passage
targets, not on adding more templates.
