for (const section of document.querySelectorAll("[data-book-section]")) {
  const list = section.querySelector(".book-grid");
  const books = [...list.children];
  if (books.length <= 7) continue;

  const status = section.querySelector("[data-book-status]");
  const name = section.dataset.bookSection;

  function setExpanded(expanded, moveFocus) {
    for (const book of books.slice(7)) book.hidden = !expanded;
    const oldControl = list.querySelector("[data-book-control]");
    if (oldControl) oldControl.remove();

    const control = document.createElement("li");
    control.dataset.bookControl = "";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = expanded
      ? `Hide (${books.length - 7})`
      : `Show All ${books.length}`;
    button.setAttribute("aria-controls", list.id);
    button.setAttribute("aria-expanded", String(expanded));
    button.addEventListener("click", () => setExpanded(!expanded, true));
    control.append(button);

    if (expanded) list.append(control);
    else list.insertBefore(control, books[7]);

    if (moveFocus) {
      button.focus();
      status.textContent = expanded
        ? `All ${name} books shown`
        : `Showing only first 7 ${name} books`;
    }
  }

  setExpanded(false, false);
}
