const assert = require("node:assert/strict");
const test = require("node:test");
const { processHeadings } = require("../lib/headings.js");

test("headings share generated IDs with navigation while preserving markup", () => {
  const result = processHeadings('<p>Before</p>\n<h2 class="section">The <em>First</em> Sign!</h2>');
  assert.deepEqual(result, {
    content: '<p>Before</p>\n<h2 class="section" id="the-first-sign">The <em>First</em> Sign!</h2>',
    headings: [{ title: "The First Sign!", id: "the-first-sign" }],
  });
});

test("headings preserve custom IDs and decode text and attribute entities", () => {
  const content = '<h2 ID = \'first&amp;sign\' title="a > b">Signs &amp; Wonders</h2>\n'
    + '<h2 id=second>Next</h2>\n<h2 data-id="not-an-id">Last</h2>';
  assert.deepEqual(processHeadings(content), {
    content: content.replace('data-id="not-an-id"', 'data-id="not-an-id" id="last"'),
    headings: [
      { title: "Signs & Wonders", id: "first&sign" },
      { title: "Next", id: "second" },
      { title: "Last", id: "last" },
    ],
  });
});

test("generated IDs avoid repeated headings and existing IDs anywhere in the content", () => {
  const result = processHeadings('<h2>Sign</h2><h2>Sign</h2>'
    + '<h2 id="sign">Custom</h2><p id="sign-2">Reserved</p><h2>Sign</h2>');
  assert.deepEqual(result.headings, [
    { title: "Sign", id: "sign-3" },
    { title: "Sign", id: "sign-4" },
    { title: "Custom", id: "sign" },
    { title: "Sign", id: "sign-5" },
  ]);
  assert.equal(result.content, '<h2 id="sign-3">Sign</h2><h2 id="sign-4">Sign</h2>'
    + '<h2 id="sign">Custom</h2><p id="sign-2">Reserved</p><h2 id="sign-5">Sign</h2>');
});

test("headings handle multiline text and punctuation-only titles without matching comments", () => {
  const result = processHeadings('<!-- <h2>Not a heading</h2> -->'
    + '<h2>First\nSign</h2><h2>!!!</h2><h2>???</h2>');
  assert.deepEqual(result.headings, [
    { title: "First\nSign", id: "first-sign" },
    { title: "!!!", id: "section" },
    { title: "???", id: "section-2" },
  ]);
  assert.deepEqual(processHeadings(""), { content: "", headings: [] });
});
