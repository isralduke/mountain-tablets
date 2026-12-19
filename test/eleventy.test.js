const assert = require("node:assert/strict");
const test = require("node:test");
const configureEleventy = require("../.eleventy.js");

test("book pages count and link only chapters, with or without a book index", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const layout = matter(fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/book.njk"), "utf8")).content;
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  const chapters = [
    { url: "/book/02/", data: { layout: "chapter.njk", title: "02" } },
    { url: "/book/01/", data: { layout: "chapter.njk", title: "01" } },
  ];
  const index = { url: "/book/", data: { layout: "book.njk", title: "1 Samuel" } };
  for (const pages of [chapters, [...chapters, index]]) {
    const html = environment.renderString(layout, {
      tags: ["book"], collections: { book: pages },
    });
    assert.match(html, /<h2>2 Chapters<\/h2>/);
    const chapterList = html.match(/<nav class="chapter-list"[\s\S]*?<\/nav>/)[0];
    assert.deepEqual([...chapterList.matchAll(/<a href="([^"]+)">\s*([^<]+?)\s*<\/a>/g)]
      .map(([, href, title]) => ({ href, title })), [
      { href: "/book/01/", title: "1" },
      { href: "/book/02/", title: "2" },
    ]);
  }
});

test("topic breadcrumbs link to Topics without duplicating the topics index", () => {
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  for (const [layout, url, title, expected] of [
    ["topic.njk", "/topics/example/", "Example", ["/", "/topics/"]],
    ["topics.njk", "/topics/", "Topics", ["/"]],
    ["home.njk", "/", "Mountain Tablets", []],
  ]) {
    const html = environment.render("breadcrumbs.njk", { layout, page: { url }, title });
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]), expected);
    if (url !== "/") {
      assert.match(html, /aria-current="page"/);
      assert(html.includes(title));
    }
  }
});

test("the topics index lists alphabetical groups before numbered topics", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const layout = matter(fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/topics.njk"), "utf8")).content;
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  const html = environment.renderString(layout, {
    content: "",
    collections: {
      topic: ["10 Examples", "Zulu", "2 Examples", "Alpha"].map(title => ({
        url: `/topics/${title}/`, data: { layout: "topic.njk", title },
      })),
    },
  });
  assert.deepEqual([...html.matchAll(/href="#letter-([^"]+)"/g)].map(match => match[1]),
    ["a", "z", "num"]);
  assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(match => match[1]),
    ["A", "Z", "#"]);
  assert(html.indexOf(">2 Examples</a>") < html.indexOf(">10 Examples</a>"));
});

test("book and chapter layouts retain navigation without a chapter picker", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  const index = { url: "/books/19-psalms/", data: { layout: "book.njk", title: "Psalms" } };
  const chapters = ["010", "002", "001"].map(fileSlug => ({
    url: `${index.url}${fileSlug}/`, fileSlug,
    data: { layout: "chapter.njk", title: Number(fileSlug) },
  }));
  for (const layout of ["book", "chapter"]) {
    const template = matter(fs.readFileSync(
      path.resolve(__dirname, `../_input/_layouts/${layout}.njk`), "utf8"
    )).content;
    for (const current of layout === "book" ? [index] : chapters) {
      const html = environment.renderString(template, {
        tags: ["psalms"],
        chapterBook: layout === "chapter" ? { tag: "psalms" } : null,
        collections: { psalms: [chapters[0], index, ...chapters.slice(1)] },
        page: { url: current.url },
        content: "",
      });
      assert.doesNotMatch(html, /chapter-picker|Choose a chapter|page-tools/);
      assert.match(html, layout === "book"
        ? /<nav class="chapter-list"/
        : /<nav class="navigation chapter-navigation"/);
    }
  }
});

test("the homepage identifies book indexes by layout rather than filename or path", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const layout = matter(fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/home.njk"), "utf8")).content;
  const environment = new nunjucks.Environment();
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  const html = environment.renderString(layout, {
    collections: { all: [
      {
        inputPath: "./elsewhere/matthew.md", url: "/books/matthew/",
        data: { layout: "book.njk", title: "Matthew", order: 40 },
      },
      {
        inputPath: "./_input/books/example/index.md", url: "/not-a-book/",
        data: { layout: "chapter.njk", title: "Not a book index", order: 2 },
      },
      {
        inputPath: "./elsewhere/genesis.md", url: "/books/genesis/",
        data: { layout: "book.njk", title: "Genesis", order: 1 },
      },
    ] },
  });
  assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(match => match[1]),
    ["Old Testament", "New Testament", "Topics"]);
  assert.doesNotMatch(html, /<h3\b|<h2 class="visually-hidden">/);
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
    .map(([, href, title]) => ({ href, title })), [
    { href: "/books/genesis/", title: "Genesis" },
    { href: "/books/matthew/", title: "Matthew" },
    { href: "/topics/", title: "Browse all 0 topics" },
  ]);
  const topicsHtml = environment.renderString(layout, {
    collections: {
      all: [],
      topic: [
        { url: "/topics/", data: { layout: "topics.njk", title: "Topics" } },
        { url: "/topics/alpha/", data: { layout: "topic.njk", title: "Alpha" } },
        { url: "/topics/beta/", data: { layout: "topic.njk", title: "Beta" } },
      ],
    },
  });
  assert.match(topicsHtml, /<a href="\/topics\/">Browse all 2 topics<\/a>/);
});

