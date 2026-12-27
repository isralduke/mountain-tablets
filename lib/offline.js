const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { gzipSync } = require("node:zlib");

// The whole site in two compressed files, which js/offline.js unpacks on the
// reader's device. "search" is apart from "pages" because it is the bigger one
// and changes only when the text of a chapter or topic does.

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

const hash = contents => createHash("sha256").update(contents).digest("hex").slice(0, 12);

// The date in the footer changes on every page with every commit, so on its own
// it does not count as an update.
const withoutDate = html => html.replace(/<p>Last updated <time[\s\S]*?<\/time><\/p>/, "");

function filesIn(folder) {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith("."))
    .map(entry => path.join(entry.parentPath, entry.name))
    .sort();
}

// [{ url, type, body }] for every file in a folder that is served from `base`.
function readFolder(folder, base) {
  return filesIn(folder).map(file => {
    const body = fs.readFileSync(file);
    const extension = path.extname(file).toLowerCase();
    let url = base + path.relative(folder, file).split(path.sep).join("/");
    if (extension === ".html") url = url.replace(/index\.html$/, "");
    // The same address that the versionedAsset filter writes in the pages.
    if (/^\/(css|js)\//.test(url)) url += `?v=${hash(body)}`;
    return { url, type: TYPES[extension] || "application/octet-stream", body };
  }).filter(file => file.body.length > 0); // resource records make empty pages
}

// gzip of: length of the list (4 bytes), the list as JSON, then every body.
function pack(files) {
  const list = Buffer.from(JSON.stringify(files.map(({ url, type, body }) => [url, type, body.length])));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(list.length);
  return gzipSync(Buffer.concat([length, list, ...files.map(file => file.body)]), { level: 9 });
}

function describe(name, files) {
  const contents = files.map(({ url, type, body }) =>
    `${url} ${hash(type.startsWith("text/html") ? withoutDate(body.toString()) : body)}`);
  return { name, hash: hash(contents.join("\n")), files: files.length };
}

// `input` is read for css, js and images, because the development server does
// not copy them to `output`.
function buildOfflineFiles({ input, output, updated, now = Date.now() }) {
  const target = path.join(output, "offline", "files");
  fs.rmSync(target, { recursive: true, force: true });

  const copied = ["css", "js", "images"];
  const pages = [
    ...readFolder(output, "/").filter(({ url }) =>
      !/^\/(pagefind|css|js|images)\//.test(url) && !/^\/(sw\.js|CNAME)$/.test(url)),
    ...copied.flatMap(name => readFolder(path.join(input, name), `/${name}/`)),
  ];
  // Pagefind also writes its own search boxes, which this site does not use.
  const search = readFolder(path.join(output, "pagefind"), "/pagefind/")
    .filter(({ url }) => !/(-ui\.(js|css)|-highlight\.js|wasm\.unknown\.pagefind)$/.test(url));

  fs.mkdirSync(target, { recursive: true });
  const packs = [["pages", pages], ["search", search]].map(([name, files]) => {
    const details = describe(name, files);
    const contents = pack(files);
    const file = `${name}-${details.hash}.pack`;
    fs.writeFileSync(path.join(target, file), contents);
    return { ...details, url: `/offline/files/${file}`, bytes: contents.length };
  });
  const release = { version: hash(packs.map(item => item.hash).join()), built: now, updated, packs };
  fs.writeFileSync(path.join(target, "latest.json"), JSON.stringify(release));
  return release;
}

module.exports = { buildOfflineFiles, hash };
