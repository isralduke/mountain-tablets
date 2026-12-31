const assert = require("node:assert/strict");
const test = require("node:test");
const configureEleventy = require("../.eleventy.js");

test("asset URLs change when their content changes and stay stable otherwise", t => {
  const fs = require("node:fs");
  const path = require("node:path");
  const filters = new Map();
  configureEleventy({
    addFilter(name, filter) { filters.set(name, filter); },
    addDataExtension() {},
    on() {},
    addPassthroughCopy() {},
  });
  const versionedAsset = filters.get("versionedAsset");
  const assets = ["/css/styles.css", "/js/disclosure.js", "/js/topic-range.js"];
  const originalUrls = assets.map(asset => versionedAsset(asset));
  for (const [index, asset] of assets.entries()) {
    const url = new URL(originalUrls[index], "https://mountaintablets.com");
    assert.equal(url.pathname, asset);
    assert.match(url.searchParams.get("v"), /^[a-f0-9]{12}$/);
    assert.equal(versionedAsset(asset), originalUrls[index]);

    const filename = path.join(__dirname, "../_input", asset);
    const originalRead = fs.readFileSync;
    t.mock.method(fs, "readFileSync", function(file, ...args) {
      const contents = originalRead.call(fs, file, ...args);
      return file === filename ? Buffer.concat([contents, Buffer.from("\n/* changed */")]) : contents;
    });
    assert.notEqual(versionedAsset(asset), originalUrls[index]);
    for (const [otherIndex, otherAsset] of assets.entries()) {
      if (otherIndex !== index) assert.equal(versionedAsset(otherAsset), originalUrls[otherIndex]);
    }
    t.mock.restoreAll();
  }
  assert.throws(() => versionedAsset("/css/missing.css"), { code: "ENOENT" });
});

test("the shared footer includes profile links and the latest commit date on every layout", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const yaml = require("js-yaml");
  const template = fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/_base.njk"), "utf8");
  const site = yaml.load(fs.readFileSync(path.resolve(__dirname, "../_input/_data/site.yaml"), "utf8"));
  const environment = new nunjucks.Environment(
    new nunjucks.FileSystemLoader(path.resolve(__dirname, "../_input/_includes")));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    on() {},
    addPassthroughCopy() {},
  });
  for (const layout of ["home", "book", "chapter", "topic", "topics", "about", "search"]) {
    const html = environment.renderString(template, {
      layout: `${layout}.njk`, site, content: "<main>Page content</main>",
      lastUpdated: { iso: "2026-12-23T17:43:37-06:00", label: "December 23, 2026" },
    });
    assert.match(html, /<link rel="stylesheet" href="\/css\/styles\.css\?v=[a-f0-9]{12}">/);
    const footer = html.match(/<footer class="site-footer"[\s\S]*?<\/footer>/)[0];
    assert(html.indexOf("</main>") < html.indexOf(footer));
    assert.match(footer, /href="https:\/\/github\.com\/isralduke\/mountain-tablets">GitHub repository<\/a>/);
    assert.match(footer, /href="https:\/\/www\.linkedin\.com\/in\/isralduke\/">Isral Duke on LinkedIn<\/a>/);
    assert.match(footer, /Last updated <time datetime="2026-12-23T17:43:37-06:00">December 23, 2026<\/time>/);
    assert.doesNotMatch(footer, />https?:\/\//);
  }
});

