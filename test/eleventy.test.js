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
    addPassthroughCopy() {},
  });
  const versionedAsset = filters.get("versionedAsset");
  const assets = ["/css/styles.css", "/js/book-sections.js", "/js/home-topics.js"];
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
  const environment = new nunjucks.Environment();
  configureEleventy({
    addFilter(name, filter) { environment.addFilter(name, filter); },
    addDataExtension() {},
    addPassthroughCopy() {},
  });
  for (const layout of ["home", "book", "chapter", "topic", "topics"]) {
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
  assert.match(html, /<hr class="page-divider">\s*<section class="topic-resources"/);
  assert(html.indexOf('class="topic-resources"') < html.indexOf('class="navigation topic-verses"'));
  assert.match(html, /<\/section>\s*<hr class="page-divider">\s*<nav class="navigation topic-verses"/);
  assert.equal([...html.matchAll(/data-verse-section=/g)].length, 2);
  assert.equal([...html.matchAll(/data-randomize-verses/g)].length, 1);
  assert.match(html, /verse-group-all-verses"[^>]*data-randomize-verses/);
  assert.match(html, /<\/h2>\s*<p class="verse-group-summary">Key &lt;passages&gt; &amp; context<\/p>\s*<ul[^>]*id="verse-list-1"/);
  assert.match(html, /<\/h2>\s*<p class="verse-group-summary">All passages for study<\/p>\s*<ul[^>]*id="verse-list-2"/);
  assert.equal([...html.matchAll(/class="verse-group-summary"/g)].length, 2);
  assert.doesNotMatch(environment.renderString(template, {
    ...data, site: { group_titles: {} },
  }), /class="verse-group-summary"/);
  assert.deepEqual([...html.matchAll(/id="verse-list-(\d+)"/g)].map(match => match[1]), ["1", "2", "3"]);
  assert.doesNotMatch(html, /<[^>]+\shidden(?:[=>\s])|<button/);
  assert.match(html, /<script src="\/js\/book-sections\.js\?v=[a-f0-9]{12}" defer><\/script>/);
  assert.equal([...html.matchAll(/role="status" aria-live="polite" aria-atomic="true" data-verse-status/g)].length, 2);
  assert.deepEqual([...html.matchAll(/class="resource-card" href="([^"]+)"/g)]
    .map(match => match[1]), ["https://example.com/second", "https://example.com/?a=1&amp;b=2"]);
  assert(html.indexOf("Second article") < html.indexOf("First &lt;article&gt;"));
  assert.match(html, /Source &amp; publisher/);
  assert.match(html, /A &lt;useful&gt; note/);
  assert.equal([...html.matchAll(/class="resource-note"/g)].length, 1);
  for (const resources of [undefined, []]) {
    assert.doesNotMatch(environment.renderString(template, { ...data, resources }), /resource-cards|resources-heading/);
  }
  assert.throws(() => environment.renderString(template, {
    ...data, resources: [{ uuid: "missing" }],
  }), /example\.md: no resource record matches missing/);
});

