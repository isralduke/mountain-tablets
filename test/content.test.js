const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const matter = require("gray-matter");
const getBooks = require("../_input/_data/books.js");
const { validateSourceRecords } = require("../lib/sourceSchema.js");

const booksDir = path.resolve(__dirname, "../_input/books");
const expectedChapterCounts = [
  50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22,
  25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8,
  66, 52, 5, 48, 12, 14, 3, 9, 1, 4, 7,
  3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28,
  16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4,
  3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22,
];

test("source files follow the canonical schema and resource references resolve", () => {
  const input = path.resolve(__dirname, "../_input");
  const records = [];
  function add(relative, kind) {
    const source = path.join(input, relative);
    const raw = fs.readFileSync(source, "utf8");
    if (source.endsWith(".md")) {
      assert.match(raw, /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, `${source}: expected YAML frontmatter`);
    }
    let data;
    assert.doesNotThrow(() => {
      data = source.endsWith(".json") ? JSON.parse(raw) : matter(raw).data;
    }, `${source}: expected valid ${source.endsWith(".json") ? "JSON" : "YAML frontmatter"}`);
    records.push({ source, kind, data });
  }
  add("index.md", "home");
  add("topics/topics.json", "topicDirectory");
  for (const file of fs.readdirSync(path.join(input, "topics")).filter(file => file.endsWith(".md"))) {
    add(`topics/${file}`, file === "index.md" ? "topicsIndex" : "topic");
  }
  for (const file of fs.readdirSync(path.join(input, "resources")).filter(file => file.endsWith(".md"))) {
    add(`resources/${file}`, "resource");
  }
  for (const directory of fs.readdirSync(booksDir, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const folder = directory.name;
    add(`books/${folder}/${folder}.json`, "bookDirectory");
    for (const file of fs.readdirSync(path.join(booksDir, folder)).filter(file => file.endsWith(".md"))) {
      add(`books/${folder}/${file}`, file === "index.md" ? "bookIndex" : "chapter");
    }
  }
  validateSourceRecords(records);
  for (const { source, data } of records) {
    if (data.image) assert(fs.existsSync(path.join(input, data.image)), `${source}: missing ${data.image}`);
  }
});

test("book metadata has consistent canonical order, tags, and layouts", () => {
  const books = getBooks();
  assert.equal(books.length, expectedChapterCounts.length, "Expected 66 books");
  for (const [index, book] of books.entries()) {
    const order = index + 1;
    const folder = book.folder.match(/^(\d{2})-(.+)$/);
    assert(folder, `${book.folder}: expected a numbered book folder`);
    assert.equal(Number(folder[1]), order, `${book.folder}: folder order`);

    const dir = path.join(booksDir, book.folder);
    const metadata = JSON.parse(fs.readFileSync(path.join(dir, `${book.folder}.json`), "utf8"));
    const indexData = matter(fs.readFileSync(path.join(dir, "index.md"), "utf8")).data;
    assert.equal(metadata.tags, folder[2], `${book.folder}: collection tag`);
    assert.equal(metadata.order, order, `${book.folder}: directory order`);
    assert.equal(metadata.layout, "chapter.njk", `${book.folder}: chapter layout`);
    assert.equal(indexData.order, order, `${book.folder}: index order`);
    assert.equal(indexData.layout, "book.njk", `${book.folder}: index layout`);
    assert.equal(typeof indexData.title, "string", `${book.folder}: book title type`);
    assert(indexData.title.trim(), `${book.folder}: book title is empty`);
  }
});

test("chapter filenames, titles, counts, and final newlines match the content schema", () => {
  const books = getBooks();
  assert.equal(books.length, expectedChapterCounts.length, "Expected 66 books");
  for (const [index, book] of books.entries()) {
    const dir = path.join(booksDir, book.folder);
    const files = fs.readdirSync(dir)
      .filter(file => file.endsWith(".md") && file !== "index.md");
    for (const file of files) {
      assert.match(file, /^\d+\.md$/, `${book.folder}/${file}: nonnumeric chapter filename`);
    }
    files.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    assert.equal(files.length, expectedChapterCounts[index], `${book.folder}: chapter count`);
    for (const [chapterIndex, file] of files.entries()) {
      const label = `${book.folder}/${file}`;
      const chapter = chapterIndex + 1;
      assert.equal(parseInt(file, 10), chapter, `${label}: chapter filename order`);
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const { data } = matter(raw);
      assert.equal(Number(data.title), chapter, `${label}: title must match filename`);
      assert.equal(Object.hasOwn(data, "parent"), false, `${label}: book identity comes from shared data`);
      assert.match(raw, /[^\r\n]\r?\n$/, `${label}: expected exactly one final newline`);
    }
  }
});
