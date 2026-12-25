#!/usr/bin/env node
// Saves the favicon of every website in _input/resources/ to
// _input/images/favicons/, named after the site (e.g. pbs.org.png), so topic
// pages never load anything from those sites. Sites that already have one are
// skipped; delete a file to fetch it again. Sites that refuse are listed and
// left alone: their cards show a plain globe, or you can save an icon by hand.
// Runs before every dev server and build, so a site that fails never stops them.
const fs = require("node:fs");
const path = require("node:path");
const matter = require("gray-matter");
const { Parser } = require("htmlparser2");
const { FAVICON_DIR, siteName, faviconPath, imageExtension } = require("../lib/favicons.js");

const RESOURCES_DIR = path.join(__dirname, "../_input/resources");
const MAX_BYTES = 200 * 1024;
const GOOD_SIZE = 56; // shown at 28px, doubled for sharp screens

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

// Icons the page names, smallest that is big enough first, then larger to smaller.
function iconLinks(html, base) {
  const icons = [];
  const parser = new Parser({
    onopentag(name, { rel = "", href, sizes = "" }) {
      const kinds = rel.toLowerCase().split(/\s+/);
      const apple = kinds.some(kind => kind.startsWith("apple-touch-icon"));
      if (name !== "link" || !href || !(apple || kinds.includes("icon"))) return;
      const size = parseInt(sizes, 10) || (apple ? 180 : 16);
      try { icons.push({ url: new URL(href, base).href, size }); } catch { /* bad address */ }
    },
  });
  parser.write(html);
  parser.end();
  const big = icons.filter(icon => icon.size >= GOOD_SIZE).sort((a, b) => a.size - b.size);
  const small = icons.filter(icon => icon.size < GOOD_SIZE).sort((a, b) => b.size - a.size);
  return [...big, ...small].map(icon => icon.url);
}

async function fetchFavicon(pageUrl) {
  const candidates = [];
  let problem;
  for (const url of [pageUrl, new URL("/", pageUrl).href]) {
    try {
      const response = await get(url);
      candidates.push(...iconLinks(await response.text(), response.url));
    } catch (error) { problem = error.message; }
    if (candidates.length) break;
  }
  candidates.push(new URL("/favicon.ico", pageUrl).href);
  for (const url of new Set(candidates)) {
    if (!/^https?:/.test(url)) continue;
    try {
      const bytes = Buffer.from(await (await get(url)).arrayBuffer());
      const extension = imageExtension(bytes);
      if (extension && bytes.length <= MAX_BYTES) return { bytes, extension };
      problem = "no usable image";
    } catch (error) { problem = error.message; }
  }
  throw new Error(problem);
}

async function main() {
  const sites = new Map();
  for (const file of fs.readdirSync(RESOURCES_DIR).filter(file => file.endsWith(".md"))) {
    const { url } = matter(fs.readFileSync(path.join(RESOURCES_DIR, file), "utf8")).data;
    // Videos show the YouTube logo instead.
    if (url && !/(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/.test(siteName(url))) sites.set(siteName(url), url);
  }
  fs.mkdirSync(FAVICON_DIR, { recursive: true });
  const missing = [...sites].filter(([, url]) => !faviconPath(url));
  const failed = [];
  await Promise.all(missing.map(async ([name, url]) => {
    try {
      const { bytes, extension } = await fetchFavicon(url);
      fs.writeFileSync(path.join(FAVICON_DIR, `${name}.${extension}`), bytes);
    } catch (error) { failed.push(`  ${name}: ${error.message}`); }
  }));
  console.log(`${sites.size} sites: ${sites.size - missing.length} already saved, ${missing.length - failed.length} added, ${failed.length} without a favicon.`);
  if (failed.length) console.log(failed.sort().join("\n"));
}

main();
