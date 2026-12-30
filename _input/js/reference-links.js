// Links to a reference card on a topic page, from its chapter map or from the
// home page's chart. The card may be in a list that is closed; see disclosure.js.

// Opens the list that holds a reference, if that list is closed.
function openListAround(hash) {
  const target = document.getElementById(decodeURIComponent(hash.slice(1)));
  const list = target?.closest("[data-collapsible]:not([data-open])");
  if (list && target.closest("[data-extra]")) document.querySelector(`[data-toggle][aria-controls="${list.id}"]`).click();
  return target;
}

// On arrival, and when going back or forward, the browser may have looked for
// the card while its list was closed, so go to it again.
function goToReference() {
  const target = openListAround(location.hash);
  if (!target?.matches(".ref")) return;
  target.scrollIntoView();
  target.focus({ preventScroll: true });
}
goToReference();
addEventListener("hashchange", goToReference);
document.querySelector(".chapter-map").addEventListener("click", event => {
  const link = event.target.closest("a");
  if (link) openListAround(link.hash);
});
