const assert = require("node:assert/strict");
const test = require("node:test");
const { validateSourceData, validateSourceRecords } = require("../lib/sourceSchema.js");

const topic = {
  uuid: "076755b8-f2fd-496e-9417-6ba6a8853531",
  title: "Example",
};
const resource = {
  uuid: "123e4567-e89b-12d3-a456-426614174000",
  title: "Example resource",
  url: "https://example.com/article",
  source: "Example",
  note: null,
};

test("schema permits authoring shorthand, directed references, and legacy resource metadata without mutation", () => {
  const data = {
    ...topic,
    verses: [
      { key_verses: [] },
      { "Custom group": [
        "Matthew 4:4",
        { ref: "Editorial placeholder", note: null, targets: [{ ref: "Deuteronomy 8:3" }] },
        { ref: "Matthew 4:4", file: "40-matthew/04", fragment: "4:4", targets: [] },
      ] },
    ],
    resources: [{ uuid: resource.uuid }],
  };
  const records = [
    { source: "topic.md", kind: "topic", data },
    { source: "resource.md", kind: "resource", data: resource },
  ];
  const before = structuredClone(records);
  validateSourceRecords(records);
  assert.deepEqual(records, before);
});

test("schema identifies unknown fields and malformed authored or generated verse fields", () => {
  for (const [entry, field] of [
    [{ ref: "" }, "ref"],
    [{ ref: "Matthew 4:4", note: 42 }, "note"],
    [{ ref: "Matthew 4:4", target: [] }, "target"],
    [{ ref: "Matthew 4:4", file: "40-matthew/04" }, "all_verses"],
    [{ ref: "Matthew 4:4", file: "40-matthew/04.md", fragment: "4:4" }, "file"],
    [{ ref: "Matthew 4:4", file: "40-matthew/000", fragment: "4:4" }, "file"],
    [{ ref: "Matthew 4:4", file: "40-matthew/04", fragment: "4:4-5" }, "fragment"],
    [{ ref: "Matthew 4:4", targets: [{ ref: "Deuteronomy 8:3", note: "Not supported" }] }, "targets[0].note"],
    [{ ref: "Matthew 4:4", targets: [{ ref: "" }] }, "targets[0].ref"],
    [{ ref: "Matthew 4:4", targets: [{ ref: "Deuteronomy 8:3", targets: [] }] }, "targets"],
  ]) {
    assert.throws(() => validateSourceData({
      ...topic, verses: [{ all_verses: [entry] }],
    }, "topic", "example.md"), error => {
      assert.match(error.message, /^example\.md: verses\[0\]\.all_verses\[0\]/);
      assert(error.message.includes(field), error.message);
      return true;
    });
  }
});

test("schema rejects missing required fields, wrong types, malformed backlinks, and non-web resource URLs", () => {
  for (const [data, kind, field] of [
    [{ title: "No UUID" }, "topic", "uuid"],
    [{ ...topic, uuid: "not-a-uuid" }, "topic", "uuid"],
    [{ ...topic, title: null }, "topic", "title"],
    [{ ...topic, resouces: [] }, "topic", "frontmatter.resouces"],
    [{ ...topic, resources: [{ uuid: resource.uuid, url: resource.url }] }, "topic", "resources[0].url"],
    [{ ...topic, resources: null }, "topic", "resources"],
    [{ ...topic, keywords: { omen: true } }, "topic", "keywords"],
    [{ ...topic, keywords: ["omen", 3] }, "topic", "keywords[1]"],
    [{ ...topic, title: "chapter one" }, "chapter", "title"],
    [{ ...topic, title: 0 }, "chapter", "title"],
    [{ ...topic, title: 1, topics: ["topic-without-anchor"] }, "chapter", "topics[0]"],
    [{ ...topic, title: "001", parent: "Genesis" }, "chapter", "frontmatter.parent"],
    [{ ...resource, source: "" }, "resource", "source"],
    [{ ...resource, url: "not a URL" }, "resource", "url"],
    [{ ...resource, url: "file:///tmp/article" }, "resource", "url"],
    [{ ...resource, note: [] }, "resource", "note"],
    [{ tags: "genesis", layout: "chapter.njk", order: "1" }, "bookDirectory", "order"],
  ]) {
    assert.throws(() => validateSourceData(data, kind, "example.md"), error => {
      assert(error.message.includes(`example.md: ${field}: expected`), error.message);
      return true;
    });
  }
});

test("UUID uniqueness is case-insensitive and topic resources must match resource records", () => {
  const records = [
    { source: "topic.md", kind: "topic", data: { ...topic, resources: [{ uuid: resource.uuid }] } },
    { source: "resource.md", kind: "resource", data: resource },
  ];
  assert.throws(() => validateSourceRecords([...records, {
    source: "duplicate.md", kind: "topic", data: { ...topic, uuid: topic.uuid.toUpperCase() },
  }]), /duplicate\.md: uuid: duplicates topic\.md/);
  assert.throws(() => validateSourceRecords(records.slice(0, 1)),
    /topic\.md: resources\[0\]\.uuid: no resource record matches/);
  assert.throws(() => validateSourceRecords([
    records[0],
    { source: "another-topic.md", kind: "topic", data: { ...topic, uuid: resource.uuid } },
  ]), /no resource record matches/);
  const chapter = { source: "24.md", kind: "chapter",
    data: { uuid: topic.uuid, title: 24, resources: [{ uuid: resource.uuid }] } };
  validateSourceRecords([chapter, records[1]]);
  assert.throws(() => validateSourceRecords([chapter]), /24\.md: resources\[0\]\.uuid: no resource record matches/);
});
