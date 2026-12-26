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

const span = (number, text) => `<span class="verse" data-verse="${number}">${text}</span>`;

test("only topic verses are wrapped, and nothing is highlighted in the page itself", () => {
  const { content } = typesetChapter(
    `<p>${verse(1, "One.")} ${verse(2, "Two.")} ${verse(3, "Three.")}</p>`, 5, [{ start: 2, end: 2 }]
  );
  assert.equal(plain(content), `<p>[1]One. ${span(2, "[2]Two. ")}[3]Three.</p>`);
  assert.doesNotMatch(content, /<mark|is-linked/);
});

test("each topic verse range gets one link target at its first verse", () => {
  const { content } = typesetChapter(`<p>${verse(1, "One.")} ${verse(2, "Two.")}</p>`, 5,
    [{ start: 1, end: 2 }, { start: 1, end: 2 }, { start: 1, end: 4 }, { start: 2, end: 2 }]);
  assert.deepEqual([...content.matchAll(/class="verse-range" id="([^"]+)"/g)].map(match => match[1]), ["5:1-2", "5:1-4"]);
  assert(content.indexOf('id="5:1"') < content.indexOf('id="5:1-2"'));
});

test("a topic verse continues across poetry lines and paragraphs", () => {
  const { content } = typesetChapter(
    `<p>${verse(1, "One,")}\nstill one.</p>\n<p>More of one. ${verse(2, "Two.")}</p>`, 5, [{ start: 1, end: 1 }]
  );
  assert.equal(plain(content), `<p class="poetry"><span class="line">${span(1, "[1]One,")}</span>\n` +
    `<span class="line">${span(1, "still one.")}</span></p>\n<p>${span(1, "More of one. ")}[2]Two.</p>`);
});

test("wrapping never cuts through an inline element or matches another chapter's verse", () => {
  const split = `<p>${verse(1, "One, <em>both")} ${verse(2, "verses</em>.")}</p>`;
  assert.doesNotMatch(typesetChapter(split, 5, [{ start: 1, end: 1 }]).content, /data-verse/);
  assert.doesNotMatch(typesetChapter(`<p>${verse(1, "One.")}</p>`, 6, [{ start: 1, end: 1 }]).content, /data-verse/);
});

test("verses are highlighted only for readers who followed a topic's link", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const script = fs.readFileSync(path.resolve(__dirname, "../_input/js/verse-highlight.js"), "utf8");
  const origin = "https://mountaintablets.com";
  function visit(hash, referrer) {
    const listeners = {};
    const location = { hash, origin };
    const links = ["#12:2", "#12:9-14"].map(target => ({
      hash: target, addEventListener(name, listener) { this[name] = listener; },
    }));
    // As in a browser: hashchange fires only when the address changes.
    const go = target => {
      if (location.hash === target) return;
      location.hash = target;
      listeners.hashchange();
    };
    const choose = link => { link.click(); go(link.hash); };
    const verses = [1, 2, 9, 10, 14, 15].map(number => {
      const classes = new Set();
      return { dataset: { verse: String(number) }, classes,
        classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) } };
    });
    vm.runInNewContext(script, {
      URL, location,
      document: { referrer, querySelectorAll: selector => selector === "[data-verse]" ? verses : links },
      window: { addEventListener(name, listener) { listeners[name] = listener; } },
    });
    const linked = () => verses.filter(item => item.classes.has("is-linked")).map(item => Number(item.dataset.verse));
    return { linked, links, go, choose };
  }
  const topic = `${origin}/topics/passover/`;
  const range = visit("#12:2-14", topic);
  assert.deepEqual(range.linked(), [2, 9, 10, 14]);
  range.go("#12:1");
  assert.deepEqual(range.linked(), []);
  assert.deepEqual(visit("#12:9", topic).linked(), [9]);
  assert.deepEqual(visit("#12:9", `${origin}/`).linked(), [9]);
  assert.deepEqual(visit("", topic).linked(), []);
  for (const referrer of ["", `${origin}/books/02-exodus/11/`, "https://example.com/topics/passover/"]) {
    assert.deepEqual(visit("#12:2-14", referrer).linked(), []);
  }

  // Verses chosen on a topic card in the chapter itself.
  const chapter = visit("", "");
  assert.deepEqual(chapter.linked(), []);
  chapter.choose(chapter.links[1]);
  assert.deepEqual(chapter.linked(), [9, 10, 14]);
  chapter.choose(chapter.links[0]);
  assert.deepEqual(chapter.linked(), [2]);
  chapter.go("#12:9");
  assert.deepEqual(chapter.linked(), []);
  const already = visit("#12:2", "");
  already.choose(already.links[0]);
  assert.deepEqual(already.linked(), [2]);
});

test("overlapping verse ranges merge, and ranges that only touch stay apart", () => {
  const { mergeVerses } = require("../lib/topicVerses.js");
  const merge = (...ranges) => mergeVerses(ranges.map(([start, end]) => ({ start, end })))
    .map(({ start, end }) => [start, end]);
  assert.deepEqual(merge([1, 18], [12, 18]), [[1, 18]]);
  assert.deepEqual(merge([1, 7], [5, 5], [18, 18]), [[1, 7], [18, 18]]);
  assert.deepEqual(merge([1, 5], [4, 9], [9, 12]), [[1, 12]]);
  assert.deepEqual(merge([2, 5], [6, 8]), [[2, 5], [6, 8]]);
  assert.deepEqual(mergeVerses(), []);
});
