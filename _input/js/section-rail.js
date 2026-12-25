// Marks the section being read in the list beside the text on chapter and About pages.
// Wrapped so its names stay apart from those in scroll-progress.js.
(() => {
  const links = [...document.querySelectorAll("[data-section-rail] a")];
  const headings = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  const rail = document.querySelector("[data-section-rail]");
  const page = document.documentElement;
  const START = 160; // a section starts once its heading is this near the top
  const ENDING = 300; // the last stretch of the page, see currentIndex
  let chosen = -1; // a section picked from the list, until the reader scrolls
  let marked = -1;
  let waiting = false;

  function currentIndex() {
    if (chosen >= 0) return chosen;
    // Headings near the end can never reach the top, so over the last stretch
    // the starting line moves down to the bottom of the window.
    const left = page.scrollHeight - page.clientHeight - window.scrollY;
    const ending = window.scrollY > 0 ? Math.max(0, 1 - left / ENDING) : 0;
    const line = START + (page.clientHeight - START) * ending;
    const next = headings.findIndex(heading => heading.getBoundingClientRect().top > line);
    return next < 0 ? headings.length - 1 : Math.max(0, next - 1);
  }

  function update() {
    waiting = false;
    const current = currentIndex();
    if (current === marked) return;
    links[marked]?.removeAttribute("aria-current");
    links[current].setAttribute("aria-current", "true");
    marked = current;
    // Keep the marked section in view when the rail is too long for the window.
    const box = rail.getBoundingClientRect();
    const item = links[current].getBoundingClientRect();
    if (item.top < box.top) rail.scrollTop -= box.top - item.top + 48;
    else if (item.bottom > box.bottom) rail.scrollTop += item.bottom - box.bottom + 48;
  }

  function schedule() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(update);
  }

  links.forEach((link, index) => link.addEventListener("click", () => {
    chosen = index;
    schedule();
  }));
  for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    addEventListener(type, () => { chosen = -1; }, { passive: true });
  }
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  update();
})();
