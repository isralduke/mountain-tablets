// Build-time views of a topic's verses: grouped by book for the topic page,
// counted for the topics index, and mapped by chapter for the topic page and the
// home page.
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
      targets: targets.map(({ ref }) => {
        const target = tryResolve(ref, books, collections);
        return {
          label: (target ? target.verseLabel : ref).replace(/-/g, "–"),
          url: target ? target.url : null,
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
// empty groups.
function topicVerseGroups(verses, source, books = [], collections = {}) {
  return groupVerses(verses, source)
    .filter(({ refs }) => refs.length)
    .map(({ group, refs }) => ({ name: group, verses: versesByBook(refs, books, collections) }));
}

// The chapter map of a topic: for each book the topic refers to, its number
// of references and a row of squares. A square is a reference, { label, url }, or
// { skipped: true } for a run of chapters without references.
function topicChapters(verses, source, books = [], collections = {}) {
  const passages = new Map();
  for (const ref of uniqueReferences(verses, source)) {
    const resolved = tryResolve(ref, books, collections);
    if (!resolved) continue;
    if (!passages.has(resolved.book)) passages.set(resolved.book, []);
    passages.get(resolved.book).push(resolved);
  }
  let references = 0;
  let chapterCount = 0;
  const mapped = [...passages].sort(([a], [b]) => a.order - b.order).map(([book, refs]) => {
    const squares = [];
    const chapters = (collections[book.tag] || [])
      .filter(item => item.data.layout !== "book.njk")
      .map(item => parseInt(item.data.title))
      .sort((a, b) => a - b);
    for (const number of chapters) {
      const inChapter = refs.filter(({ chapter }) => chapter === number)
        .sort((a, b) => a.verseStart - b.verseStart || (a.verseEnd ?? 0) - (b.verseEnd ?? 0));
      if (inChapter.length) {
        chapterCount += 1;
        squares.push(...inChapter.map(({ chapterVerse, url }) =>
          ({ label: chapterVerse.replace("-", "–"), url })));
      } else if (!squares.at(-1)?.skipped) squares.push({ skipped: true });
    }
    references += refs.length;
    return { title: book.title, testament: testamentOf(book.order), total: refs.length, squares };
  });
  return {
    references,
    chapterCount,
    bookCount: mapped.length,
    testaments: [...new Set(mapped.map(book => book.testament))]
      .map(name => ({ name, books: mapped.filter(book => book.testament === name) })),
  };
}

// The chapter maps the home page picks from, made small. Each topic's books are
// [index in books, squares]. A square is the address of a reference after its
// book's, such as "05/#5:22-23", or "" for a run of chapters without references.
function topicRange(topics, books = [], collections = {}) {
  const home = books.map(({ folder, order, title }) => ({ title, url: `/books/${folder}/`, testament: testamentOf(order) }));
  const indexOf = new Map(home.map(({ title }, index) => [title, index]));
  return {
    books: home,
    topics: (topics || []).map(topic => {
      const { references, chapterCount, testaments } = topicChapters(topic.data.verses, topic.inputPath, books, collections);
      return {
        title: topic.data.title,
        url: topic.url,
        references,
        chapters: chapterCount,
        books: testaments.flatMap(testament => testament.books).map(({ title, squares }) => {
          const index = indexOf.get(title);
          return [index, squares.map(({ url }) => url ? url.slice(home[index].url.length) : "")];
        }),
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

module.exports = { uniqueReferences, versesByBook, topicVerseGroups, homeChartTopics, topicChapters, topicRange, mergeVerses };
