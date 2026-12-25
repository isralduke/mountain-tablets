const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { FAVICON_DIR, faviconPath, imageExtension } = require("../lib/favicons.js");

test("favicons are found by site name, with or without www", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "favicons-"));
  fs.writeFileSync(path.join(directory, "example.com.ico"), "");
  assert.equal(faviconPath("https://www.example.com/page", directory), "/images/favicons/example.com.ico");
  assert.equal(faviconPath("https://example.com/", directory), "/images/favicons/example.com.ico");
  assert.equal(faviconPath("https://other.example.com/", directory), null);
  fs.rmSync(directory, { recursive: true });
});

test("every saved favicon is an image of the type its name says", () => {
  assert.equal(imageExtension(Buffer.from("<!DOCTYPE html>")), null);
  for (const file of fs.readdirSync(FAVICON_DIR).filter(file => !file.startsWith("."))) {
    assert.equal(imageExtension(fs.readFileSync(path.join(FAVICON_DIR, file))), path.extname(file).slice(1), file);
  }
});
