const { resolveVerseRef, flattenVerseReferences } = require("./verseRefs.js");

const indexes = new WeakMap();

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
      const chapterUrl = resolved.chapterUrl;
      if (!byChapter[chapterUrl]) byChapter[chapterUrl] = [];
      if (byChapter[chapterUrl].some(item => item.topicUrl === topic.url)) continue;
      byChapter[chapterUrl].push({
        topicTitle: topic.data.title,
        topicUrl: topic.url,
      });
    }
  }
  // Eleventy supplies a new collections object on each build, including rebuilds.
  indexes.set(collections, byChapter);
  return byChapter;
}

module.exports = { getChapterTopicsByUrl };
