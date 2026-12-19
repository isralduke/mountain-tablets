const { Parser } = require("htmlparser2");

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-");
}

function processHeadings(content) {
  const headings = [];
  const usedIds = new Set();
  let currentHeading;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (attributes.id !== undefined) usedIds.add(attributes.id);
      if (name !== "h2") return;
      currentHeading = {
        title: "",
        id: attributes.id,
        insertionIndex: content[parser.endIndex - 1] === "/"
          ? parser.endIndex - 1
          : parser.endIndex,
      };
      headings.push(currentHeading);
    },
    ontext(text) {
      if (currentHeading) currentHeading.title += text;
    },
    onclosetag(name) {
      if (name === "h2") currentHeading = undefined;
    },
  });
  parser.end(content);

  const parts = [];
  let cursor = 0;
  for (const heading of headings) {
    heading.title = heading.title.trim();
    if (heading.id !== undefined) continue;

    const baseId = slugify(heading.title) || "section";
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
    usedIds.add(id);
    heading.id = id;

    // Insert IDs without reserializing or reformatting the original HTML.
    parts.push(content.slice(cursor, heading.insertionIndex), ` id="${id}"`);
    cursor = heading.insertionIndex;
  }
  parts.push(content.slice(cursor));

  return {
    content: parts.join(""),
    headings: headings.map(({ title, id }) => ({ title, id })),
  };
}

module.exports = { processHeadings };
