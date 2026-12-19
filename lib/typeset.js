// Typesetting pass for rendered chapter HTML. Runs after processHeadings.
//
// - Verse anchors (<a name="C:V">C:V</a>) keep their name, so every
//   chapter:verse link from topic pages still resolves, but gain an id and a
//   class, and display only the verse number; the chapter is in the page
//   title, as in a printed Bible. An anchor from another chapter (where
//   versifications differ) keeps its full "C:V" label.
// - A paragraph whose source keeps line breaks is verse lineation (Psalms,
//   prophetic oracles, quoted poetry). It gets class="poetry" and one
//   <span class="line"> per line, so CSS can give each line a hanging indent.
//
// Returns { content, verseCount }. verseCount is the number of verse anchors
// printed on the page. It is not the highest verse number: some chapters
// omit verses (e.g. Matthew 17:21) or carry one from a neighbouring chapter
// where versifications differ (e.g. Exodus 8).
const VERSE_ANCHOR = /<a name="(\d+):(\d+)">\s*\1:\2\s*<\/a>/g;
const PARAGRAPH = /<p>([\s\S]*?)<\/p>/g;

function typesetChapter(content, chapterNumber) {
  let verseCount = 0;
  const html = content
    .replace(VERSE_ANCHOR, (match, chapter, verse) => {
      verseCount += 1;
      const label = Number(chapter) === Number(chapterNumber) ? verse : `${chapter}:${verse}`;
      return `<a class="verse-number" name="${chapter}:${verse}" id="${chapter}:${verse}">${label}</a>`;
    })
    .replace(PARAGRAPH, (match, inner) => {
      const lines = inner.split("\n").map(line => line.trim()).filter(Boolean);
      if (lines.length < 2) return match;
      return `<p class="poetry">${lines.map(line => `<span class="line">${line}</span>`).join("\n")}</p>`;
    });
  return { content: html, verseCount };
}

module.exports = { typesetChapter };
