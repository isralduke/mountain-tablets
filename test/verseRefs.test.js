const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const matter = require("gray-matter");
const {
  resolveVerseRef,
  resolveVerseRefToFile,
  normalizeVerseEntry,
  groupVerses,
  flattenVerseGroups,
  flattenVerseReferences,
} = require("../lib/verseRefs.js");
const getBooks = require("../_input/_data/books.js");
const { enrichVerses, updateTopicFile } = require("../scripts/sync-topic-source-links.js");

test("both reference resolvers match book titles regardless of case and surrounding whitespace", () => {
  const book = { title: " 1 Peter ", tag: "peter-1", folder: "60-peter-1" };
  const books = [{}, book];
  const booksDir = path.resolve(__dirname, "../_input/books");
  const chapter = {
    url: "/books/60-peter-1/03/",
    data: { title: "03", layout: "chapter.njk" },
  };
  const ref = "  1 pEtEr 3:15  ";
  const pageResult = resolveVerseRef(ref, books, tag => {
    assert.equal(tag, book.tag);
    return [chapter];
  });
  const fileResult = resolveVerseRefToFile(ref, books, booksDir);

  assert.strictEqual(pageResult.book, book);
  assert.strictEqual(fileResult.book, book);
  assert.equal(pageResult.url, "/books/60-peter-1/03/#3:15");
  assert.equal(fileResult.filePath, path.join(booksDir, "60-peter-1", "03.md"));
  assert.equal(fileResult.fragment, "3:15");
});

test("both reference resolvers preserve the same unknown-book error", () => {
  const ref = "Unknown 3:15";
  const expected = new Error('Unknown book "Unknown" in reference "Unknown 3:15"');
  assert.throws(() => resolveVerseRef(ref, [], () => []), expected);
  assert.throws(() => resolveVerseRefToFile(ref, [], ""), expected);
});

test("ordinary entries retain their existing normalized shape", () => {
  assert.deepEqual(normalizeVerseEntry("Matthew 8:4"), {
    ref: "Matthew 8:4",
    note: undefined,
  });
  assert.deepEqual(normalizeVerseEntry({
    ref: "Matthew 8:4", note: "A note", file: "stale", fragment: "stale",
  }), { ref: "Matthew 8:4", note: "A note" });
});

test("normalization retains directed targets without trusting generated fields", () => {
  const entry = {
    ref: "Matthew 8:4",
    note: "Moses' command",
    targets: [
      { ref: "Leviticus 14:4-8", file: "stale", fragment: "stale" },
      { ref: "Isaiah 6:9" },
    ],
  };
  assert.deepEqual(normalizeVerseEntry(entry), {
    ref: entry.ref,
    note: entry.note,
    targets: [{ ref: "Leviticus 14:4-8" }, { ref: "Isaiah 6:9" }],
  });
});

test("malformed targets fail explicitly instead of being silently discarded", () => {
  for (const targets of [
    null,
    { ref: "Isaiah 6:9" },
    ["Isaiah 6:9"],
    [{ ref: 6 }],
    [{ ref: "Isaiah 6:9", targets: [] }],
  ]) {
    assert.throws(() => normalizeVerseEntry({ ref: "Matthew 8:4", targets }), /Invalid verse target/);
  }
});

test("named groups preserve order, empty groups, shorthand, and directed relationships", () => {
  const entry = {
    ref: "Matthew 8:4",
    targets: [{ ref: "Leviticus 14:4-8" }, { ref: "Isaiah 6:9" }],
  };
  const verses = [
    { key_verses: [] },
    { "Custom group": [entry, "Luke 5:12-16"] },
    { all_verses: [{ ref: "Matthew 8:4", targets: [] }] },
  ];
  assert.deepEqual(groupVerses(verses), [
    { group: "key_verses", refs: [] },
    { group: "Custom group", refs: [entry, "Luke 5:12-16"] },
    { group: "all_verses", refs: [{ ref: "Matthew 8:4", targets: [] }] },
  ]);
  assert.deepEqual(flattenVerseGroups(verses)[0].targets, entry.targets);
  assert.deepEqual(flattenVerseReferences(verses), [
    { ref: "Matthew 8:4" },
    { ref: "Leviticus 14:4-8" },
    { ref: "Isaiah 6:9" },
    { ref: "Luke 5:12-16" },
    { ref: "Matthew 8:4" },
  ]);
  assert.deepEqual(groupVerses([]), []);
  assert.deepEqual(groupVerses(undefined), []);
});

