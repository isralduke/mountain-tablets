#!/usr/bin/env node
// Keeps the links between topic files and chapter files in sync in both
// directions, computed from topic files' hand-authored `verses:` lists -
// never hand-maintained on either side. Only ever touches frontmatter -
// a topic file's content area is reserved for human-written longform
// prose and is never read or rewritten by this script.
//
// A topic's `verses:` is an ordered array of single-key named groups,
// e.g. `- key_verses: [...]` / `- all_verses: [...]` - see
// lib/verseRefs.js's groupVerses/flattenVerseGroups. Each verse item may be a
// plain reference string or an { ref, note, targets? } object carrying a short
// annotation and optional referenced passages - see normalizeVerseEntry.
// Targets receive their own file/fragment fields and chapter back-links.
// Every group goes through the same
// code everywhere a topic's verses are read (here, and in .eleventy.js's
// chapterTopicsByUrl computed data and topic.njk). Grouping and notes are purely
// organizational; every ref in every group is resolved, validated, and
// cross-linked identically.
//
// 1. Topic file frontmatter: enriches every `verses:` entry in place with
//    a generated `file` (chapter path, relative to _input/books/, no
//    extension) and `fragment` (chapter:verse anchor), e.g.
//    `- ref: Hebrews 12:10 \n  note: '' \n  file: 58-hebrews/12 \n
//    fragment: '12:10'`. A bare string entry is promoted to a full object.
//    Both fields are always recomputed fresh from `ref` - they're a
//    convenience for reading the frontmatter directly, never read back as
//    authoritative by anything (the live site still resolves `ref` itself
//    on every build).
//
// 2. Chapter file frontmatter: writes a generated `topics:` list into the
//    frontmatter of every chapter file referenced by at least one topic
//    (e.g. `topics:\n  - answer-with-gentleness 2:25`), and removes it
//    from chapter files that are no longer referenced. Metadata only -
//    never touches the scripture body/content, and is not rendered on the
//    site (the "Topics in this chapter" block on the live site is computed
//    independently, at build time, by `chapterTopicsByUrl` computed data).
//    This field exists purely so the association is visible
//    when reading a chapter file's own frontmatter directly.
//
// Safe to re-run any time - re-running with nothing changed produces no
// diff on either side. Run after adding or editing a topic file's
// `verses:` list:
//   npm run topics:sync-links
// Check for pending updates without writing:
//   npm run topics:sync-links -- --check

const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const yaml = require("js-yaml");
const { isDeepStrictEqual } = require("node:util");
const getBooks = require("../_input/_data/books.js");
const {
  resolveVerseRefToFile,
  groupVerses,
  flattenVerseReferences,
  normalizeVerseEntry,
} = require("../lib/verseRefs.js");

const TOPICS_DIR = path.join(__dirname, "..", "_input", "topics");
const BOOKS_DIR = path.join(__dirname, "..", "_input", "books");

// Splits "---\n<frontmatter>\n---\n<body>" so the body - a topic file's
// human-written content area - is always carried through completely
// untouched; only ever the frontmatter half is rewritten. Tolerates \r\n
// line endings and a closing delimiter at end-of-file with no trailing newline.
function splitFrontmatter(raw) {
  const m = raw.match(/^(---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$))([\s\S]*)$/);
  return m ? { header: m[1], inner: m[2].replace(/\r\n/g, "\n"), body: m[3] } : null;
}

// --- 1. Topic file frontmatter: enrich verses: entries ---------------------

// Matches the `verses:` key and everything indented under it, however
// deeply nested (groups, and each item's ref/note/file/fragment lines) -
// every continuation line has at least one leading space; the match stops
// at the first line that doesn't (the next top-level key, or the closing
// `---`).
const VERSES_KEY_PATTERN = /\nverses:\n(?:[ \t].*\n?)*/;

function resolveSourceLink(ref, books) {
  // A ref that doesn't parse/resolve yet (e.g. a chapter-only placeholder
  // like "Proverbs 2", or a typo) is left as just { ref, note } - no
  // file/fragment - rather than aborting enrichment for every other entry
  // in the file. It's promoted to the full shape once the ref itself is
  // fixed and the script is re-run.
  let resolved;
  try {
    resolved = resolveVerseRefToFile(ref, books, BOOKS_DIR);
  } catch (err) {
    console.warn(`  Leaving "${ref}" unresolved: ${err.message}`);
    return {};
  }

  // Relative to _input/books/ (e.g. "55-timothy-2/02") - a plain
  // book-folder path, independent of where topic files happen to live.
  // No extension - whatever actually needs a loadable path (nothing does
  // today; everything re-resolves `ref` itself) adds ".md" itself rather
  // than this field baking an extension in.
  const bookRelPath = path
    .relative(BOOKS_DIR, resolved.filePath)
    .split(path.sep)
    .join("/")
    .replace(/\.md$/, "");

  return { file: bookRelPath, fragment: resolved.fragment };
}