test("topic resource cards resolve UUIDs in authored order and escape their metadata", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const template = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/topic.njk"), "utf8"
  )).content;
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    on() {},
    addPassthroughCopy() {},
  });
  const data = {
    content: "", site: { group_titles: {
      key_verses_summary: "Key <passages> & context",
      all_verses_summary: "All passages for study",
    } },
    books: [{ title: "Genesis", tag: "genesis" }],
    verses: [
      { key_verses: Array(8).fill("Genesis 1:1") },
      { all_verses: Array(9).fill("Genesis 1:1") },
      { custom: ["Genesis 1:1"] },
    ],
    page: { inputPath: "example.md", url: "/topics/example/" },
    collections: { genesis: [{ url: "/books/01-genesis/01/", data: { title: 1 } }], all: [
      { data: { uuid: "first", title: 'First <article>', source: "Source & publisher",
        url: "https://example.com/?a=1&b=2", note: 'A <useful> note' } },
      { data: { uuid: "second", title: "Second article", source: "Publisher",
        url: "https://example.com/second", note: "" } },
      { data: { title: "An unrelated page" } },
    ] },
  };
  const html = environment.renderString(template, {
    ...data, resources: [{ uuid: "SECOND" }, { uuid: "first" }],
  });
  assert.match(html, /aria-labelledby="resources-heading"/);
  assert(html.indexOf('class="topic-chart"') > 0);
  assert(html.indexOf('class="topic-chart"') < html.indexOf('class="topic-resources"'));
  assert(html.indexOf('class="topic-resources"') < html.indexOf('class="verse-group"'));
  assert.match(html, /<p class="verse-group-summary" data-pagefind-ignore>Key &lt;passages&gt; &amp; context<\/p>/);
  assert.match(html, /<p class="verse-group-summary" data-pagefind-ignore>All passages for study<\/p>/);
  assert.doesNotMatch(environment.renderString(template, {
    ...data, site: { group_titles: {} },
  }), /class="verse-group-summary"/);
  assert.equal([...html.matchAll(/<section class="verse-group"/g)].length, 3);
  // Repeated entries are listed and counted once.
  assert.match(html, /1 key verse\.\s*1 verse in 1 book\./);
  assert.deepEqual([...html.matchAll(/class="resource-card" href="([^"]+)"/g)]
    .map(match => match[1]), ["https://example.com/second", "https://example.com/?a=1&amp;b=2"]);
  assert(html.indexOf("Second article") < html.indexOf("First &lt;article&gt;"));
  assert.match(html, /Source &amp; publisher · example\.com/);
  assert.doesNotMatch(html, /useful/);
  for (const resources of [undefined, []]) {
    assert.doesNotMatch(environment.renderString(template, { ...data, resources }), /resource-cards|resources-heading/);
  }
  assert.throws(() => environment.renderString(template, {
    ...data, resources: [{ uuid: "missing" }],
  }), /example\.md: no resource record matches missing/);

  // Chapters show the same cards, after the text and before the chapter links.
  const chapter = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/chapter.njk"), "utf8"
  )).content;
  const chapterHtml = resources => environment.renderString(chapter, {
    title: "01", tags: ["genesis"], collections: { all: data.collections.all }, resources,
    page: { inputPath: "example.md", url: "/example/" }, content: "<h2>One</h2><p>Text</p>",
  });
  const withResources = chapterHtml([{ uuid: "first" }]);
  assert.match(withResources, /class="resource-card" href="https:\/\/example\.com\/\?a=1&amp;b=2"/);
  assert(withResources.indexOf("</article>") < withResources.indexOf('class="chapter-resources page-section"'));
  assert.doesNotMatch(chapterHtml(undefined), /resource-cards|resources-heading/);
});

function topicPage(verses) {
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
    on() {},
    addPassthroughCopy() {},
  });
  const titles = ["Genesis", "Exodus", "Leviticus", "Numbers", "Matthew"];
  const books = titles.map((title, index) => ({
    title, tag: title.toLowerCase(), folder: title.toLowerCase(), order: title === "Matthew" ? 40 : index + 1,
  }));
  const template = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/topic.njk"), "utf8"
  )).content;
  return environment.renderString(template, {
    content: "", title: "Example", site: { group_titles: {} }, books, verses,
    page: { inputPath: "example.md", url: "/topics/example/" },
    collections: Object.fromEntries([["all", []], ...books.map(book =>
      [book.tag, [1, 2, 3].map(title => ({ url: `/books/${book.folder}/0${title}/`, data: { title } }))])]),
  });
}