test("homepage topic sampling selects seven distinct topics and sorts them alphabetically", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const script = fs.readFileSync(path.resolve(__dirname, "../_input/js/home-topics.js"), "utf8");
  const options = ["Zulu", "Echo", "Delta", "Bravo", "Charlie", "Alpha", "Hotel", "Golf", "Foxtrot"]
    .map(textContent => ({ textContent }));
  function sample(items, random) {
    let selected;
    vm.runInNewContext(script, {
      Math: { ...Math, min: Math.min, floor: Math.floor, random: () => random },
      document: {
        querySelector(selector) {
          return selector === "#home-topic-options"
            ? { content: { children: items } }
            : { replaceChildren(...children) { selected = children.map(item => item.textContent); } };
        },
      },
    });
    return selected;
  }
  const first = sample(options, 0);
  const second = sample(options, 0.999);
  assert.equal(first.length, 7);
  assert.equal(new Set(first).size, 7);
  assert.deepEqual(first, [...first].sort((a, b) => a.localeCompare(b, "en", { numeric: true })));
  assert.notDeepEqual(second, first);
  assert.deepEqual(sample(options.slice(0, 2), 0), ["Echo", "Zulu"]);
  assert.deepEqual(sample([], 0), []);
});

test("page titles include the site name without duplicating the homepage title", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const layout = fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/_base.njk"), "utf8");
  const titleTemplate = layout.match(/<title>[\s\S]*?<\/title>/)[0];
  const site = { title: "Mountain Tablets" };

  for (const [data, expected] of [
    [{ title: "Mountain Tablets" }, "Mountain Tablets"],
    [{ title: "Genesis" }, "Genesis | Mountain Tablets"],
    [{ chapterBook: { title: "Genesis" }, title: "1" }, "Genesis 1 | Mountain Tablets"],
    [{}, "Mountain Tablets"],
  ]) {
    assert.equal(
      nunjucks.renderString(titleTemplate, { site, ...data }),
      `<title>${expected}</title>`
    );
  }
});

test("each page layout starts with a skip link to its focusable main content", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader([
    path.resolve(__dirname, "../_input"),
    path.resolve(__dirname, "../_input/_includes"),
  ]));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  for (const name of ["home", "book", "chapter", "topic", "topics"]) {
    const layout = `${name}.njk`;
    const template = matter(fs.readFileSync(
      path.resolve(__dirname, `../_input/_layouts/${layout}`), "utf8"
    )).content;
    const data = {
      layout, title: "Example", site: { title: "Mountain Tablets", group_titles: {} },
      collections: { all: [] }, page: { url: "/example/", inputPath: "example.md" },
      content: "",
    };
    const content = environment.renderString(template, data);
    const html = environment.render("_layouts/_base.njk", { ...data, content });
    const id = name === "chapter" ? "chapter-text" : "main-content";
    assert.match(html, new RegExp(`<body[^>]*>\\s*<a class="skip-link" href="#${id}">Skip to main content</a>`));
    assert.match(html, new RegExp(`<main[^>]* id="${id}" tabindex="-1">`));
  }
});

