// Build-time side of search: the topic list that js/search.js matches a search
// against, and the Pagefind index of topic pages and chapters.
const fs = require("node:fs");
const path = require("node:path");
const { groupVerses } = require("./verseRefs.js");
const { versesByBook } = require("./topicVerses.js");

// A topic's keywords: a list, or one line separated by commas.
function parseKeywords(keywords) {
  const words = typeof keywords === "string" ? keywords.split(",") : keywords || [];
  return [...new Set(words.map(word => word.trim()).filter(Boolean))];
}

// [{ title, url, keywords, keyCount, verses: [[reference, url, note]] }]
// Key verses come first, then the rest in Bible order, each passage once.
function searchTopics(topics, books = [], collections = {}) {
  return (topics || []).map(topic => {
    const verses = new Map();
    const add = refs => {
      for (const book of versesByBook(refs, books, collections).books) {
        for (const { url, label, note } of book.items) {
          if (!url) continue;
          const known = verses.get(url);
          if (!known) verses.set(url, [`${book.title} ${label}`, url, note || ""]);
          else if (!known[2]) known[2] = note || "";
        }
      }
    };
    const groups = groupVerses(topic.data.verses, topic.inputPath);
    for (const { group, refs } of groups) if (group === "key_verses") add(refs);
    const keyCount = verses.size;
    for (const { group, refs } of groups) if (group !== "key_verses") add(refs);
    return {
      title: String(topic.data.title),
      url: topic.url,
      keywords: parseKeywords(topic.data.keywords),
      keyCount,
      verses: [...verses.values()],
    };
  });
}

// [{ title, url, chapters: [[path, verse count]] }], to recognize references
// such as "John 3:16".
function searchBooks(books, collections = {}) {
  return (books || []).map(book => {
    const base = `/books/${book.folder}/`;
    const chapters = (collections[book.tag] || [])
      .filter(item => item.data.layout !== "book.njk")
      .sort((a, b) => Number(a.data.title) - Number(b.data.title))
      .map(item => [
        item.url.replace(base, ""),
        Math.max(0, ...[...item.rawInput.matchAll(/<a name="(\d+):(\d+)"/g)]
          .filter(([, chapter]) => Number(chapter) === Number(item.data.title))
          .map(([, , verse]) => Number(verse))),
      ]);
    return { title: book.title, url: base, chapters };
  });
}

async function buildSearchIndex(output) {
  const pagefind = await import("pagefind");
  const check = ({ errors }) => {
    if (errors.length) throw new Error(`Pagefind: ${errors.join("; ")}`);
  };
  try {
    const created = await pagefind.createIndex();
    check(created);
    check(await created.index.addDirectory({ path: output }));
    const target = path.join(output, "pagefind");
    // Files are named by content, so old ones would pile up.
    fs.rmSync(target, { recursive: true, force: true });
    check(await created.index.writeFiles({ outputPath: target }));
  } finally {
    await pagefind.close();
  }
}

module.exports = { parseKeywords, searchTopics, searchBooks, buildSearchIndex };
