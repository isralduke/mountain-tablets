const assert = require("node:assert/strict");
const test = require("node:test");
const { typesetChapter } = require("../lib/typeset.js");

test("verse anchors keep their chapter:verse name and display the verse number", () => {
  const { content, verseCount } = typesetChapter(
    '<p><a name="3:1">3:1</a> One. <a name="3:2">3:2</a> Two.</p>', 3
  );
  assert.equal(verseCount, 2);
  assert.match(content, /<a class="verse-number" name="3:1" id="3:1">1<\/a> One\./);
  assert.match(content, /<a class="verse-number" name="3:2" id="3:2">2<\/a> Two\./);
});

test("an anchor from another chapter keeps its full label", () => {
  const { content } = typesetChapter('<p><a name="7:26">7:26</a> Carried over.</p>', 8);
  assert.match(content, /id="7:26">7:26<\/a>/);
});

test("paragraphs with line breaks become poetry lines; prose paragraphs are untouched", () => {
  const prose = '<p><a name="1:1">1:1</a> In the beginning.</p>';
  const poem = '<p><a name="23:1">23:1</a> The Lord is my shepherd,\nI lack nothing.</p>';
  const { content } = typesetChapter(`${prose}\n${poem}`, 23);
  assert.match(content, /<p><a class="verse-number"[^>]*>1:1<\/a> In the beginning\.<\/p>/);
  assert.match(content, /<p class="poetry"><span class="line"><a class="verse-number"[^>]*>1<\/a> The Lord is my shepherd,<\/span>\n<span class="line">I lack nothing\.<\/span><\/p>/);
});
