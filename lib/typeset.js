// Typesetting pass for rendered chapter HTML. Runs after processHeadings.
//
// - Verse anchors (<a name="C:V">C:V</a>) keep their name, so every
//   chapter:verse link from topic pages still resolves, but gain an id and a
//   class, close up to the verse text, and display only the verse number; the chapter is in the page
//   title, as in a printed Bible. An anchor from another chapter (where
//   versifications differ) keeps its full "C:V" label.
// - A paragraph whose source keeps line breaks is verse lineation (Psalms,
//   prophetic oracles, quoted poetry). It gets class="poetry" and one
//   <span class="line"> per line, so CSS can give each line a hanging indent.
//
// - Verses that a topic refers to are wrapped in <span class="verse">, one per
//   line or paragraph they run over, so js/verse-highlight.js can highlight
//   them for readers who follow a topic's link. Each verse range gets an empty
//   element with the range as its id ("12:1-14"), where that link lands.
//
// Returns { content, verseCount }. verseCount is the number of verse anchors
// printed on the page. It is not the highest verse number: some chapters
// omit verses (e.g. Matthew 17:21) or carry one from a neighbouring chapter
// where versifications differ (e.g. Exodus 8).
const VERSE_ANCHOR = /<a name="(\d+):(\d+)">\s*\1:\2\s*<\/a> ?/g;
const PARAGRAPH = /<p>([\s\S]*?)<\/p>/g;

const VERSE_START = /(?=<a class="verse-number")/;
const VERSE_NAME = /^<a class="verse-number" name="(\d+):(\d+)"/;

function isBalanced(html) {
  const open = [];
  for (const [, closing, name] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    if (/^(?:br|img|hr|wbr)$/i.test(name)) continue;
    if (!closing) open.push(name);
    else if (open.pop() !== name) return false;
  }
  return open.length === 0;
}

// Returns a function that wraps the topic verses in one run of text,
// remembering between calls which verse is in progress.
function createVerseWrapper(chapterNumber, ranges) {
  let current = null;
  return html => html.split(VERSE_START).map(piece => {
    const verse = piece.match(VERSE_NAME);
    if (verse) {
      const number = Number(verse[2]);
      current = Number(verse[1]) === Number(chapterNumber) &&
        ranges.some(({ start, end }) => number >= start && number <= end) ? number : null;
    }
    // Never cut through an inline element that spans verses.
    if (current === null || !piece.trim() || !isBalanced(piece)) return piece;
    return `<span class="verse" data-verse="${current}">${piece}</span>`;
  }).join("");
}

function typesetChapter(content, chapterNumber, topicRanges = []) {
  let verseCount = 0;
  const wrap = createVerseWrapper(chapterNumber, topicRanges);
  const rangeEnds = new Map();
  for (const { start, end } of topicRanges) {
    if (end > start) rangeEnds.set(start, (rangeEnds.get(start) || new Set()).add(end));
  }
  const html = content
    .replace(VERSE_ANCHOR, (match, chapter, verse) => {
      verseCount += 1;
      const sameChapter = Number(chapter) === Number(chapterNumber);
      const label = sameChapter ? verse : `${chapter}:${verse}`;
      const name = sameChapter ? `Verse ${verse}` : `Chapter ${chapter} verse ${verse}`;
      let targets = "";
      if (sameChapter) {
        for (const end of rangeEnds.get(Number(verse)) || []) {
          targets += `<span class="verse-range" id="${chapter}:${verse}-${end}"></span>`;
        }
        rangeEnds.delete(Number(verse));
      }
      return `<a class="verse-number" name="${chapter}:${verse}" id="${chapter}:${verse}" href="#${chapter}:${verse}" aria-label="${name}">${label}</a>${targets}`;
    })
    .replace(PARAGRAPH, (match, inner) => {
      const lines = inner.split("\n").map(line => line.trim()).filter(Boolean);
      if (lines.length < 2) return `<p>${wrap(inner)}</p>`;
      return `<p class="poetry">${lines.map(line => `<span class="line">${wrap(line)}</span>`).join("\n")}</p>`;
    });
  return { content: html, verseCount };
}

module.exports = { typesetChapter };