test("unsupported and malformed grouping formats fail with source context", () => {
  for (const verses of [
    { all_verses: ["Matthew 4:4"] },
    ["Matthew 4:4"],
    [{ ref: "Matthew 4:4" }],
    [{ all_verses: [] }, "Matthew 4:4"],
    [{ key_verses: [], all_verses: [] }],
    [{ all_verses: null }],
    [{ all_verses: "Matthew 4:4" }],
    [{ all_verses: { ref: "Matthew 4:4" } }],
    [{ "": [] }],
    [null],
    [[]],
    null,
    false,
  ]) {
    assert.throws(() => flattenVerseReferences(verses, "example.md"),
      /Invalid verses.*example\.md:.*(?:list of named groups|each named group must contain a list)/);
    assert.throws(() => enrichVerses(verses, getBooks()), /Invalid verses/);
  }
});

test("enrichment preserves valid targets of unresolved referrers and warns for invalid targets", t => {
  const warnings = t.mock.method(console, "warn", () => {});
  const enriched = enrichVerses([{ all_verses: [{
    ref: "Luke 19",
    note: "Keep this explanation",
    file: "stale",
    fragment: "stale",
    targets: [
      { ref: "Jeremiah 7:11", file: "stale", fragment: "stale" },
      { ref: "Psalm 110:1", file: "stale", fragment: "stale" },
    ],
  }] }], getBooks());
  assert.deepEqual(enriched, [{ all_verses: [{
    ref: "Luke 19",
    note: "Keep this explanation",
    targets: [
      { ref: "Jeremiah 7:11", file: "24-jeremiah/07", fragment: "7:11" },
      { ref: "Psalm 110:1" },
    ],
  }] }]);
  assert.equal(warnings.mock.callCount(), 2);
  assert.match(warnings.mock.calls[0].arguments[0], /Luke 19/);
  assert.match(warnings.mock.calls[1].arguments[0], /Psalm 110:1/);
});