function enrichVerseItem(item, books) {
  const { ref, note, targets } = normalizeVerseEntry(item);
  const entry = { ref, note: note ?? "", ...resolveSourceLink(ref, books) };
  if (targets !== undefined) {
    entry.targets = targets.map(target => ({
      ref: target.ref,
      ...resolveSourceLink(target.ref, books),
    }));
  }
  return entry;
}

// Enriches entries without changing group names or order.
function enrichVerses(verses, books) {
  return groupVerses(verses).map(({ group, refs }) => ({
    [group]: refs.map((item) => enrichVerseItem(item, books)),
  }));
}

function buildVersesYaml(enrichedVerses) {
  return "\n" + yaml.dump({ verses: enrichedVerses }, { lineWidth: -1 }).replace(/\n$/, "");
}

function sourceLinkMetadata(verses) {
  return groupVerses(verses).flatMap(({ refs }) =>
    refs.flatMap(item =>
      [item, ...(item.targets || [])].map(({ file, fragment }) => ({ file, fragment }))
    )
  );
}

function updateTopicFile(filePath, originalVerses, books, { check = false } = {}) {
  const raw = fs.readFileSync(filePath, "utf8");
  const split = splitFrontmatter(raw);
  if (!split) {
    throw new Error(`Missing or malformed frontmatter in ${filePath}`);
  }

  if (!VERSES_KEY_PATTERN.test(split.inner)) {
    throw new Error(`Cannot locate a rewritable verses block in ${filePath}`);
  }

  const enriched = enrichVerses(originalVerses, books);
  if (check) {
    return !isDeepStrictEqual(sourceLinkMetadata(originalVerses), sourceLinkMetadata(enriched));
  }
  const versesYaml = buildVersesYaml(enriched);
  // Keep the newline the match consumed so keys after verses: stay on their own line.
  const newInner = split.inner.replace(VERSES_KEY_PATTERN, (match) =>
    versesYaml + (match.endsWith("\n") ? "\n" : "")
  );
  const newHeader = `---\n${newInner}\n---${split.header.endsWith("\n") ? "\n" : ""}`;
  if (newHeader === split.header) return false;

  // Body (the content area) is carried through exactly as read - never
  // touched by this script.
  fs.writeFileSync(filePath, newHeader + split.body);
  return true;
}

// --- 2. Chapter file frontmatter: `topics:` list ---------------------------

// Matches a generated `topics:` key and its list items, wherever it sits in
// the frontmatter (always preceded by a newline, since `title:` is always
// the first key in every chapter file).
const TOPICS_KEY_PATTERN = /\ntopics:\n(?:[ \t]*-[^\n]*\n?)*/;

// Each entry is "<topic-slug> <chapter>:<verse>", e.g.
// "answer-with-gentleness 2:25" - the same chapter:verse anchor format
// already used in the chapter's own <a name="C:V"> tags, so a chapter with
// multiple verses tied to the same topic gets one entry per verse rather
// than collapsing them into a single ambiguous slug.
function buildTopicsKey(entries) {
  return "\ntopics:\n" + entries.map((entry) => `  - ${entry}`).join("\n");
}

// Sorts "slug C:V" entries by slug, then numerically by chapter/verse
// (plain string sort would put "2:25" before "2:5").
function compareTopicEntries(a, b) {
  const [, aSlug, aC, aV] = a.match(/^(.*) (\d+):(\d+)/);
  const [, bSlug, bC, bV] = b.match(/^(.*) (\d+):(\d+)/);
  return aSlug.localeCompare(bSlug) || Number(aC) - Number(bC) || Number(aV) - Number(bV);
}

function collectChapterFiles(books) {
  const files = [];
  for (const book of books) {
    const bookDir = path.join(BOOKS_DIR, book.folder);
    for (const name of fs.readdirSync(bookDir)) {
      if (/^\d+\.md$/.test(name)) files.push(path.join(bookDir, name));
    }
  }
  return files;
}