test("chapter book data follows inherited tags and supplies headings and breadcrumbs", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const { chapterBook } = require("../_input/_data/eleventyComputed.js");
  const book = { title: "Renamed Genesis", folder: "01-genesis", tag: "genesis" };
  const matter = require("gray-matter");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader([
    path.resolve(__dirname, "../_input"),
    path.resolve(__dirname, "../_input/_includes"),
  ]));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  const chapterLayout = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/chapter.njk"), "utf8"
  )).content;

  for (const tags of ["genesis", ["another-tag", "genesis"]]) {
    const data = {
      layout: "chapter.njk",
      tags,
      books: [book],
      title: "01",
      page: { url: "/custom/chapter/", inputPath: "example.md" },
      site: { title: "Mountain Tablets", description: "Example" },
    };
    const resolved = chapterBook(data);
    assert.strictEqual(resolved, book);
    const html = environment.render("_layouts/_base.njk", { ...data, chapterBook: resolved });
    assert.match(html, /<title>Renamed Genesis 1 \| Mountain Tablets<\/title>/);
    // Chapter pages draw their own header, so the base layout adds no <h1>.
    assert.doesNotMatch(html, /<h1/);
    assert.match(html, /<body class="site-page page-chapter">/);

    const chapterHtml = environment.renderString(chapterLayout, {
      ...data, chapterBook: resolved, collections: {}, content: "",
    });
    assert.match(chapterHtml, /<h1 class="page-title">Renamed Genesis 1<\/h1>/);
    assert.match(chapterHtml, /href="\/books\/01-genesis\/">Renamed Genesis<\/a>/);
    assert.match(chapterHtml, /Chapter 1\s*<\/li>/);
  }

  assert.equal(chapterBook({ layout: "topic.njk" }), null);
  assert.throws(() => chapterBook({
    layout: "chapter.njk", tags: [], books: [book], page: { inputPath: "example.md" },
  }), /No book matches the tags for chapter "example.md"/);
});

test("meta descriptions prefer page descriptions and fall back to the site description", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const layout = fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/_base.njk"), "utf8");
  const descriptionTemplate = layout.match(/<meta name="description"[^>]*>/)[0];
  const site = { description: 'Site "description" & details' };

  for (const [data, expected] of [
    [{ description: 'Page "description" & details' }, "Page &quot;description&quot; &amp; details"],
    [{}, "Site &quot;description&quot; &amp; details"],
    [{ description: "" }, "Site &quot;description&quot; &amp; details"],
  ]) {
    assert.equal(
      nunjucks.renderString(descriptionTemplate, { site, ...data }),
      `<meta name="description" content="${expected}">`
    );
  }
});

test("sortByChapter sorts numerically without changing the source collection", () => {
  const filters = new Map();
  configureEleventy({
    addFilter(name, filter) {
      filters.set(name, filter);
    },
    addDataExtension() {},
    addPassthroughCopy() {},
  });

  const chapters = [
    { data: { title: "10" } },
    { data: { title: "2" } },
    { data: { title: "1" } },
  ];
  const original = [...chapters];
  const sorted = filters.get("sortByChapter")(chapters);

  assert.deepEqual(sorted, [original[2], original[1], original[0]]);
  assert.deepEqual(chapters, original);
  assert.notStrictEqual(sorted, chapters);
});

test("computed topic lookup uses global books after collections exist and refreshes on rebuild", async t => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { default: Eleventy } = await import("@11ty/eleventy");
  const computed = require("../_input/_data/eleventyComputed.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geistbuch-computed-topics-"));
  const files = ["one.njk", "two.njk", "topic-1.njk", "topic-2.njk"];
  t.after(() => {
    for (const file of files) {
      if (fs.existsSync(path.join(dir, file))) fs.unlinkSync(path.join(dir, file));
    }
    fs.rmdirSync(dir);
  });
  const body = "{% for item in chapterTopicsByUrl[page.url] %}{{ item.topicTitle }}|{{ item.topicUrl }}{% endfor %}";
  for (const [index, file] of files.slice(0, 2).entries()) {
    fs.writeFileSync(path.join(dir, file),
      `---\ntitle: ${index + 1}\ntags: custom\npermalink: /chapters/${file.slice(0, -4)}/\n---\n${body}`);
  }
  const writeTopic = chapter => fs.writeFileSync(path.join(dir, `topic-${chapter}.njk`),
    `---\ntitle: Custom Topic\ntags: topic\npermalink: /topic/\nverses:\n  - all_verses:\n      - ref: Custom Book ${chapter}:1\n---\n`);
  writeTopic(1);
  const options = {
    configPath: false,
    quietMode: true,
    config(config) {
      config.addGlobalData("books", [{ title: "Custom Book", tag: "custom", folder: "custom" }]);
      config.addGlobalData("eleventyComputed", computed);
    },
  };
  async function checkPages(current, previous) {
    const pages = await new Eleventy(dir, path.join(dir, "_output"), options).toJSON();
    assert.equal(pages.find(page => page.url === `/chapters/${current}/`).content.trim(),
      "Custom Topic|/topic/");
    assert.equal(pages.find(page => page.url === `/chapters/${previous}/`).content.trim(), "");
  }
  await checkPages("one", "two");
  fs.unlinkSync(path.join(dir, "topic-1.njk"));
  writeTopic(2);
  await checkPages("two", "one");
});
