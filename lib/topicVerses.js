// Build-time views of a topic's verses: grouped by book for the topic page,
// counted for the topics index, and summarized per book for the home page
// range chart.
const { resolveVerseRef, groupVerses, normalizeVerseEntry, flattenVerseGroups, flattenVerseReferences } = require("./verseRefs.js");

const LAST_OLD_TESTAMENT_BOOK = 39;
const refKey = ref => ref.trim().replace(/–/g, "-");
const testamentOf = order => order <= LAST_OLD_TESTAMENT_BOOK ? "Tanakh (Old Testament)" : "New Testament";

// Each distinct passage a topic names, in authored order. Includes the
// targets of directed references, as chapter pages do.
function uniqueReferences(verses, source) {
  const seen = new Map();
  for (const { ref } of flattenVerseReferences(verses, source)) {
    if (!seen.has(refKey(ref))) seen.set(refKey(ref), ref);
  }
  return [...seen.values()];
}

function tryResolve(ref, books, collections) {
  try {
    return resolveVerseRef(ref, books, tag => collections[tag]);
  } catch (error) {
    console.warn(`resolveVerseRef: ${error.message}`);
    return null;
  }
}

// One verse group -> { count, books: [{ title, testament, items }] } in
// canonical order. Entries repeated word for word are listed once. References
// that do not resolve are kept, unlinked, in a final untitled-testament group.
function versesByBook(refs, books = [], collections = {}) {
  const seen = new Set();
  const byBook = new Map();
  const unresolved = [];
  let count = 0;
  for (const raw of refs || []) {
    const entry = normalizeVerseEntry(raw);
    const targets = entry.targets || [];
    const key = JSON.stringify([refKey(entry.ref), entry.note || "", targets.map(t => refKey(t.ref))]);
    if (seen.has(key)) continue;
    seen.add(key);
    count += 1;
    const resolved = tryResolve(entry.ref, books, collections);
    const item = {
      label: (resolved ? resolved.chapterVerse : entry.ref).replace(/-/g, "–"),
      url: resolved ? resolved.url : null,
      note: entry.note,
      book: resolved?.book,
      targets: targets.map(({ ref }) => {
        const target = tryResolve(ref, books, collections);
        return {
          label: (target ? target.verseLabel : ref).replace(/-/g, "–"),
          url: target ? target.url : null,
          book: target?.book,
        };
      }),
    };
    if (!resolved) {
      unresolved.push(item);
      continue;
    }
    const { book, chapter, verseStart } = resolved;
    if (!byBook.has(book)) byBook.set(book, []);
    byBook.get(book).push({ ...item, chapter, verseStart });
  }
  const groups = [...byBook]
    .sort(([a], [b]) => (a.order ?? 0) - (b.order ?? 0))
    .map(([book, items]) => ({
      title: book.title,
      testament: testamentOf(book.order ?? 0),
      items: items.sort((a, b) => a.chapter - b.chapter || a.verseStart - b.verseStart),
    }));
  if (unresolved.length) groups.push({ title: "Other references", testament: null, items: unresolved });
  return { count, bookCount: byBook.size, books: groups };
}

// The topics the home page picks from at random: those with at least two
// different references that have notes in each testament.
function homeChartTopics(topics, books = [], collections = {}) {
  return (topics || []).filter(topic => {
    const noted = { old: new Set(), new: new Set() };
    for (const { ref, note } of flattenVerseGroups(topic.data.verses, topic.inputPath)) {
      if (!String(note ?? "").trim()) continue;
      const resolved = tryResolve(ref, books, collections);
      if (!resolved) continue;
      noted[resolved.book.order <= LAST_OLD_TESTAMENT_BOOK ? "old" : "new"].add(refKey(ref));
    }
    return noted.old.size >= 2 && noted.new.size >= 2;
  });
}

// A topic's verse groups as its page lists them: [{ name, verses }], leaving out
// empty groups. The first reference to each book gets an id, the book's folder
// name, which the chart's bars link to. All Verses is searched first, and a
// book that is only the target of a directed reference uses that entry.
function topicVerseGroups(verses, source, books = [], collections = {}) {
  const groups = groupVerses(verses, source)
    .filter(({ refs }) => refs.length)
    .map(({ group, refs }) => ({ name: group, verses: versesByBook(refs, books, collections) }));
  const items = [...groups]
    .sort((a, b) => (b.name === "all_verses") - (a.name === "all_verses"))
    .flatMap(group => group.verses.books.flatMap(book => book.items));
  const first = new Map();
  const add = (item, book) => {
    if (!book || first.has(book.order)) return;
    item.id ??= book.folder;
    first.set(book.order, item.id);
  };
  for (const item of items) add(item, item.book);
  for (const item of items) for (const target of item.targets) add(item, target.book);
  return { groups, first };
}

// Data for the chart on the home page and topic pages. Each topic's books are
// [book order, number of references, id of the first one on the topic's page].
function topicRange(topics, books = [], collections = {}) {
  return {
    books: books.map(({ order, title }) => ({ order, title })),
    topics: (topics || []).map(topic => {
      const totals = new Map();
      for (const ref of uniqueReferences(topic.data.verses, topic.inputPath)) {
        const order = tryResolve(ref, books, collections)?.book.order;
        if (order !== undefined) totals.set(order, (totals.get(order) || 0) + 1);
      }
      const { first } = topicVerseGroups(topic.data.verses, topic.inputPath, books, collections);
      return {
        title: topic.data.title,
        url: topic.url,
        books: [...totals].sort((a, b) => a[0] - b[0]).map(([order, total]) => [order, total, first.get(order)]),
      };
    }),
  };
}

// Joins verse ranges that overlap, in order: 1-18 and 12-18 -> 1-18. Ranges
// that only touch (2-5, 6-8) stay apart, as the topic lists them.
function mergeVerses(ranges = []) {
  const merged = [];
  for (const { start, end } of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

module.exports = { uniqueReferences, versesByBook, topicVerseGroups, homeChartTopics, topicRange, mergeVerses };