test("topic verses are grouped by book in canonical order, with later books collapsed", () => {
  const refs = ["Matthew 1:1", "Numbers 1:1", "Leviticus 1:1", "Exodus 1:5–6", "Exodus 1:2", "Genesis 1:1"];
  const html = topicPage([{ key_verses: refs }, { all_verses: refs }]);
  const [key, all] = html.split('<section class="verse-group"').slice(1);
  const groups = section => [...section.matchAll(/<div class="ref-group"( data-extra)?>[\s\S]*?<h[34][^>]*>([^<]+)</g)]
    .map(([, extra, title]) => [title, Boolean(extra)]);
  assert.deepEqual(groups(key), [
    ["Genesis", false], ["Exodus", false], ["Leviticus", false], ["Numbers", true], ["Matthew", true],
  ]);
  assert(groups(all).every(([, extra]) => extra));
  // Each book's heading is described by its number of references.
  assert.match(key, /<h3 aria-describedby="verses-1-count-2">Exodus<\/h3>\s*<p id="verses-1-count-2">2 references<\/p>/);
  assert.match(all, /<h4 aria-describedby="verses-2-count-2">Exodus<\/h4>\s*<p id="verses-2-count-2">2 references<\/p>/);
  assert(key.indexOf("</span>1:2</span>") < key.indexOf("</span>1:5–6</span>"));
  assert.match(key, /href="\/books\/exodus\/01\/#1:5-6"/);
  assert.match(key, /aria-controls="verses-1" data-toggle data-less="Show fewer key verses">Show all key verses</);
  assert.match(all, /data-less="Hide all verses">Show all verses</);
  assert.deepEqual([...all.matchAll(/verse-testament"[^>]*>([^<]+)/g)].map(match => match[1]),
    ["Tanakh (Old Testament)", "New Testament"]);
});

test("a topic page maps its verses by chapter above key verses and all verses", () => {
  const html = topicPage([{ key_verses: ["Exodus 1:5–6"] },
    { all_verses: ["Exodus 1:2", "Exodus 1:5-6", "Exodus 3:1", "Matthew 1:1"] }]);
  const chart = html.indexOf('class="topic-chart"');
  assert(chart > 0 && chart < html.indexOf('id="verses-1-heading"'));
  assert.match(html, /4 references in 3 chapters of 2 books\./);
  // Only the books the topic refers to, with a square for each reference.
  const rows = [...html.matchAll(/<li class="map-book">([\s\S]*?)<\/li>/g)].map(match => match[1]);
  assert.deepEqual(rows.map(row => row.match(/map-name">([^<]+)/)[1]), ["Exodus (3", "Matthew (1"]);
  assert.deepEqual([...rows[0].matchAll(/<a href="([^"]+)"><span aria-hidden="true">([^<]+)<\/span><span class="visually-hidden">Exodus \2<\/span><\/a>/g)]
    .map(match => match.slice(1)), [["/books/exodus/01/#1:2", "1:2"], ["/books/exodus/01/#1:5-6", "1:5–6"], ["/books/exodus/03/#3:1", "3:1"]]);
  // The skip link comes before the map and leads to the text after it.
  assert.match(html, /href="#after-chart">Skip chapter map<\/a>\s*<div class="chapter-map"[\s\S]*?id="after-chart" tabindex="-1"/);
  assert.doesNotMatch(topicPage([{ all_verses: ["Unknown 1:1"] }]), /topic-chart/);
});

test("the chapter map orders references and leaves out chapters without any", () => {
  const { topicChapters } = require("../lib/topicVerses.js");
  const books = [{ title: "Psalms", tag: "psalms", folder: "psalms", order: 19 }];
  const psalms = Array.from({ length: 12 }, (_, index) =>
    ({ url: `/books/psalms/${index + 1}/`, data: { title: index + 1 } }));
  const squares = (...refs) => topicChapters([{ all_verses: refs.map(ref => `Psalms ${ref}`) }], "example.md", books, { psalms })
    .testaments[0].books[0].squares.map(({ label }) => label).join(" ");
  assert.equal(squares("10:1", "5:9", "4:2-3", "5:1", "7:1"), "4:2–3 5:1 5:9 7:1 10:1");
  assert.equal(squares("1:1", "12:1"), "1:1 12:1");
});

test("a topic without key verses shows its first books, and short lists have no button", () => {
  const html = topicPage([{ key_verses: [] },
    { all_verses: ["Genesis 1:1", "Exodus 1:1", "Leviticus 1:1", "Matthew 1:1"] }]);
  assert.equal([...html.matchAll(/<div class="ref-group">/g)].length, 3);
  assert.match(html, /data-less="Show fewer verses">Show all verses</);
  assert.doesNotMatch(html, /key verse/);
  assert.doesNotMatch(topicPage([{ all_verses: ["Genesis 1:1"] }]), /<button|data-extra/);
});

test("verse cards keep unresolved references and directed targets without nesting links", () => {
  const html = topicPage([{ all_verses: [
    { ref: "Matthew 1:1", note: "Quotes", targets: [{ ref: "Genesis 1:1" }] }, "Unknown 1:1",
  ] }]);
  assert.match(html, /<div class="ref">[\s\S]*?1:1<\/a>[\s\S]*?references <a href="\/books\/genesis\/01\/#1:1">Genesis 1:1<\/a>/);
  assert.match(html, /Other references[\s\S]*Unknown 1:1/);
  // Genesis is only a target here, but has a square of its own.
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)"><span aria-hidden="true">1:1<\/span><span class="visually-hidden">(?:Genesis|Matthew) 1:1<\/span><\/a>/g)].map(match => match[1]),
    ["/books/genesis/01/#1:1", "/books/matthew/01/#1:1"]);
  for (const [, body] of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) assert.doesNotMatch(body, /<a\b/);
});

test("disclosure buttons open and close only the list they control", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const lists = {};
  const buttons = ["one", "two"].map(id => {
    const list = lists[id] = { id, open: false, toggleAttribute() { return this.open = !this.open; } };
    const attributes = { "aria-controls": id, "aria-expanded": "false" };
    return {
      list, attributes, textContent: "Show all", dataset: { less: "Show fewer" }, scrolled: 0,
      getAttribute: name => attributes[name],
      setAttribute(name, value) { attributes[name] = value; },
      addEventListener(name, listener) { this[name] = listener; },
      scrollIntoView() { this.scrolled += 1; },
    };
  });
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../_input/js/disclosure.js"), "utf8"), {
    document: { querySelectorAll: () => buttons, getElementById: id => lists[id] },
    location: { hash: "#two" },
  });
  const [first, second] = buttons;
  // A copied link to text in a closed list opens it.
  assert.deepEqual([second.list.open, second.attributes["aria-expanded"], first.list.open], [true, "true", false]);
  second.click();
  first.click();
  assert.deepEqual([first.list.open, first.attributes["aria-expanded"], first.textContent, first.scrolled],
    [true, "true", "Show fewer", 0]);
  assert.deepEqual([second.list.open, second.textContent], [false, "Show all"]);
  first.click();
  assert.deepEqual([first.list.open, first.attributes["aria-expanded"], first.textContent, first.scrolled],
    [false, "false", "Show all", 1]);
});

test("a link to selected text names the first match, in whole words", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require("node:path").resolve(__dirname, "../_input/js/copy-link.js"), "utf8");
  const textDirective = new Function(`${source.split("// The page's text as a browser")[0]}; return textDirective;`)();
  const page = "1He put the well-known sea there. 2He put the sea, all 18,000 gallons, by the sea.\nHoly, holy.\nHoly, holy.\nEnd";
  const second = page.indexOf("2He");
  const numbers = [[0, 1], [second, second + 1]];
  const link = (from, words) => {
    const start = page.indexOf(words, from);
    return decodeURIComponent(textDirective(page, start, start + words.length, numbers));
  };
  assert.equal(link(0, "sea there"), "text=sea there");
  assert.equal(link(0, "ea ther"), "text=sea there");
  assert.equal(link(0, "8,00"), "text=18,000");
  assert.equal(link(0, "well-known"), "text=well-known");
  assert.match(textDirective(page, 11, 21, numbers), /well%2Dknown/);
  // After a verse number, which has no space after it, the number comes first.
  assert.equal(link(second, "He put"), "text=2-,He put");
  // Repeated text takes a word from beside it.
  assert.equal(link(page.lastIndexOf("the sea"), "the sea"), "text=by-,the sea");
  assert.equal(link(page.lastIndexOf("Holy"), "Holy, holy."), "text=holy.-,Holy, holy.");
  // Across verses and paragraphs, the link names the first and last words.
  assert.equal(link(0, page.slice(1, page.indexOf("\nEnd"))), "text=1-,He put the well-known,Holy, holy.,-End");
  assert.equal(textDirective(page, second - 1, second + 1, numbers), null);
});

