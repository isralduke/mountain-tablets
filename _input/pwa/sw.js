// Service worker: opens the copy of the site that js/offline.js saved when the
// site itself can't be reached. Pages come from the site whenever it answers, so
// readers who are online always get the newest one.

const WAIT = 3000; // how long to wait for the site before opening the saved copy
const REST = 30000; // after the site fails to answer, how long to use the copy first
let restUntil = 0;

// The caches that make up the saved copy; see js/offline.js.
async function savedCaches() {
  if (!await caches.has("offline-current")) return [];
  const record = await (await caches.open("offline-current")).match("/offline/current");
  if (!record) return [];
  const { packs } = await record.json();
  return Promise.all(packs.map(({ name, hash }) => caches.open(`offline-${name}-${hash}`)));
}

// { response, exact }: exact means the full address matched, ?v= included.
async function findSaved(url) {
  const stores = await savedCaches();
  const addresses = [url.pathname + url.search, url.pathname, `${url.pathname}/`];
  for (const address of addresses) {
    for (const store of stores) {
      const response = await store.match(address);
      if (response) return { response, exact: address === addresses[0] };
    }
  }
  // Another version of a style sheet or script is better than none.
  if (!url.searchParams.has("v")) return null;
  for (const store of stores) {
    const response = await store.match(url.pathname, { ignoreSearch: true });
    if (response) return { response, exact: false };
  }
  return null;
}

// Named by their contents, so a saved one is never out of date.
const neverChanges = url => url.searchParams.has("v") ||
  /^\/pagefind\/.*\.(pf_fragment|pf_index|pf_meta|pf_filter)$/.test(url.pathname);

function notSavedPage() {
  return new Response(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>You’re offline | Mountain Tablets</title>
<style>
	body { max-width: 32rem; margin: 0 auto; padding: 3rem 1.5rem; font: 1rem/1.5 system-ui, sans-serif; color: #3B404D; background: #F5F6F8; }
	a { color: #1849B5; }
	@media (prefers-color-scheme: dark) { body { color: #D3D8DF; background: #14213A; } a { color: inherit; } }
</style>
<h1>You’re offline</h1>
<p>This page isn’t saved on this device. When you’re connected again, <a href="">try this page again</a> or <a href="/offline/">save the site for offline reading</a>.</p>
</html>`, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function respond(request, url) {
  const isPage = request.mode === "navigate";
  const saved = await findSaved(url).catch(() => null);
  if (!saved) {
    if (!isPage) return fetch(request);
    return fetch(request).catch(notSavedPage);
  }
  if (saved.exact && neverChanges(url)) return saved.response;

  const refreshing = request.cache === "reload" || request.cache === "no-cache";
  if (Date.now() < restUntil && !refreshing) return saved.response;

  const answer = await Promise.race([
    fetch(request).catch(() => null),
    new Promise(resolve => setTimeout(resolve, WAIT, null)),
  ]);
  if (answer && answer.status < 500) {
    restUntil = 0;
    return answer;
  }
  restUntil = Date.now() + REST;
  return saved.response;
}

addEventListener("install", () => skipWaiting());
addEventListener("activate", event => event.waitUntil(clients.claim()));
addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/offline/files/")) return;
  event.respondWith(respond(event.request, url));
});
