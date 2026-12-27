const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const { buildOfflineFiles } = require("../lib/offline.js");

const root = path.resolve(__dirname, "..");

function makeSite(t, { date = "January 1, 2026", text = "Text" } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "offline-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const write = (name, contents) => {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), contents);
  };
  write("in/css/styles.css", "body {}");
  write("in/images/a.png", "image");
  write("out/index.html", `<p>${text}</p><p>Last updated <time datetime="x">${date}</time></p>`);
  write("out/topics/angels/index.html", "Angels");
  write("out/resources/empty/index.html", "");
  write("out/sw.js", "worker");
  write("out/pagefind/pagefind.js", "search");
  write("out/pagefind/pagefind-ui.js", "unused");
  write("out/offline/files/old.pack", "old");
  const release = buildOfflineFiles({
    input: path.join(folder, "in"), output: path.join(folder, "out"), updated: "2026-01-01", now: 1,
  });
  return { folder: path.join(folder, "out"), release };
}

// The same steps as unpack() in _input/js/offline.js.
function unpack(folder, pack) {
  const bytes = gunzipSync(fs.readFileSync(path.join(folder, pack.url)));
  const length = bytes.readUInt32BE(0);
  let start = 4 + length;
  return JSON.parse(bytes.subarray(4, start)).map(([url, type, size]) =>
    [url, type, bytes.subarray(start, start += size).toString()]);
}

test("offline files hold every page, asset and search file under its address", t => {
  const { folder, release } = makeSite(t);
  const [pages, search] = release.packs.map(pack => unpack(folder, pack));
  assert.deepEqual(pages.map(([url]) => url.replace(/\?v=[a-f0-9]{12}$/, "?v=")),
    ["/", "/topics/angels/", "/css/styles.css?v=", "/images/a.png"]);
  assert.deepEqual(pages[1], ["/topics/angels/", "text/html; charset=utf-8", "Angels"]);
  assert.deepEqual(search, [["/pagefind/pagefind.js", "text/javascript; charset=utf-8", "search"]]);
  assert.deepEqual(release.packs.map(pack => pack.files), [4, 1]);
  assert(!fs.existsSync(path.join(folder, "offline/files/old.pack")));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, "offline/files/latest.json"))), release);
});

test("only a change that readers can see counts as an update", t => {
  const { release } = makeSite(t);
  assert.equal(makeSite(t, { date: "January 2, 2026" }).release.version, release.version);
  const changed = makeSite(t, { text: "New text" }).release;
  assert.notEqual(changed.version, release.version);
  assert.notEqual(changed.packs[0].hash, release.packs[0].hash);
  assert.equal(changed.packs[1].hash, release.packs[1].hash); // search isn't downloaded again
});

test("the app manifest names icons that exist and starts at the launch address", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "_input/pwa/manifest.webmanifest")));
  assert.equal(manifest.short_name, "MT");
  assert.equal(manifest.start_url, "/?launch=app");
  for (const icon of manifest.icons) {
    const image = fs.readFileSync(path.join(root, "_input/pwa", icon.src));
    assert.equal(`${image.readUInt32BE(16)}x${image.readUInt32BE(20)}`, icon.sizes);
  }
});

// Runs the service worker with a pretend site and saved copy.
function startWorker({ site, saved }) {
  const source = fs.readFileSync(path.join(root, "_input/pwa/sw.js"), "utf8");
  const listeners = {};
  const record = { packs: [{ name: "pages", hash: "1" }] };
  const store = {
    match: async (address, options) => {
      const key = Object.keys(saved).find(url => url === address || (options && url.split("?")[0] === address));
      return key && new Response(saved[key]);
    },
  };
  const caches = {
    has: async () => true,
    open: async name => name === "offline-current" ? { match: async () => Response.json(record) } : store,
  };
  const quick = (run, wait, value) => setTimeout(run, wait / 100, value);
  new Function("caches", "fetch", "addEventListener", "location", "setTimeout", source)(
    caches, site, (name, run) => { listeners[name] = run; }, { origin: "https://example.com" }, quick);
  return (address, { mode = "navigate", cache = "default" } = {}) => {
    let answer = null;
    listeners.fetch({
      request: { url: `https://example.com${address}`, method: "GET", mode, cache },
      respondWith: value => { answer = value; },
    });
    return answer;
  };
}
const text = async answer => (await answer).text();

test("the service worker prefers the site and falls back to the saved copy", async () => {
  const saved = { "/": "saved home", "/topics/angels/": "saved angels", "/css/styles.css?v=1": "saved css" };
  let site = async () => new Response("site");
  const open = startWorker({ site: request => site(request), saved });

  assert.equal(await text(open("/")), "site");
  assert.equal(await text(open("/css/styles.css?v=1", { mode: "no-cors" })), "saved css");
  assert.equal(await text(open("/css/styles.css?v=2", { mode: "no-cors" })), "site");
  assert.equal(open("/offline/files/latest.json", { mode: "cors" }), null);

  site = async () => new Response("missing", { status: 404 });
  assert.equal(await text(open("/")), "missing");

  site = async () => { throw new TypeError("offline"); };
  assert.equal(await text(open("/topics/angels")), "saved angels");
  assert.equal(await text(open("/css/styles.css?v=2", { mode: "no-cors" })), "saved css");
  assert.match(await text(open("/unknown/")), /isn’t saved on this device/);

  // Just after a failure the copy comes first, unless the reader refreshes.
  site = async () => new Response("site");
  assert.equal(await text(open("/")), "saved home");
  assert.equal(await text(open("/", { cache: "no-cache" })), "site");
  assert.equal(await text(open("/")), "site");

  site = async () => new Response("broken", { status: 503 });
  assert.equal(await text(open("/")), "saved home");
});

test("the service worker does not wait long for a site that doesn't answer", async () => {
  const open = startWorker({ site: () => new Promise(() => {}), saved: { "/": "saved home" } });
  assert.equal(await text(open("/")), "saved home");
});
