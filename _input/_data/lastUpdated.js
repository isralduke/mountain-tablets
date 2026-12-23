const { execFileSync } = require("node:child_process");
const path = require("node:path");

module.exports = () => {
  const iso = execFileSync("git", ["log", "-1", "--format=%cI"], {
    cwd: path.resolve(__dirname, "../.."),
    encoding: "utf8",
  }).trim();
  const label = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
  return { iso, label };
};
