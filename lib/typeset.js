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
// - Verses that a topic refers to are wrapped in <mark>. Neighbouring marked
//   verses share one <mark>; a verse that runs over several lines or
//   paragraphs gets one in each.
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

// Returns a function that marks one run of text, remembering between calls
// whether the verse in progress is marked.
function createMarker(chapterNumber, ranges) {
  let marked = false;
  const wrap = html => {
    const [, before, text, after] = html.match(/^(\s*)([\s\S]*?)(\s*)$/);
    // Never cut through an inline element that spans verses.
    return text && isBalanced(text) ? `${before}<mark>${text}</mark>${after}` : html;
  };
  return html => {
    const runs = [];
    for (const piece of html.split(VERSE_START)) {
      const verse = piece.match(VERSE_NAME);
      if (verse) {
        marked = Number(verse[1]) === Number(chapterNumber) &&
          ranges.some(({ start, end }) => verse[2] >= start && verse[2] <= end);
      }
      const last = runs.at(-1);
      if (last && last.marked === marked) last.html += piece;
      else runs.push({ marked, html: piece });
    }
    return runs.map(run => run.marked ? wrap(run.html) : run.html).join("");
  };
}

function typesetChapter(content, chapterNumber, markedRanges = []) {
  let verseCount = 0;
  const mark = createMarker(chapterNumber, markedRanges);
  const html = content
    .replace(VERSE_ANCHOR, (match, chapter, verse) => {
      verseCount += 1;
      const sameChapter = Number(chapter) === Number(chapterNumber);
      const label = sameChapter ? verse : `${chapter}:${verse}`;
      const name = sameChapter ? `Verse ${verse}` : `Chapter ${chapter} verse ${verse}`;
      return `<a class="verse-number" name="${chapter}:${verse}" id="${chapter}:${verse}" href="#${chapter}:${verse}" aria-label="${name}">${label}</a>`;
    })
    .replace(PARAGRAPH, (match, inner) => {
      const lines = inner.split("\n").map(line => line.trim()).filter(Boolean);
      if (lines.length < 2) return `<p>${mark(inner)}</p>`;
      return `<p class="poetry">${lines.map(line => `<span class="line">${mark(line)}</span>`).join("\n")}</p>`;
    });
  return { content: html, verseCount };
}

module.exports = { typesetChapter };
