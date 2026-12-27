const assert = require("node:assert/strict");
const test = require("node:test");
const { parseKeywords, searchTopics, searchBooks } = require("../lib/search.js");
require("../_input/js/search.js");

const { matchTopics, topicVerses, findReference, searchWords, bestVerse } = globalThis.siteSearch;
const titles = topics => topics.map(topic => topic.title);
const topics = [
  { title: "Divination", keywords: ["witchcraft", "magic spells", "omen", "medium", "familiar spirits"], keyCount: 1,
    verses: [["Isaiah 8:19", "/i", "seek"], ["Genesis 30:27", "/g", ""]] },
  { title: "Demons", keywords: [], keyCount: 1, verses: [["Mark 5:1", "/m", ""], ["Isaiah 8:19", "/i", "other"]] },
  { title: "Prophets and Prophecy", keywords: ["witchcraft"], keyCount: 0, verses: [] },
];
const books = [
  { title: "Judges", url: "/books/07-judges/", chapters: [["01/", 36]] },
  { title: "Psalms", url: "/books/19-psalms/", chapters: [["001/", 6]] },
  { title: "Song of Songs", url: "/books/22-song-of-songs/", chapters: [["01/", 17]] },
  { title: "John", url: "/books/43-john/", chapters: [["01/", 51], ["02/", 25], ["03/", 36]] },
  { title: "1 John", url: "/books/62-john-1/", chapters: [["01/", 10]] },
  { title: "Jude", url: "/books/65-jude/", chapters: [["01/", 25]] },
];

test("keywords can be a comma-separated line or a list", () => {
  assert.deepEqual(parseKeywords("omen, magic spells,, omen "), ["omen", "magic spells"]);
  assert.deepEqual(parseKeywords(["omen", "magic spells"]), ["omen", "magic spells"]);
  assert.deepEqual(parseKeywords(undefined), []);
});

test("topics match on whole words and phrases, plurals included, anywhere in a sentence", () => {
  const find = query => titles(matchTopics(query, topics));
  assert.deepEqual(find("What does the Bible say about MAGIC spells?"), ["Divination"]);
  assert.deepEqual(find("are mediums real"), ["Divination"]);
  assert.deepEqual(find("a familiar spirit"), ["Divination"]);
  assert.deepEqual(find("women"), []);
  assert.deepEqual(find("spirits"), []);
  assert.deepEqual(find("magic"), []);
  assert.deepEqual(find(""), []);
});

test("title matches come before keyword matches", () => {
  assert.deepEqual(titles(matchTopics("demons and witchcraft", topics)),
    ["Demons", "Divination", "Prophets and Prophecy"]);
});

test("key verses of every matched topic come first, and each passage is listed once", () => {
  assert.deepEqual(topicVerses(topics.slice(0, 2)).map(({ url, isKey, topic }) => [url, isKey, topic]), [
    ["/i", true, "Divination"], ["/m", true, "Demons"], ["/g", false, "Divination"],
  ]);
});

test("Bible references resolve to a passage, and impossible ones do not", () => {
  const find = query => findReference(query, books);
  assert.deepEqual(find("John 3:16"), { title: "John 3:16", url: "/books/43-john/03/#3:16" });
  assert.deepEqual(find("john 3:16-18"), { title: "John 3:16–18", url: "/books/43-john/03/#3:16" });
  assert.deepEqual(find("1john 1"), { title: "1 John 1", url: "/books/62-john-1/01/" });
  assert.deepEqual(find("Psalm 1"), { title: "Psalms 1", url: "/books/19-psalms/001/" });
  assert.deepEqual(find("Song of Solomon 1:2"), { title: "Song of Songs 1:2", url: "/books/22-song-of-songs/01/#1:2" });
  assert.deepEqual(find("jude"), { title: "Jude", url: "/books/65-jude/" });
  assert.equal(find("jude 1").title, "Jude 1");
  for (const query of ["John 4", "John 3:99", "jo 1", "grace", "john the baptist", "", "3:16"]) {
    assert.equal(find(query), null, query);
  }
});

test("the text search drops filler words but keeps a search made only of them", () => {
  assert.deepEqual(searchWords("What does the Bible say about slavery?"), ["slavery"]);
  assert.deepEqual(searchWords("who am I"), ["who", "am", "i"]);
  assert.deepEqual(searchWords('"love your enemies"'), ['"love your enemies"']);
});

test("a chapter result points to its best matching verse, without the verse number", () => {
  const page = {
    url: "/books/41-mark/02/", meta: { title: "Mark 2" },
    content: "Healing. 1 Now after days, 2 So many gathered many",
    anchors: [
      { id: "healing", location: 0 }, { id: "2:1", location: 1 },
      { id: "2:1-2", location: 2 }, { id: "2:2", location: 5 },
    ],
    locations: [2, 7, 9],
  };
  const result = bestVerse(page);
  assert.equal(result.title, "Mark 2:2");
  assert.equal(result.url, "/books/41-mark/02/#2:2");
  assert.deepEqual(result.text.map(({ word, isMatch }) => isMatch ? `[${word}]` : word),
    ["So", "[many]", "gathered", "[many]"]);
  const joined = bestVerse({ ...page, content: page.content.replace("1 Now", "1Now x"), locations: [1] });
  assert.deepEqual(joined.text[0], { word: "Now", isMatch: true });
  assert.deepEqual(bestVerse({ ...page, locations: [] }), { title: "Mark 2", url: page.url, text: [] });
});

test("search data lists each topic's key verses first and each book's chapters", () => {
  const book = { title: "Mark", tag: "mark", folder: "41-mark", order: 41 };
  const chapter = {
    url: "/books/41-mark/02/", data: { title: "02", layout: "chapter.njk" }, fileSlug: "02",
    rawInput: '<a name="2:1">2:1</a> One <a name="2:2">2:2</a> Two <a name="3:9">3:9</a>',
  };
  const collections = { mark: [{ url: "/books/41-mark/", data: { title: "Mark", layout: "book.njk" }, rawInput: "" }, chapter] };
  assert.deepEqual(searchBooks([book], collections), [{ title: "Mark", url: "/books/41-mark/", chapters: [["02/", 2]] }]);
  const [topic] = searchTopics([{ url: "/topics/x/", inputPath: "x.md", data: { title: "X", keywords: "a, b", verses: [
    { all_verses: [{ ref: "Mark 2:1", note: "first" }, { ref: "Mark 2:2", note: "again" }] },
    { key_verses: [{ ref: "Mark 2:2", note: "" }] },
  ] } }], [book], collections);
  assert.deepEqual(topic, {
    title: "X", url: "/topics/x/", keywords: ["a", "b"], keyCount: 1,
    verses: [["Mark 2:2", "/books/41-mark/02/#2:2", "again"], ["Mark 2:1", "/books/41-mark/02/#2:1", "first"]],
  });
});
