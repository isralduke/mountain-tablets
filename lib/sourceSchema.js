const { groupVerses, normalizeVerseEntry } = require("./verseRefs.js");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FIELDS = {
  home: ["title", "layout", "description"],
  topic: ["uuid", "title", "verses", "resources", "description", "keywords"],
  topicsIndex: ["uuid", "title", "layout", "description"],
  bookIndex: ["uuid", "title", "layout", "order", "description"],
  chapter: ["uuid", "title", "topics", "resources", "other", "description"],
  resource: ["uuid", "title", "url", "source", "note", "image"],
  topicDirectory: ["tags", "layout"],
  bookDirectory: ["tags", "layout", "order"],
};

function validateSourceData(data, kind, source) {
  function fail(field, expected) {
    throw new Error(`${source}: ${field}: expected ${expected}`);
  }
  function object(value, field, allowed) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      fail(field, "an object");
    }
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) fail(`${field}.${key}`, "a documented field (unknown field)");
    }
  }
  function text(value, field) {
    if (typeof value !== "string" || !value.trim()) fail(field, "a nonempty string");
  }
  function uuid(value, field) {
    if (typeof value !== "string" || !UUID.test(value)) fail(field, "a valid UUID");
  }
  function note(value, field) {
    if (value !== undefined && value !== null && typeof value !== "string") {
      fail(field, "a string or null");
    }
  }
  function list(value, field) {
    if (!Array.isArray(value)) fail(field, "a list");
  }
  function positiveInteger(value, field) {
    if (!Number.isSafeInteger(value) || value < 1) fail(field, "a positive integer");
  }
  function linkFields(entry, field) {
    if ((entry.file === undefined) !== (entry.fragment === undefined)) {
      fail(field, "both generated file and fragment fields, or neither");
    }
    if (entry.file !== undefined) {
      if (typeof entry.file !== "string" || !/^\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\/0*[1-9]\d*$/.test(entry.file)) {
        fail(`${field}.file`, "a generated book-folder/chapter path without an extension");
      }
      if (typeof entry.fragment !== "string" || !/^[1-9]\d*:[1-9]\d*$/.test(entry.fragment)) {
        fail(`${field}.fragment`, "a generated chapter:verse anchor");
      }
    }
  }
  function verse(entry, field) {
    try {
      normalizeVerseEntry(entry);
    } catch (error) {
      fail(field, error.message);
    }
    if (typeof entry === "string") {
      text(entry, field);
      return;
    }
    object(entry, field, ["ref", "note", "targets", "file", "fragment"]);
    text(entry.ref, `${field}.ref`);
    note(entry.note, `${field}.note`);
    linkFields(entry, field);
    if (entry.targets !== undefined) {
      entry.targets.forEach((target, index) => {
        const targetField = `${field}.targets[${index}]`;
        object(target, targetField, ["ref", "file", "fragment"]);
        text(target.ref, `${targetField}.ref`);
        linkFields(target, targetField);
      });
    }
  }

  if (!Object.hasOwn(FIELDS, kind)) fail("kind", "a supported source type");
  object(data, "frontmatter", FIELDS[kind]);
  if (!["home", "topicDirectory", "bookDirectory"].includes(kind)) uuid(data.uuid, "uuid");
  if (!["topicDirectory", "bookDirectory"].includes(kind)) {
    if (kind === "chapter") {
      if (typeof data.title === "string") {
        if (!/^0*[1-9]\d*$/.test(data.title)) fail("title", "a positive chapter number, optionally zero-padded");
        positiveInteger(Number(data.title), "title");
      } else {
        positiveInteger(data.title, "title");
      }
    } else {
      text(data.title, "title");
    }
  }
  if (data.description !== undefined && typeof data.description !== "string") {
    fail("description", "a string");
  }
  const layouts = {
    home: "home.njk", topicsIndex: "topics.njk", bookIndex: "book.njk",
    topicDirectory: "topic.njk", bookDirectory: "chapter.njk",
  };
  if (Object.hasOwn(layouts, kind) && data.layout !== layouts[kind]) {
    fail("layout", layouts[kind]);
  }
  if (kind === "bookIndex" || kind === "bookDirectory") positiveInteger(data.order, "order");
  if (kind === "bookDirectory") text(data.tags, "tags");
  if (kind === "topicDirectory" && data.tags !== "topic") fail("tags", "topic");

  if (kind === "topic") {
    for (const [index, { group, refs }] of groupVerses(data.verses, source).entries()) {
      refs.forEach((entry, entryIndex) => verse(entry, `verses[${index}].${group}[${entryIndex}]`));
    }
  }
  if (kind === "topic" && data.keywords !== undefined && typeof data.keywords !== "string") {
    list(data.keywords, "keywords");
    data.keywords.forEach((word, index) => text(word, `keywords[${index}]`));
  }
  if (["topic", "chapter"].includes(kind) && data.resources !== undefined) {
    list(data.resources, "resources");
    data.resources.forEach((resource, index) => {
      object(resource, `resources[${index}]`, ["uuid"]);
      uuid(resource.uuid, `resources[${index}].uuid`);
    });
  }
  if (kind === "chapter") {
    if (data.other !== undefined && typeof data.other !== "string") fail("other", "a legacy string");
    if (data.topics !== undefined) {
      list(data.topics, "topics");
      data.topics.forEach((entry, index) => {
        if (typeof entry !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)* [1-9]\d*:[1-9]\d*(?:[-–][1-9]\d*)?$/.test(entry)) {
          fail(`topics[${index}]`, "a generated topic-slug chapter:verse entry, optionally with a verse range");
        }
      });
    }
  }
  if (kind === "resource") {
    text(data.source, "source");
    text(data.url, "url");
    let url;
    try {
      url = new URL(data.url);
    } catch {
      fail("url", "an absolute HTTP(S) URL");
    }
    if (!["http:", "https:"].includes(url.protocol)) fail("url", "an absolute HTTP(S) URL");
    note(data.note, "note");
    if (data.image !== undefined &&
      (typeof data.image !== "string" || !/^\/images\/resources\/[a-z0-9-]+\.(?:jpg|png|webp)$/.test(data.image))) {
      fail("image", "a /images/resources/ path to a JPG, PNG, or WebP file");
    }
  }
}

function validateSourceRecords(records) {
  const uuids = new Map();
  const resources = new Set();
  for (const { data, kind, source } of records) {
    validateSourceData(data, kind, source);
    if (data.uuid !== undefined) {
      const key = data.uuid.toLowerCase();
      if (uuids.has(key)) {
        throw new Error(`${source}: uuid: duplicates ${uuids.get(key)}`);
      }
      uuids.set(key, source);
      if (kind === "resource") resources.add(key);
    }
  }
  for (const { data, kind, source } of records) {
    if (!["topic", "chapter"].includes(kind)) continue;
    for (const [index, resource] of (data.resources || []).entries()) {
      if (!resources.has(resource.uuid.toLowerCase())) {
        throw new Error(`${source}: resources[${index}].uuid: no resource record matches ${resource.uuid}`);
      }
    }
  }
}

module.exports = { validateSourceData, validateSourceRecords };
