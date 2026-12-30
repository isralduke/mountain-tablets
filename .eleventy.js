const yaml = require("js-yaml");
const fs = require("node:fs");
const path = require("node:path");
const { processHeadings } = require("./lib/headings.js");
const { typesetChapter } = require("./lib/typeset.js");
const {
  resolveVerseRef,
  normalizeVerseEntry,
} = require("./lib/verseRefs.js");
const {
  uniqueReferences,
  topicVerseGroups,
  homeChartTopics,
  topicChapters,
  topicRange,
  mergeVerses,
} = require("./lib/topicVerses.js");
const { buildSearchIndex, searchTopics, searchBooks } = require("./lib/search.js");
const { siteName, faviconPath } = require("./lib/favicons.js");
const { buildOfflineFiles, hash } = require("./lib/offline.js");
const lastUpdated = require("./_input/_data/lastUpdated.js");

module.exports = function(eleventyConfig) {
  eleventyConfig.addDataExtension("yaml,yml", contents => yaml.load(contents));

  eleventyConfig.addFilter("versionedAsset", function(assetPath) {
    const contents = fs.readFileSync(path.join(__dirname, "_input", assetPath));
    return `${assetPath}?v=${hash(contents)}`;
  });

  // Add sortByChapter filter - sorts chapters numerically by title
  eleventyConfig.addFilter("sortByChapter", function(collection) {
    if (!collection || !Array.isArray(collection)) return [];
    return [...collection].sort((a, b) => {
      const aNum = parseInt(a.data.title) || 0;
      const bNum = parseInt(b.data.title) || 0;
      return aNum - bNum;
    });
  });

  // Add findIndex filter - finds the index of a page in a collection by URL
  eleventyConfig.addFilter("findIndex", function(collection, url) {
    return collection.findIndex(item => item.url === url);
  });

  // Excludes a book's own index page (layout book.njk) from its chapter
  // collection. Must run BEFORE sortByChapter - a book index's title (e.g.
  // "Genesis", "1 Samuel") is not a chapter number and can collide with or
  // precede real chapter numbers once parsed, corrupting the sort.
  eleventyConfig.addFilter("onlyChapters", function(collection) {
    if (!collection || !Array.isArray(collection)) return [];
    return collection.filter(item => item.data.layout !== "book.njk");
  });

  // Finds a book's own index page (layout book.njk) within its tag collection.
  eleventyConfig.addFilter("findBookIndex", function(collection) {
    if (!collection || !Array.isArray(collection)) return null;
    return collection.find(item => item.data.layout === "book.njk") || null;
  });

  // Resolves a human-readable verse reference (e.g. "2 Timothy 2:25") from a
  // topic file into the matching chapter page and a verse-anchor URL. A ref
  // that doesn't parse/resolve yet (a chapter-only placeholder, a typo)
  // returns null instead of failing the whole build - topic.njk renders it
  // as plain, unlinked text.
  eleventyConfig.addFilter("resolveVerseRef", function(ref, books, collections) {
    try {
      return resolveVerseRef(ref, books, tag => collections[tag]);
    } catch (err) {
      console.warn(`resolveVerseRef: ${err.message}`);
      return null;
    }
  });

  // Normalizes one verses: list item - a plain reference string, or an
  // { ref, note, targets? } object - preserving optional directed targets.
  eleventyConfig.addFilter("normalizeVerseEntry", normalizeVerseEntry);

  // Topic verses grouped by book, counted, and charted; see lib/topicVerses.js.
  eleventyConfig.addFilter("topicVerseGroups", (...args) => topicVerseGroups(...args).groups);
  eleventyConfig.addFilter("homeChartTopics", homeChartTopics);
  eleventyConfig.addFilter("topicRange", topicRange);
  eleventyConfig.addFilter("topicChapters", topicChapters);
  eleventyConfig.addFilter("mergeVerses", mergeVerses);
  eleventyConfig.addFilter("referenceCount", (verses, source) => uniqueReferences(verses, source).length);

  // "1 verse", "2 verses"
  eleventyConfig.addFilter("plural", (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`);

  // Every topic with its keywords and verses, and every book with its
  // chapters, for js/search.js.
  eleventyConfig.addFilter("searchTopics", searchTopics);
  eleventyConfig.addFilter("searchBooks", searchBooks);

  // JSON that is safe inside a <script type="application/json"> element.
  eleventyConfig.addFilter("scriptJson", value => JSON.stringify(value).replace(/</g, "\\u003c"));

  // "https://www.example.com/page" -> "example.com"
  eleventyConfig.addFilter("hostname", siteName);
  eleventyConfig.addFilter("favicon", url => faviconPath(url));

  eleventyConfig.addFilter("resolveResources", function(references = [], collection, source) {
    return references.map(reference => {
      const resource = collection.find(item =>
        typeof item.data.uuid === "string" &&
        item.data.uuid.toLowerCase() === reference.uuid.toLowerCase()
      );
      if (!resource) {
        throw new Error(`${source}: no resource record matches ${reference.uuid}`);
      }
      return resource.data;
    });
  });

  eleventyConfig.addFilter("youtubeEmbedUrl", function(value) {
    const url = new URL(value);
    let videoId;
    if (url.hostname === "youtu.be") {
      videoId = url.pathname.slice(1);
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com",
      "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
      if (url.pathname === "/watch") {
        videoId = url.searchParams.get("v");
      } else {
        const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/);
        if (!match) return null;
        videoId = match[1];
      }
    } else {
      return null;
    }
    if (!["http:", "https:"].includes(url.protocol) || !/^[A-Za-z0-9_-]{11}$/.test(videoId || "")) {
      throw new Error(`Invalid YouTube video URL: ${value}`);
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}`;
  });

  // Pages of one layout from a collection, e.g. every chapter in "all".
  eleventyConfig.addFilter("byLayout", function(collection, layout) {
    if (!collection || !Array.isArray(collection)) return [];
    return collection.filter(item => item.data.layout === layout);
  });

  // Topic pages without the topics index, sorted by title.
  eleventyConfig.addFilter("onlyTopics", function(collection) {
    if (!collection || !Array.isArray(collection)) return [];
    return collection
      .filter(item => item.data.layout !== "topics.njk")
      .sort((a, b) => String(a.data.title).localeCompare(String(b.data.title), "en", { numeric: true }));
  });

  // Groups pages by the first letter of their title: [{ letter, items }].
  // Titles that start with a digit share the "#" group.
  eleventyConfig.addFilter("groupByInitial", function(collection) {
    const groups = [];
    for (const item of collection || []) {
      const first = String(item.data.title || "").trim().charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(first) ? first : "#";
      let group = groups.find(g => g.letter === letter);
      if (!group) groups.push(group = { letter, items: [] });
      group.items.push(item);
    }
    return groups.sort((a, b) => {
      if (a.letter === "#") return 1;
      if (b.letter === "#") return -1;
      return a.letter.localeCompare(b.letter, "en");
    });
  });

  // 1189 -> "1,189"
  eleventyConfig.addFilter("thousands", value => Number(value).toLocaleString("en-US"));

  eleventyConfig.addFilter("processHeadings", processHeadings);
  eleventyConfig.addFilter("typesetChapter", typesetChapter);

  // Search index of the finished pages, then the files for reading offline. While
  // serving, both are made once at the start, so restart the server to search or
  // save later edits.
  let indexed = false;
  eleventyConfig.on("eleventy.after", async ({ directories, runMode, outputMode }) => {
    if (outputMode !== "fs") return;
    if (runMode !== "build" && indexed) return;
    indexed = true;
    await buildSearchIndex(directories.output);
    buildOfflineFiles({ input: directories.input, output: directories.output, updated: lastUpdated().iso });
  });

  eleventyConfig.addPassthroughCopy("./_input/css/");
  eleventyConfig.addPassthroughCopy("./_input/images/");
  eleventyConfig.addPassthroughCopy("./_input/js/");
  // The service worker, app manifest and icons have to be at the top of the site.
  eleventyConfig.addPassthroughCopy({ "./_input/pwa/": "/" });

  return {
	dir: {
		input: "_input",
		output: "_output",
		includes: "_includes",
		layouts: "_layouts"
	}
  };
};
