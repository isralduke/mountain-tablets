// Expands and collapses the list a button controls. CSS hides the list's
// [data-extra] items until it has data-open, so without scripts everything
// is visible and the button is not shown.
for (const button of document.querySelectorAll("[data-toggle]")) {
  const list = document.getElementById(button.getAttribute("aria-controls"));
  const more = button.textContent;

  button.addEventListener("click", () => {
    const open = list.toggleAttribute("data-open");
    button.setAttribute("aria-expanded", String(open));
    button.textContent = open ? button.dataset.less : more;
    // Collapsing a long list can leave the button far off screen.
    if (!open) button.scrollIntoView({ block: "nearest" });
  });
}