function updateChapterFile(filePath, entries, { check = false } = {}) {
  const raw = fs.readFileSync(filePath, "utf8");
  const split = splitFrontmatter(raw);
  if (!split) {
    throw new Error(`Missing or malformed frontmatter in ${filePath}`);
  }
  if (check) {
    const { topics } = matter(raw).data;
    return !isDeepStrictEqual(topics === undefined ? [] : topics, entries);
  }

  // Nothing to add and no existing generated key to remove - leave the file
  // completely untouched (don't even reconstruct the header, which would
  // needlessly normalize its line endings with zero semantic change).
  const hadTopicsKey = TOPICS_KEY_PATTERN.test(split.inner);
  if (!hadTopicsKey && !entries.length) return false;

  let inner = split.inner.replace(TOPICS_KEY_PATTERN, "");
  if (entries.length) {
    inner += buildTopicsKey(entries);
  }

  // Reassembled with \n regardless of the original style - only taken for
  // chapter files that actually need a topics: key added/changed, which
  // currently excludes every \r\n-styled file (none are topic-referenced).
  const newHeader = `---\n${inner}\n---${split.header.endsWith("\n") ? "\n" : ""}`;
  if (newHeader === split.header) return false;

  fs.writeFileSync(filePath, newHeader + split.body);
  return true;
}

// --- Main -------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--check")) {
    console.error("Usage: node scripts/sync-topic-source-links.js [--check]");
    process.exitCode = 1;
    return;
  }
  const check = args.includes("--check");
  const books = getBooks();
  const topicFiles = fs
    .readdirSync(TOPICS_DIR)
    .filter((f) => f.endsWith(".md") && f !== "index.md");

  let changed = 0;
  let failed = 0;
  // chapter file path -> set of "<topic-slug> <chapter>:<verse>" entries
  const chapterTopics = new Map();

  for (const file of topicFiles) {
    const filePath = path.join(TOPICS_DIR, file);
    const slug = file.replace(/\.md$/, "");

    let data;
    let flatRefs;
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      if (!splitFrontmatter(raw)) {
        throw new Error(`Missing or malformed frontmatter in ${filePath}`);
      }
      ({ data } = matter(raw));
      flatRefs = flattenVerseReferences(data.verses, filePath);
    } catch (err) {
      console.error(`Failed to read ${file}: ${err.message}`);
      failed++;
      continue;
    }
    if (!flatRefs.length) continue;

    for (const { ref } of flatRefs) {
      // A ref that doesn't parse/resolve yet (a chapter-only placeholder, a
      // typo) just doesn't get a chapter-side back-reference yet - it
      // doesn't block every other ref in this topic file from syncing.
      let resolved;
      try {
        resolved = resolveVerseRefToFile(ref, books, BOOKS_DIR);
      } catch (err) {
        console.warn(`Topic "${file}": ${err.message}`);
        continue;
      }
      if (!chapterTopics.has(resolved.filePath)) chapterTopics.set(resolved.filePath, new Set());
      chapterTopics.get(resolved.filePath).add(`${slug} ${resolved.chapterVerse}`);
    }

    try {
      if (updateTopicFile(filePath, data.verses, books, { check })) {
        console.log(`${check ? "Would update" : "Updated"} ${path.relative(process.cwd(), filePath)}`);
        changed++;
      }
    } catch (err) {
      console.error(`Failed on ${file}: ${err.message}`);
      failed++;
    }
  }

  if (failed) {
    console.error(`Synchronization failed for ${failed} topic file(s); chapter links were not ${check ? "checked" : "updated"}.`);
    process.exitCode = 1;
    return;
  }

  for (const chapterFile of collectChapterFiles(books)) {
    const entries = Array.from(chapterTopics.get(chapterFile) || []).sort(compareTopicEntries);
    try {
      if (updateChapterFile(chapterFile, entries, { check })) {
        console.log(`${check ? "Would update" : "Updated"} ${path.relative(process.cwd(), chapterFile)}`);
        changed++;
      }
    } catch (err) {
      console.error(`Failed on ${chapterFile}: ${err.message}`);
      failed++;
    }
  }

  if (failed) {
    console.error(`Synchronization failed for ${failed} chapter file(s).`);
    process.exitCode = 1;
  } else if (check && changed) {
    console.error(`${changed} file(s) need synchronization. Run npm run topics:sync-links to update them.`);
    process.exitCode = 1;
  } else if (!changed) {
    console.log("All topic/chapter links already up to date.");
  }
}

if (require.main === module) main();

module.exports = { enrichVerses, updateTopicFile };