test("YouTube resources come first and link to the video with its thumbnail", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const template = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/topic.njk"), "utf8"
  )).content;
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  const filters = new Map();
  configureEleventy({
    addFilter(name, filter) {
      environment.addFilter(name, filter);
      filters.set(name, filter);
    },
    addDataExtension() {},
    on() {},
    addPassthroughCopy() {},
  });
  const embed = filters.get("youtubeEmbedUrl");
  for (const url of [
    "https://youtu.be/sRtyTq4PORQ?si=share",
    "https://www.youtube.com/watch?v=sRtyTq4PORQ&feature=share",
    "https://m.youtube.com/watch?v=sRtyTq4PORQ",
    "https://youtube.com/shorts/sRtyTq4PORQ",
    "https://www.youtube.com/live/sRtyTq4PORQ",
    "https://www.youtube-nocookie.com/embed/sRtyTq4PORQ",
  ]) {
    assert.equal(embed(url), "https://www.youtube-nocookie.com/embed/sRtyTq4PORQ");
  }
  for (const url of ["https://example.com/", "https://youtube.com.example.com/watch?v=sRtyTq4PORQ"]) {
    assert.equal(embed(url), null);
  }
  for (const url of ["https://youtu.be/invalid", "https://youtube.com/watch"]) {
    assert.throws(() => embed(url), /Invalid YouTube video URL/);
  }
  const url = "https://youtu.be/sRtyTq4PORQ?si=share";
  const html = environment.renderString(template, {
    content: "", site: { group_titles: {} },
    page: { inputPath: "example.md", url: "/topics/example/" },
    resources: [{ uuid: "article" }, { uuid: "video" }, { uuid: "article-2" }, { uuid: "video-2" }],
    collections: { all: [{ data: {
      uuid: "video", title: 'Video "title"', source: "Publisher", url, note: "A note", image: "/images/resources/video.jpg",
    } }, { data: {
      uuid: "article", title: "First article", source: "Publisher", url: "https://example.com/first",
    } }, { data: {
      uuid: "article-2", title: "Second article", source: "Publisher", url: "https://example.com/second",
    } }, { data: {
      uuid: "video-2", title: "Second video", source: "Publisher", url: "https://youtu.be/7qDUwXzs3AI",
    } }] },
  });
  assert.match(html, /Publisher · example\.com/);
  assert.match(html, /Video "title"|Video &quot;title&quot;/);
  assert.doesNotMatch(html, /A note/);
  assert.deepEqual([...html.matchAll(/class="resource-card" href="([^"]+)"/g)].map(match => match[1]), [
    url, "https://youtu.be/7qDUwXzs3AI", "https://example.com/first", "https://example.com/second",
  ]);
  // Videos show the YouTube logo; sites without a saved favicon show a globe.
  assert.equal([...html.matchAll(/aria-label="YouTube"/g)].length, 2);
  assert.equal([...html.matchAll(/class="resource-logo" aria-hidden="true"/g)].length, 2);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /<iframe/);
});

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
    on() {},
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
    const chapterList = html.match(/<nav class="chapter-list[\s\S]*?<\/nav>/)[0];
    assert.deepEqual([...chapterList.matchAll(/<a href="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/g)]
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
    on() {},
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
  assert(html.indexOf(">2 Examples<") < html.indexOf(">10 Examples<"));
  assert.match(html, /<h2>#<\/h2>\s*<p>2 topics<\/p>/);
  assert.match(html, /0 references/);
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
    on() {},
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
        ? /<nav class="chapter-list/
        : /<nav class="steps chapter-navigation"/);
    }
  }
});