test("list disclosures show seven entries, toggle independently, and preserve homepage behavior", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  let focused;
  const viewport = {
    scrollX: 40,
    scrollY: 320,
    scrollTo({ left, top }) { this.scrollX = left; this.scrollY = top; },
  };
  class Element {
    constructor() {
      this.children = [];
      this.dataset = {};
      this.attributes = {};
      this.events = {};
      this.hidden = false;
      this.textContent = "";
    }
    append(child) { child.parent = this; this.children.push(child); }
    insertBefore(child, next) {
      child.parent = this;
      this.children.splice(this.children.indexOf(next), 0, child);
    }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
    querySelector() { return this.children.find(child => "listControl" in child.dataset); }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, listener) { this.events[name] = listener; }
    focus(options) {
      focused = this;
      this.focusOptions = options;
      if (!options?.preventScroll) viewport.scrollY = 999;
    }
  }
  function section(count, book = false, randomize = false) {
    const list = new Element();
    list.id = `list-${count}`;
    const items = Array.from({ length: count }, (_, index) => {
      const item = new Element();
      item.textContent = `Entry ${index + 1}`;
      return item;
    });
    items.forEach(item => list.append(item));
    const status = new Element();
    return {
      dataset: book ? { bookSection: "Old Testament" } : { verseSection: `Group ${count}` },
      hasAttribute: name => name === "data-book-section" ? book : name === "data-randomize-verses" && randomize,
      querySelector: selector => selector.includes("status") ? status : list,
      list, items, status,
    };
  }
  const sections = [section(0), section(7), section(8), section(9), section(10, true), section(12, false, true)];
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../_input/js/book-sections.js"), "utf8"), {
    Math: { floor: Math.floor, random: () => 0.999 },
    window: viewport,
    document: {
      querySelectorAll: () => sections,
      createElement: () => new Element(),
    },
  });
  for (const group of sections.slice(0, 2)) {
    assert.equal(group.list.children.length, group.items.length);
    assert(group.items.every(item => !item.hidden));
  }
  for (const group of sections.slice(2)) {
    assert.equal(group.items.filter(item => !item.hidden).length, 7);
    const preview = group.items.filter(item => !item.hidden);
    if (group === sections[5]) {
      assert.notDeepEqual(preview, group.items.slice(0, 7));
      assert.equal(new Set(preview).size, 7);
    } else {
      assert.deepEqual(preview, group.items.slice(0, 7));
    }
    const button = group.list.querySelector().children[0];
    assert.equal(button.textContent, `Show all ${group.items.length}`);
    assert.equal(button.attributes["aria-controls"], group.list.id);
    assert.equal(button.attributes["aria-expanded"], "false");
    assert.equal(group.status.textContent, "");
    button.events.click();
    const expanded = group.list.querySelector().children[0];
    assert.equal(group.items.filter(item => !item.hidden).length, group.items.length);
    assert.deepEqual(group.list.children.filter(item => !("listControl" in item.dataset)), group.items);
    assert.equal(expanded.textContent, group === sections[4] ? "Show first 7" : `Hide (${group.items.length - 7})`);
    assert.equal(expanded.attributes["aria-expanded"], "true");
    assert.strictEqual(focused, expanded);
    assert.equal(expanded.focusOptions.preventScroll, true);
    assert.equal(viewport.scrollX, 40);
    assert.equal(viewport.scrollY, 320);
    assert.match(group.status.textContent, /^All .* shown$/);
    expanded.events.click();
    assert.equal(group.items.filter(item => !item.hidden).length, 7);
    assert.strictEqual(focused, group.list.querySelector().children[0]);
    assert.equal(focused.focusOptions.preventScroll, true);
    assert.match(group.status.textContent, /^Showing (?:only first 7|7 random) /);
    assert.deepEqual(group.items.filter(item => !item.hidden), preview);
    assert.strictEqual(group.list.children.at(-1), group.list.querySelector());
  }
  sections[2].list.querySelector().children[0].events.click();
  assert.equal(sections[3].items.filter(item => !item.hidden).length, 7);
  assert.equal(sections[4].status.textContent, "Showing only first 7 Old Testament books");
});

test("YouTube resources render accessible embeds and retain direct resource links", () => {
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
      uuid: "video", title: 'Video "title"', source: "Publisher", url, note: "A note",
    } }, { data: {
      uuid: "article", title: "First article", source: "Publisher", url: "https://example.com/first",
    } }, { data: {
      uuid: "article-2", title: "Second article", source: "Publisher", url: "https://example.com/second",
    } }, { data: {
      uuid: "video-2", title: "Second video", source: "Publisher", url: "https://youtu.be/7qDUwXzs3AI",
    } }] },
  });
  assert.match(html, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/sRtyTq4PORQ"/);
  assert.match(html, /title="Video &quot;title&quot;" loading="lazy"/);
  assert.match(html, /allowfullscreen/);
  assert.match(html, /class="resource-details" href="https:\/\/youtu\.be\/sRtyTq4PORQ\?si=share"/);
  assert.match(html, /Publisher/);
  assert.match(html, /A note/);
  assert.deepEqual([...html.matchAll(/class="resource-(?:details|card)" href="([^"]+)"/g)]
    .map(match => match[1]), [
      url, "https://youtu.be/7qDUwXzs3AI", "https://example.com/first", "https://example.com/second",
    ]);
  const groups = [...html.matchAll(/<ul class="resource-cards"[^>]*>([\s\S]*?)<\/ul>/g)]
    .map(match => match[1]);
  assert.equal(groups.length, 2);
  assert.equal([...groups[0].matchAll(/<iframe/g)].length, 2);
  assert.doesNotMatch(groups[1], /<iframe/);
  assert.equal([...groups[1].matchAll(/<a class="resource-card"/g)].length, 2);
  for (const [, body] of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    assert.doesNotMatch(body, /<iframe/);
  }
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
  assert.match(html, /<script src="\/js\/book-sections\.js\?v=[a-f0-9]{12}" defer><\/script>/);
  assert.match(html, /<script src="\/js\/home-topics\.js\?v=[a-f0-9]{12}" defer><\/script>/);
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
