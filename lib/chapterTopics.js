const { resolveVerseRef, flattenVerseReferences } = require("./verseRefs.js");

const indexes = new WeakMap();

// chapter URL -> [{ topicTitle, topicUrl, verses: [{ start, end }] }]
function getChapterTopicsByUrl(books, collections) {
  // Read this before the cache so Eleventy detects the collection dependency.
  const topics = collections.topic || [];
  if (indexes.has(collections)) return indexes.get(collections);

  const byChapter = {};
  for (const topic of topics.filter(topic => topic.data.layout !== "topics.njk")) {
    for (const { ref } of flattenVerseReferences(topic.data.verses, topic.inputPath)) {
      let resolved;
      try {
        resolved = resolveVerseRef(ref, books, tag => collections[tag]);
      } catch (error) {
        console.warn(`Topic "${topic.inputPath}": ${error.message}`);
        continue;
      }
      const items = byChapter[resolved.chapterUrl] ||= [];
      let item = items.find(item => item.topicUrl === topic.url);
      if (!item) {
        item = { topicTitle: topic.data.title, topicUrl: topic.url, verses: [] };
        items.push(item);
      }
      const start = resolved.verseStart;
      const end = resolved.verseEnd || start;
      if (!item.verses.some(range => range.start === start && range.end === end)) {
        item.verses.push({ start, end });
        item.verses.sort((a, b) => a.start - b.start || a.end - b.end);
      }
    }
  }
  for (const items of Object.values(byChapter)) {
    items.sort((a, b) => String(a.topicTitle).localeCompare(String(b.topicTitle), "en", { numeric: true }));
  }
  // Eleventy supplies a new collections object on each build, including rebuilds.
  indexes.set(collections, byChapter);
  return byChapter;
}

module.exports = { getChapterTopicsByUrl };
