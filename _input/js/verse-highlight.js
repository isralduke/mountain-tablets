// Highlights the verses named in the address (#12:5 or #12:1-14), but only for
// readers who followed a link from a topic page or the home page topic chart.
// Any other visit to the chapter, or a move to another verse, shows none.
const linkedVerses = location.hash.match(/^#\d+:(\d+)(?:-(\d+))?$/);
const previousPage = document.referrer ? new URL(document.referrer) : null;
const cameFromTopic = previousPage !== null && previousPage.origin === location.origin &&
  (previousPage.pathname === "/" || previousPage.pathname.startsWith("/topics/"));

if (linkedVerses && cameFromTopic) {
  const start = Number(linkedVerses[1]);
  const end = Number(linkedVerses[2] || start);
  const verses = [...document.querySelectorAll("[data-verse]")]
    .filter(({ dataset }) => dataset.verse >= start && dataset.verse <= end);
  for (const verse of verses) verse.classList.add("is-linked");
  window.addEventListener("hashchange", () => {
    for (const verse of verses) verse.classList.remove("is-linked");
  });
}