test("source synchronization preserves targets, content, grouping, and idempotence", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-targets-"));
  const file = path.join(dir, "topic.md");
  t.after(() => {
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  const body = "\n## TODO\n\nKeep this body exactly.\n";
  fs.writeFileSync(file, "---\ntitle: Example\nverses:\n  - all_verses:\n      - ref: Matthew 8:4\n        targets:\n          - ref: Leviticus 14:4-8\nother: preserved\n---\n" + body);
  const original = matter(fs.readFileSync(file, "utf8")).data;
  assert.equal(updateTopicFile(file, original.verses, getBooks()), true);
  const updated = matter(fs.readFileSync(file, "utf8"));
  assert.equal(updated.content, body);
  assert.equal(updated.data.other, "preserved");
  assert.deepEqual(updated.data.verses, [{
    all_verses: [{
      ref: "Matthew 8:4",
      note: "",
      file: "40-matthew/08",
      fragment: "8:4",
      targets: [{ ref: "Leviticus 14:4-8", file: "03-leviticus/14", fragment: "14:4" }],
    }],
  }]);
  assert.equal(updateTopicFile(file, updated.data.verses, getBooks()), false);
});

test("source synchronization accepts LF, CRLF, and frontmatter ending at EOF without changing bodies", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-frontmatter-"));
  const file = path.join(dir, "topic.md");
  const books = getBooks();
  try {
    for (const newline of ["\n", "\r\n"]) {
      for (const body of [null, "", `${newline}Keep this body.${newline}---${newline}`]) {
        const ending = body === null ? "" : newline;
        const raw = ["---", "title: Example", "verses:", "  - all_verses:", "      - Genesis 1:1", "---"].join(newline)
          + ending + (body ?? "");
        fs.writeFileSync(file, raw);
        assert.equal(updateTopicFile(file, matter(raw).data.verses, books), true);
        const updated = fs.readFileSync(file, "utf8");
        const boundary = updated.indexOf("\n---", 4) + 4;
        assert.equal(updated.slice(boundary), ending ? "\n" + body : "");
        assert.equal(matter(updated).data.verses[0].all_verses[0].file, "01-genesis/01");
        assert.equal(matter(updated).data.verses[0].all_verses[0].fragment, "1:1");
        assert.equal(updateTopicFile(file, matter(updated).data.verses, books), false);
      }
    }
  } finally {
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
});

test("source synchronization rejects unprocessable topic frontmatter without modifying it", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-invalid-frontmatter-"));
  const file = path.join(dir, "topic.md");
  t.after(() => {
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  for (const raw of [
    "No frontmatter here.\n",
    "---\ntitle: Example\nverses:\n  - Genesis 1:1\n",
    "---\ntitle: Example\nverses: [Genesis 1:1]\n---\n",
  ]) {
    fs.writeFileSync(file, raw);
    assert.throws(() => updateTopicFile(file, ["Genesis 1:1"], getBooks()), /frontmatter|verses block/);
    assert.equal(fs.readFileSync(file, "utf8"), raw);
  }
});

test("sync CLI handles EOF frontmatter and reports malformed files without removing chapter backlinks", t => {
  const { spawnSync } = require("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-sync-failure-"));
  const directories = [
    "scripts", "lib", "_input", "_input/_data", "_input/topics",
    "_input/books", "_input/books/01-genesis",
  ];
  for (const name of directories) fs.mkdirSync(path.join(dir, name));
  const copies = [
    "scripts/sync-topic-source-links.js", "lib/verseRefs.js", "_input/_data/books.js", "package.json",
  ];
  const topic = path.join(dir, "_input/topics/example.md");
  const chapter = path.join(dir, "_input/books/01-genesis/01.md");
  const secondChapter = path.join(dir, "_input/books/01-genesis/02.md");
  const index = path.join(dir, "_input/books/01-genesis/index.md");
  t.after(() => {
    for (const file of [...copies.map(name => path.join(dir, name)), topic, chapter, secondChapter, index]) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    for (const name of [...directories].reverse()) fs.rmdirSync(path.join(dir, name));
    fs.rmdirSync(dir);
  });
  for (const name of copies) fs.copyFileSync(path.resolve(__dirname, "..", name), path.join(dir, name));
  fs.writeFileSync(index, "---\ntitle: Genesis\norder: 1\n---\n");
  const env = { ...process.env, NODE_PATH: path.resolve(__dirname, "../node_modules") };
  const run = (...args) => spawnSync(process.execPath, [path.join(dir, copies[0]), ...args], {
    encoding: "utf8",
    env,
  });
  function checkWithoutWrites(expectedStatus) {
    const files = [topic, chapter, secondChapter, index].filter(file => fs.existsSync(file));
    const before = files.map(file => ({
      file, content: fs.readFileSync(file), mtime: fs.statSync(file).mtimeMs,
    }));
    const result = run("--check");
    assert.equal(result.status, expectedStatus, result.stdout + result.stderr);
    for (const { file, content, mtime } of before) {
      assert.deepEqual(fs.readFileSync(file), content, file);
      assert.equal(fs.statSync(file).mtimeMs, mtime, file);
    }
    return result;
  }

  const validChapter = "---\ntitle: 01\ntopics:\n  - example 1:1\n---\nKeep this chapter.\n";
  for (const malformed of ["topic", "chapter"]) {
    fs.writeFileSync(topic, malformed === "topic"
      ? "---\ntitle: Example\nverses:\n  - Genesis 1:1\n"
      : "---\ntitle: Example\nverses: []\n---\n");
    const originalChapter = malformed === "chapter" ? "Missing frontmatter.\n" : validChapter;
    fs.writeFileSync(chapter, originalChapter);
    const result = run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Missing or malformed frontmatter/);
    assert.match(result.stderr, /Synchronization failed/);
    assert.doesNotMatch(result.stdout, /already up to date/);
    assert.equal(fs.readFileSync(chapter, "utf8"), originalChapter);
    if (malformed === "topic") assert.match(result.stderr, /chapter links were not updated/);
    const checked = checkWithoutWrites(1);
    assert.match(checked.stderr, /Missing or malformed frontmatter/);
    assert.doesNotMatch(checked.stdout, /already up to date/);
  }

  for (const verses of [
    "verses:\n  all_verses:\n    - Genesis 1:1",
    "verses:\n  - Genesis 1:1",
    "verses:\n  - all_verses:\n",
  ]) {
    const raw = `---\ntitle: Example\n${verses}\n---\n`;
    fs.writeFileSync(topic, raw);
    fs.writeFileSync(chapter, validChapter);
    const result = run();
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Invalid verses.*example\.md/);
    assert.match(result.stderr, /chapter links were not updated/);
    assert.doesNotMatch(result.stdout, /already up to date/);
    assert.equal(fs.readFileSync(topic, "utf8"), raw);
    assert.equal(fs.readFileSync(chapter, "utf8"), validChapter);
  }

  fs.writeFileSync(topic, "---\ntitle: Example\nverses:\n  - all_verses:\n      - Genesis 1:1\n---");
  fs.writeFileSync(chapter, "---\ntitle: 01\n---");
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const updatedTopic = fs.readFileSync(topic, "utf8");
  const updatedChapter = fs.readFileSync(chapter, "utf8");
  assert.equal(matter(updatedTopic).data.verses[0].all_verses[0].file, "01-genesis/01");
  assert.deepEqual(matter(updatedChapter).data.topics, ["example 1:1"]);
  assert(updatedTopic.endsWith("---"));
  assert(updatedChapter.endsWith("---"));
  const repeated = run();
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.match(repeated.stdout, /All topic\/chapter links already up to date/);
  assert.equal(fs.readFileSync(topic, "utf8"), updatedTopic);
  assert.equal(fs.readFileSync(chapter, "utf8"), updatedChapter);
  assert.match(checkWithoutWrites(0).stdout, /All topic\/chapter links already up to date/);

  fs.writeFileSync(secondChapter, "---\ntitle: 02\ntopics:\n  - obsolete-topic 2:1\n---\nSecond chapter body.\n");
  const staleTopic = updatedTopic.replace("ref: Genesis 1:1", "ref: Genesis 1:2")
    .replace("fragment: '1:1'", "fragment: '1:1'\n        targets:\n          - ref: Genesis 2:1\n            file: stale\n            fragment: '9:9'");
  fs.writeFileSync(topic, staleTopic);
  const stale = checkWithoutWrites(1);
  for (const file of ["example.md", "01.md", "02.md"]) {
    assert(stale.stdout.includes(file), stale.stdout);
  }
  assert.match(stale.stderr, /3 file\(s\) need synchronization.*npm run topics:sync-links/);
  assert.doesNotMatch(stale.stdout, /already up to date/);

  const blockedBuild = spawnSync("npm", ["run", "build", "--", "--quiet"], {
    cwd: dir, env, encoding: "utf8",
  });
  assert.equal(blockedBuild.status, 1, blockedBuild.stdout + blockedBuild.stderr);
  assert.match(blockedBuild.stdout, /> geistbuch@[\d.]+ prebuild/);
  assert.match(blockedBuild.stderr, /need synchronization/);
  assert.doesNotMatch(blockedBuild.stdout, /\n> eleventy(?: |$)/);
  assert.equal(fs.readFileSync(topic, "utf8"), staleTopic);
  assert.equal(run().status, 0);
  assert.match(checkWithoutWrites(0).stdout, /already up to date/);
  assert.deepEqual(matter(fs.readFileSync(chapter, "utf8")).data.topics, ["example 1:2"]);
  assert.deepEqual(matter(fs.readFileSync(secondChapter, "utf8")).data.topics, ["example 2:1"]);

  fs.writeFileSync(chapter, updatedChapter);
  const backlinksOnly = checkWithoutWrites(1);
  assert.doesNotMatch(backlinksOnly.stdout, /example\.md/);
  assert.match(backlinksOnly.stderr, /1 file\(s\) need synchronization/);
  assert.equal(run().status, 0);

  for (const file of [topic, chapter, secondChapter]) {
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/\n/g, "\r\n"));
  }
  assert.match(checkWithoutWrites(0).stdout, /already up to date/);

  const unsupported = run("--chek");
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stderr, /Usage:/);
  assert.match(checkWithoutWrites(0).stdout, /already up to date/);
});

