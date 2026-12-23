for (const section of document.querySelectorAll("[data-book-section], [data-verse-section]")) {
  const isBookSection = section.hasAttribute("data-book-section");
  const list = section.querySelector(isBookSection ? ".book-grid" : "[data-verse-list]");
  const items = [...list.children];
  if (items.length <= 7) continue;

  const randomize = section.hasAttribute("data-randomize-verses");
  const preview = [...items];
  if (randomize) {
    for (let index = 0; index < 7; index++) {
      const randomIndex = index + Math.floor(Math.random() * (preview.length - index));
      [preview[index], preview[randomIndex]] = [preview[randomIndex], preview[index]];
    }
  }
  const previewItems = new Set(preview.slice(0, 7));

  const status = section.querySelector(isBookSection ? "[data-book-status]" : "[data-verse-status]");
  const name = isBookSection
    ? `${section.dataset.bookSection} books`
    : `verses in ${section.dataset.verseSection}`;

  function setExpanded(expanded, moveFocus) {
    const scrollPosition = expanded && moveFocus
      ? { left: window.scrollX, top: window.scrollY }
      : null;
    for (const item of items) item.hidden = !expanded && !previewItems.has(item);
    const oldControl = list.querySelector("[data-list-control]");
    if (oldControl) oldControl.remove();

    const control = document.createElement("li");
    control.dataset.listControl = "";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = expanded
      ? isBookSection ? "Show first 7" : `Hide (${items.length - 7})`
      : `Show all ${items.length}`;
    button.setAttribute("aria-controls", list.id);
    button.setAttribute("aria-expanded", String(expanded));
    button.addEventListener("click", () => setExpanded(!expanded, true));
    control.append(button);

    list.append(control);

    if (moveFocus) {
      button.focus({ preventScroll: true });
      status.textContent = expanded
        ? `All ${name} shown`
        : randomize ? `Showing 7 random ${name}` : `Showing only first 7 ${name}`;
      if (scrollPosition) window.scrollTo({ ...scrollPosition, behavior: "instant" });
    }
  }

  setExpanded(false, false);
}
