const assert = require("node:assert/strict");
const test = require("node:test");
const { typesetChapter } = require("../lib/typeset.js");

test("verse anchors keep their chapter:verse name and display the verse number", () => {
  const { content, verseCount } = typesetChapter(
    '<p><a name="3:1">3:1</a> One. <a name="3:2">3:2</a> Two.</p>', 3
  );
  assert.equal(verseCount, 2);
  assert.match(content, /<a class="verse-number" name="3:1" id="3:1" href="#3:1" aria-label="Verse 1">1<\/a>One\./);
  assert.match(content, /<a class="verse-number" name="3:2" id="3:2" href="#3:2" aria-label="Verse 2">2<\/a>Two\./);
});

test("an anchor from another chapter keeps its full label", () => {
  const { content } = typesetChapter('<p><a name="7:26">7:26</a> Carried over.</p>', 8);
  assert.match(content, /id="7:26" href="#7:26" aria-label="Chapter 7 verse 26">7:26<\/a>/);
});

test("paragraphs with line breaks become poetry lines; prose paragraphs are untouched", () => {
  const prose = '<p><a name="1:1">1:1</a> In the beginning.</p>';
  const poem = '<p><a name="23:1">23:1</a> The Lord is my shepherd,\nI lack nothing.</p>';
  const { content } = typesetChapter(`${prose}\n${poem}`, 23);
  assert.match(content, /<p><a class="verse-number"[^>]*>1:1<\/a>In the beginning\.<\/p>/);
  assert.match(content, /<p class="poetry"><span class="line"><a class="verse-number"[^>]*>1<\/a>The Lord is my shepherd,<\/span>\n<span class="line">I lack nothing\.<\/span><\/p>/);
});

const plain = html => html.replace(/<a class="verse-number"[^>]*>(.*?)<\/a>/g, "[$1]");
const verse = (number, text) => `<a name="5:${number}">5:${number}</a> ${text}`;

test("neighbouring topic verses share one mark and other verses stay unmarked", () => {
  const { content } = typesetChapter(
    `<p>${verse(1, "One.")} ${verse(2, "Two.")} ${verse(3, "Three.")} ${verse(4, "Four.")}</p>`, 5,
    [{ start: 2, end: 2 }, { start: 3, end: 3 }]
  );
  assert.equal(plain(content), "<p>[1]One. <mark>[2]Two. [3]Three.</mark> [4]Four.</p>");
});

test("a marked verse continues across poetry lines and paragraphs", () => {
  const { content } = typesetChapter(
    `<p>${verse(1, "One,")}\nstill one.</p>\n<p>More of one. ${verse(2, "Two.")}</p>`, 5, [{ start: 1, end: 1 }]
  );
  assert.equal(plain(content), '<p class="poetry"><span class="line"><mark>[1]One,</mark></span>\n' +
    '<span class="line"><mark>still one.</mark></span></p>\n<p><mark>More of one.</mark> [2]Two.</p>');
});

test("marks never cut through an inline element or match another chapter's verse", () => {
  const split = `<p>${verse(1, "One, <em>both")} ${verse(2, "verses</em>.")}</p>`;
  assert.doesNotMatch(typesetChapter(split, 5, [{ start: 1, end: 1 }]).content, /<mark>/);
  assert.doesNotMatch(typesetChapter(`<p>${verse(1, "One.")}</p>`, 6, [{ start: 1, end: 1 }]).content, /<mark>/);
});