test("the homepage identifies book indexes by layout rather than filename or path", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const matter = require("gray-matter");
  const layout = matter(fs.readFileSync(path.resolve(__dirname, "../_input/_layouts/home.njk"), "utf8")).content;
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    on() {},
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
  assert.match(html, /<script src="\/js\/disclosure\.js\?v=[a-f0-9]{12}" defer><\/script>/);
  assert.deepEqual([...html.matchAll(/<h2 [^>]*>([^<]+)<\/h2>/g)].map(match => match[1]),
    ["Tanakh (Old Testament)", "New Testament"]);
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
    .map(([, href, title]) => ({ href, title })), [
    { href: "/books/genesis/", title: "Genesis" },
    { href: "/books/matthew/", title: "Matthew" },
  ]);
  assert.doesNotMatch(html, /topic-range|<button/);

  const noted = (...refs) => refs.map(ref => ({ ref, note: "A note" }));
  // The chart's explanation is optional, so this does not depend on site.yaml.
  const topicsData = {
    site: { home_topics_description: "About the chart." },
    books: [
      { order: 1, title: "Genesis", tag: "genesis", folder: "01-genesis" },
      { order: 40, title: "Matthew", tag: "matthew", folder: "40-matthew" },
    ],
    collections: {
      all: Array.from({ length: 9 }, (_, index) => ({
        url: `/books/${index + 1}/`, data: { layout: "book.njk", title: `Book ${index + 1}`, order: index + 1 },
      })),
      genesis: [{ url: "/books/01-genesis/01/", data: { title: 1 } }],
      matthew: [{ url: "/books/40-matthew/01/", data: { title: 1 } }],
      topic: [
        { url: "/topics/", fileSlug: "topics", data: { layout: "topics.njk", title: "Topics" } },
        { url: "/topics/alpha/", fileSlug: "alpha", data: { layout: "topic.njk", title: "</script>", verses: [
          { all_verses: noted("Genesis 1:1", "Genesis 1:2", "Matthew 1:1", "Matthew 1:2") },
        ] } },
        // One Tanakh reference listed twice, and one without a note.
        { url: "/topics/gamma/", fileSlug: "gamma", data: { layout: "topic.njk", title: "Gamma", verses: [
          { key_verses: noted("Genesis 1:1") },
          { all_verses: [...noted("Genesis 1:1", "Matthew 1:1", "Matthew 1:2"), { ref: "Genesis 1:2", note: "" }] },
        ] } },
        { url: "/topics/beta/", fileSlug: "beta", data: { layout: "topic.njk", title: "Beta", verses: [
          { key_verses: [{ ref: "Genesis 1:5", note: "Light" }] },
          { all_verses: ["Genesis 1:1", ...noted("Genesis 1:2", "Matthew 1:1", "Matthew 1:2")] },
        ] } },
      ],
    },
  };
  const topicsHtml = environment.renderString(layout, topicsData);
  assert.match(topicsHtml, /<p class="range-note" id="after-chart" tabindex="-1">About the chart\. There are/);
  assert.match(topicsHtml, /href="#after-chart">Skip chapter map<\/a>/);
  assert.match(topicsHtml, /There are 3 topics in all/);
  for (const description of [undefined, null, "", " \t\n "]) {
    const withoutDescription = environment.renderString(layout, {
      ...topicsData, site: { ...topicsData.site, home_topics_description: description },
    });
    assert.doesNotMatch(withoutDescription, /class="range-note"|id="after-chart"|There are 3 topics in all/);
    assert.match(withoutDescription, /href="#books">Skip chapter map<\/a>[\s\S]*id="books" tabindex="-1"/);
  }
  const escapedDescription = environment.renderString(layout, {
    ...topicsData, site: { ...topicsData.site, home_topics_description: "  Read <notes> & references.  " },
  });
  assert.match(escapedDescription, /tabindex="-1">Read &lt;notes&gt; &amp; references\. There are 3 topics in all\.<\/p>/);
  const data = JSON.parse(topicsHtml.match(/data-range-data>([\s\S]*?)<\/script>/)[1]);
  // Each passage counts once.
  assert.deepEqual(data.topics.find(topic => topic.title === "Beta").books,
    [[0, ["01/#1:1", "01/#1:2", "01/#1:5"]], [1, ["01/#1:1", "01/#1:2"]]]);
  // The chart offers only topics with two noted references in each testament.
  assert(!data.topics.some(topic => topic.title === "Gamma"));
  assert(data.topics.some(topic => topic.title === "</script>"));
  assert.equal([...topicsHtml.matchAll(/<li data-extra>/g)].length, 2);
  // In the frame, two small buttons under the topic.
  assert.match(topicsHtml, /data-range-title>[\s\S]*Random Topic<\/button>\s*<a class="all-topics" href="\/topics\/">All Topics<\/a>[\s\S]*data-range-chart>/);
  assert.match(topicsHtml, /aria-controls="old-testament-books"[^>]*>Show all 9<\/button>/);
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
    on() {},
    addPassthroughCopy() {},
  });
  for (const name of ["home", "book", "chapter", "topic", "topics", "about", "search"]) {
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
    assert.match(html, new RegExp(`<(?:main|article)[^>]* id="${id}" tabindex="-1"[^>]*>`));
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
    on() {},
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

test("chapters with headings list them at the top of the text", () => {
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
    on() {},
    addPassthroughCopy() {},
  });
  const layout = matter(fs.readFileSync(
    path.resolve(__dirname, "../_input/_layouts/chapter.njk"), "utf8"
  )).content;
  const render = content => environment.renderString(layout, {
    title: "01", tags: ["genesis"], collections: {}, page: { url: "/example/" }, content,
  });

  assert.doesNotMatch(render("<p>Text</p>"), /<details/);

  const html = render("<h2>First Day</h2><p>Text</p><h2>Salt &amp; Light</h2><p>Text</p>");
  const article = html.slice(html.indexOf("<article"));
  assert.match(article, /^<article[^>]*>\s*<details class="section-list"[^>]*>\s*<summary>Sections in this chapter<\/summary>/);
  const list = article.match(/<details[\s\S]*?<\/details>/)[0];
  assert.deepEqual([...list.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)].map(match => match.slice(1)),
    [["first-day", "First Day"], ["salt-light", "Salt &amp; Light"]]);
  for (const id of ["first-day", "salt-light"]) assert(article.includes(`<h2 id="${id}">`));

  // The list beside the text has the same sections, and comes before it.
  const rail = html.match(/<nav class="chapter-rail section-rail"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...rail.matchAll(/<a href="#([^"]+)">/g)].map(match => match[1]), ["first-day", "salt-light"]);
  assert(html.indexOf("data-section-rail") < html.indexOf("<article"));
  assert.match(html, /section-rail\.js/);
  const single = render("<h2>Only</h2><p>Text</p>");
  assert.match(single, /<nav class="chapter-rail section-rail"[\s\S]*?<a href="#only">Only<\/a>/);
  assert.match(single, /<details class="section-list"[^>]*>/);
  assert.doesNotMatch(render("<p>Text</p>"), /section-rail|section-list/);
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
    on() {},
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

