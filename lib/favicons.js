const fs = require("node:fs");
const path = require("node:path");

const FAVICON_DIR = path.join(__dirname, "../_input/images/favicons");
const EXTENSIONS = ["png", "ico", "jpg", "gif", "webp"];

const siteName = url => new URL(url).hostname.replace(/^www\./, "");

// The site path of the saved favicon for a URL's website, or null.
function faviconPath(url, directory = FAVICON_DIR) {
  const name = siteName(url);
  const extension = EXTENSIONS.find(ext => fs.existsSync(path.join(directory, `${name}.${ext}`)));
  return extension ? `/images/favicons/${name}.${extension}` : null;
}

// Judged by content, because sites mislabel icons and send error pages as 200s.
function imageExtension(bytes) {
  const hex = bytes.subarray(0, 12).toString("hex");
  if (hex.startsWith("89504e470d0a1a0a")) return "png";
  if (hex.startsWith("00000100")) return "ico";
  if (hex.startsWith("ffd8ff")) return "jpg";
  if (hex.startsWith("47494638")) return "gif";
  if (hex.startsWith("52494646") && hex.endsWith("57454250")) return "webp";
  return null;
}

module.exports = { FAVICON_DIR, siteName, faviconPath, imageExtension };