test("chapter indexing includes both endpoints independently and preserves ordinary membership", t => {
  const warnings = t.mock.method(console, "warn", () => {});
  const { getChapterTopicsByUrl } = require("../lib/chapterTopics.js");
  const topic = {
    inputPath: "./_input/topics/example.md",
    url: "/topics/example/",
    data: {
      title: "Example",
      layout: "topic.njk",
      verses: [{ all_verses: [
        { ref: "Luke 19", targets: [{ ref: "Jeremiah 7:11" }] },
        { ref: "Matthew 8:4", targets: [{ ref: "Psalm 110:1" }] },
        { ref: "Matthew 8:5", targets: [{ ref: "Matthew 8:4" }] },
        "Leviticus 14:3",
      ] }],
    },
  };
  const pages = {
    topic: [
      { data: { layout: "topics.njk" } },
      topic,
      {
        inputPath: "./_input/topics/second.md",
        url: "/topics/second/",
        data: { title: "Second", verses: [{ all_verses: ["Matthew 8:4"] }] },
      },
    ],
    jeremiah: [{ url: "/books/24-jeremiah/07/", data: { title: "07", layout: "chapter.njk" } }],
    matthew: [{ url: "/books/40-matthew/08/", data: { title: "08", layout: "chapter.njk" } }],
    leviticus: [{ url: "/books/03-leviticus/14/", data: { title: "14", layout: "chapter.njk" } }],
  };
  const index = getChapterTopicsByUrl(getBooks(), pages);
  assert.deepEqual(Object.keys(index).sort(), [
    "/books/03-leviticus/14/",
    "/books/24-jeremiah/07/",
    "/books/40-matthew/08/",
  ]);
  assert.deepEqual(index["/books/24-jeremiah/07/"], [{
    topicTitle: "Example",
    topicUrl: topic.url,
    verses: [{ start: 11, end: 11 }],
  }]);
  assert.deepEqual(index["/books/40-matthew/08/"][0].verses, [{ start: 4, end: 4 }, { start: 5, end: 5 }]);
  assert.equal(index["/books/40-matthew/08/"][0].topicUrl, topic.url);
  assert.deepEqual(index["/books/40-matthew/08/"].map(item => item.topicUrl), [
    topic.url, "/topics/second/",
  ]);
  assert.strictEqual(getChapterTopicsByUrl(getBooks(), pages), index);
  assert.equal(warnings.mock.callCount(), 2);
  assert.match(warnings.mock.calls[0].arguments[0], /example\.md.*Luke 19/);
  const nextBuild = { ...pages, topic: [] };
  assert.deepEqual(getChapterTopicsByUrl(getBooks(), nextBuild), {});
});