test("a topic card's first verse link includes the word Verse or Verses", () => {
  const path = require("node:path");
  const nunjucks = require("nunjucks");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    path.resolve(__dirname, "../_input/_includes")
  ));
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    on() {},
    addPassthroughCopy() {},
  });
  const links = (...ranges) => [...environment.render("chapter-topics.njk", {
    site: {}, page: { url: "/chapter/" }, chapterNumber: 12,
    chapterTopicsByUrl: { "/chapter/": [{ topicTitle: "Topic", topicUrl: "/topic/",
      verses: ranges.map(([start, end = start]) => ({ start, end })) }] },
  }).matchAll(/<a href="([^"]+)" data-verse-link>([^<]+)<\/a>/g)].map(match => match.slice(1));
  assert.deepEqual(links([41]), [["#12:41", "Verse 12:41"]]);
  assert.deepEqual(links([15, 21]), [["#12:15-21", "Verses 12:15\u201321"]]);
  assert.deepEqual(links([5], [10], [22, 32]),
    [["#12:5", "Verses 12:5"], ["#12:10", "12:10"], ["#12:22-32", "12:22\u201332"]]);
});

test("a chapter without topics has a message in place of the topic cards", () => {
  const nunjucks = require("nunjucks");
  const environment = new nunjucks.Environment(new nunjucks.FileSystemLoader(
    require("node:path").resolve(__dirname, "../_input/_includes")
  ));
  environment.addFilter("mergeVerses", verses => verses);
  const html = environment.render("chapter-topics.njk", {
    site: { section_title: "Topics in this chapter", section_empty: "No topics noted yet" },
    page: { url: "/chapter/" }, chapterTopicsByUrl: {},
  });
  assert.match(html, /<h2 id="chapter-topics-title">Topics in this chapter<\/h2>\s*<p class="no-topics">No topics noted yet<\/p>/);
  assert.doesNotMatch(html, /ref-grid/);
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

test("scripts that share a page do not declare the same names", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const read = name => fs.readFileSync(path.resolve(__dirname, "../_input/js", name), "utf8");
  const shared = read("scroll-progress.js"); // on every page
  for (const name of ["section-rail.js", "verse-highlight.js", "topic-range.js", "disclosure.js", "copy-link.js"]) {
    assert.doesNotThrow(() => new vm.Script(`${shared}\n;${read(name)}`), name);
  }
});
