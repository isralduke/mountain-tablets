// Highlights the verses named in the address (#12:5 or #12:1-14), but only for
// readers who followed a link from a topic page or the home page topic chart,
// or who chose the verses on one of this chapter's topic cards.
// Any other visit to the chapter, or a move to another verse, shows none.
const previousPage = document.referrer ? new URL(document.referrer) : null;
const cameFromTopic = previousPage !== null && previousPage.origin === location.origin &&
  (previousPage.pathname === "/" || previousPage.pathname.startsWith("/topics/"));
let chosenVerses = cameFromTopic ? location.hash : "";

function highlightChosen() {
  const linked = location.hash === chosenVerses && chosenVerses.match(/^#\d+:(\d+)(?:-(\d+))?$/);
  const start = linked ? Number(linked[1]) : 0;
  const end = linked ? Number(linked[2] || start) : 0;
  for (const verse of document.querySelectorAll("[data-verse]")) {
    const number = Number(verse.dataset.verse);
    verse.classList.toggle("is-linked", number >= start && number <= end);
  }
}

highlightChosen();
window.addEventListener("hashchange", highlightChosen);
for (const link of document.querySelectorAll("[data-verse-link]")) {
  link.addEventListener("click", () => {
    chosenVerses = link.hash;
    // Covers verses already in the address, which bring no hashchange.
    highlightChosen();
  });
}