test("chapter navigation places the book index at zero and chapters at their file numbers", async t => {
  const nunjucks = require("nunjucks");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  require("../.eleventy.js")({
    addDataExtension() {},
    addFilter(name, callback) {
      environment.addFilter(name, name === "findIndex" ? (pages, url) => {
        assert.equal(pages[0].data.layout, "book.njk");
        for (const [position, chapter] of pages.entries()) {
          if (position > 0) assert.equal(Number(chapter.fileSlug), position);
        }
        return callback(pages, url);
      } : callback);
    },
    addPassthroughCopy() {},
    on() {},
  });

  const booksData = require("../_input/_data/books.js");
  const books = typeof booksData === "function" ? await booksData() : booksData;

  function navigation(folder, chapter) {
    const dir = path.resolve(__dirname, "../_input/books", folder);
    const metadata = JSON.parse(fs.readFileSync(path.join(dir, `${folder}.json`), "utf8"));
    const base = `/books/${folder}/`;
    const index = {
      url: base,
      data: matter(fs.readFileSync(path.join(dir, "index.md"), "utf8")).data,
    };
    const chapters = fs.readdirSync(dir)
      .filter(file => /^\d+\.md$/.test(file))
      .sort((a, b) => parseInt(b, 10) - parseInt(a, 10))
      .map(file => ({
        fileSlug: file.slice(0, -3),
        url: `${base}${file.slice(0, -3)}/`,
        data: {
          ...metadata,
          ...matter(fs.readFileSync(path.join(dir, file), "utf8")).data,
        },
      }));
    const html = environment.render("chapter-navigation.njk", {
      books,
      tags: [metadata.tags],
      collections: { [metadata.tags]: [...chapters, index] },
      page: { url: `${base}${chapter}/` },
    });
    if (chapters.some(item => item.url === `${base}${chapter}/`)) {
      assert.match(html, /class="steps chapter-navigation"/);
    } else {
      assert.doesNotMatch(html, /class="steps chapter-navigation"/);
    }
    return [...html.matchAll(/<a\s+([^>]+)>([\s\S]*?)<\/a>/g)].map(([, attrs, content]) => ({
      href: attrs.match(/href="([^"]+)"/)?.[1],
      rel: attrs.match(/rel="([^"]+)"/)?.[1],
      label: content.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
    }));
  }

  await t.test("first chapter links back to its book index and forward to chapter 2", () => {
    assert.deepEqual(navigation("01-genesis", "01"), [
      { href: "/books/01-genesis/", rel: "prev", label: "\u2190 Genesis index" },
      { href: "/books/01-genesis/02/", rel: "next", label: "Chapter 2 \u2192" },
    ]);
  });

  await t.test("last chapter leads on to the next book's index", () => {
    assert.deepEqual(navigation("01-genesis", "50"), [
      { href: "/books/01-genesis/49/", rel: "prev", label: "\u2190 Chapter 49" },
      { href: "/books/02-exodus/", rel: "next", label: "Exodus \u2192" },
    ]);
    // From the Tanakh into the New Testament.
    assert.equal(navigation("39-malachi", "04")[1].label, "Matthew \u2192");
  });

  await t.test("the Bible's last chapter has only a previous-chapter link", () => {
    assert.deepEqual(navigation("66-revelation", "22"), [
      { href: "/books/66-revelation/21/", rel: "prev", label: "\u2190 Chapter 21" },
    ]);
  });

  await t.test("numeric book titles are excluded before sorting chapters", () => {
    assert.deepEqual(navigation("09-samuel-1", "01"), [
      { href: "/books/09-samuel-1/", rel: "prev", label: "\u2190 1 Samuel index" },
      { href: "/books/09-samuel-1/02/", rel: "next", label: "Chapter 2 \u2192" },
    ]);
    assert.deepEqual(navigation("09-samuel-1", "02"), [
      { href: "/books/09-samuel-1/01/", rel: "prev", label: "\u2190 Chapter 1" },
      { href: "/books/09-samuel-1/03/", rel: "next", label: "Chapter 3 \u2192" },
    ]);
  });

  await t.test("three-digit chapter filenames drop their zero padding in link labels", () => {
    assert.deepEqual(navigation("19-psalms", "002"), [
      { href: "/books/19-psalms/001/", rel: "prev", label: "\u2190 Chapter 1" },
      { href: "/books/19-psalms/003/", rel: "next", label: "Chapter 3 \u2192" },
    ]);
  });

  await t.test("a current page missing from the collection has no navigation", () => {
    assert.deepEqual(navigation("01-genesis", "missing"), []);
  });

  await t.test("single-chapter books link to their own index and the next book's", () => {
    for (const [folder, title, nextFolder, nextTitle] of [
      ["31-obadiah", "Obadiah", "32-jonah", "Jonah"],
      ["57-philemon", "Philemon", "58-hebrews", "Hebrews"],
      ["63-john-2", "2 John", "64-john-3", "3 John"],
      ["64-john-3", "3 John", "65-jude", "Jude"],
      ["65-jude", "Jude", "66-revelation", "Revelation"],
    ]) {
      assert.deepEqual(navigation(folder, "01"), [
        { href: `/books/${folder}/`, rel: "prev", label: `\u2190 ${title} index` },
        { href: `/books/${nextFolder}/`, rel: "next", label: `${nextTitle} \u2192` },
      ], title);
    }
  });
});

test("YAML and YML global data files are available to templates", async t => {
  const { default: Eleventy } = await import("@11ty/eleventy");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-yaml-data-"));
  const dataDir = path.join(dir, "_data");
  fs.mkdirSync(dataDir);
  const yamlFile = path.join(dataDir, "info.yaml");
  const ymlFile = path.join(dataDir, "more.yml");
  const template = path.join(dir, "index.njk");
  t.after(() => {
    for (const file of [yamlFile, ymlFile, template]) fs.unlinkSync(file);
    fs.rmdirSync(dataDir);
    fs.rmdirSync(dir);
  });
  fs.writeFileSync(yamlFile, "section:\n  title: Topics in this chapter\nenabled: true\n");
  fs.writeFileSync(ymlFile, "items:\n  - first\n  - second\n");
  fs.writeFileSync(template, "{{ info.section.title }}|{{ info.enabled }}|{{ more.items | join(',') }}");
  const eleventy = new Eleventy(dir, path.join(dir, "_output"), {
    source: "cli",
    configPath: path.resolve(__dirname, "../.eleventy.js"),
    quietMode: true,
  });
  const pages = await eleventy.toJSON();
  assert.equal(pages.length, 1);
  assert.equal(pages[0].content, "Topics in this chapter|true|first,second");
});
