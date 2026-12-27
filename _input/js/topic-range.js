// Chart of how often one topic refers to each book of the Bible. The home page
// offers a choice of topics; a topic page charts only its own. Each segment of
// a bar links to one reference, and a tooltip shows that reference's note.
// The data is embedded in the page; see topicRange in lib/topicVerses.js.
const root = document.querySelector("[data-topic-range]");
const { books, topics } = JSON.parse(root.querySelector("[data-range-data]").textContent);
const topicList = root.querySelector("[data-range-topics]");
const title = root.querySelector("[data-range-title]");
const count = root.querySelector("[data-range-count]");
const chart = root.querySelector("[data-range-chart]");

const testaments = [
  { name: "Tanakh (Old Testament)", books: books.filter(book => book.order <= 39) },
  { name: "New Testament", books: books.filter(book => book.order > 39) },
];
const shortNames = { Judges: "Jdg", Philippians: "Php", Philemon: "Phm" };
const shortName = name => shortNames[name] || name.replace(/^(\d )?(.{3}).*$/, "$1$2");
const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

function element(name, className, ...children) {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

// One reference. Only the first in each bar is a Tab stop; the arrow keys reach
// the rest, so a topic with hundreds of references stays quick to Tab past.
function segment(book, [path, chapterVerse, note], index) {
  const reference = `${book.title} ${chapterVerse.replace("-", "–")}`;
  const link = element("a", "range-segment",
    element("span", "visually-hidden", note ? `${reference}: ${note}` : reference));
  link.href = `/books/${book.folder}/${path}#${chapterVerse}`;
  link.tabIndex = index ? -1 : 0;
  link.reference = reference;
  link.note = note;
  return link;
}

// One layout of the chart: vertical bars on wide screens, rows on narrow ones.
// Both are built and CSS shows the one that fits.
function buildChart(className, rows) {
  const view = element("div", "range-testaments");
  for (const testament of testaments) {
    const bars = element("div", "range-bars");
    let empty = 0;
    for (const book of testament.books) {
      const row = rows.get(book.order);
      if (!row) {
        empty += 1;
        const stub = element("span", "range-empty");
        stub.setAttribute("aria-hidden", "true");
        stub.title = book.title;
        bars.append(stub);
        continue;
      }
      const references = row[1];
      const total = references.length;
      const segments = element("span", "range-segments", ...references.map((reference, index) =>
        segment(book, reference, index)));
      const name = element("span", "range-name", shortName(book.title));
      const count = element("span", "range-total", String(total));
      name.title = book.title;
      // Screen readers get the group's label in place of the short name and count.
      name.setAttribute("aria-hidden", "true");
      count.setAttribute("aria-hidden", "true");
      const bar = element("div", "range-bar", name, element("span", "range-track", segments, count));
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", `${book.title}, ${plural(total, "reference")}`);
      bars.append(bar);
    }
    const group = element("div", "range-testament", element("p", "range-label", testament.name), bars);
    group.style.setProperty("--empty", empty);
    view.append(group);
  }
  return element("div", className, view);
}

// While a chart is too big for its box it can be focused, so the arrow keys
// scroll it. Otherwise that would be a Tab stop that does nothing.
function updateScrolling() {
  for (const view of chart.querySelectorAll(".range-columns, .range-rows")) {
    if (view.scrollWidth > view.clientWidth || view.scrollHeight > view.clientHeight) {
      view.tabIndex = 0;
      view.setAttribute("role", "group");
      view.setAttribute("aria-label", `${chart.topicTitle}, verses by book chart, scrollable`);
    } else {
      for (const name of ["tabindex", "role", "aria-label"]) view.removeAttribute(name);
    }
  }
}

// --- Tooltip ---------------------------------------------------------------

// Hidden from screen readers, which get the same words from each link.
const tooltip = element("div", "range-tooltip");
tooltip.setAttribute("aria-hidden", "true");
tooltip.hidden = true;
let shown = null;	// the segment the tooltip describes
let hideTimer = 0;

function showTooltip(link) {
  clearTimeout(hideTimer);
  hideTimer = 0;
  if (shown === link) return;
  shown?.classList.remove("is-shown");
  shown = link;
  link.classList.add("is-shown");
  tooltip.replaceChildren(element("strong", "", link.note ? `${link.reference}:` : link.reference));
  if (link.note) tooltip.append(` ${link.note}`);
  tooltip.hidden = false;
  placeTooltip();
}

function hideTooltip() {
  clearTimeout(hideTimer);
  hideTimer = 0;
  shown?.classList.remove("is-shown");
  shown = null;
  tooltip.hidden = true;
}

// The delay leaves time to move the pointer onto the tooltip.
function hideTooltipSoon() {
  if (!shown || hideTimer) return;
  hideTimer = setTimeout(() => {
    hideTimer = 0;
    const focused = chart.querySelector(".range-segment:focus-visible");
    if (focused) showTooltip(focused);
    else hideTooltip();
  }, 300);
}

// Wide charts: above and to one side of the segment, so the pointer can still
// move along the bar or across to the next one, with a tail from the nearest
// corner. Narrow charts, and wide ones with no room at either side: right above
// the segment, with a tail from the edge. Below it when there is no room above.
function placeTooltip() {
  if (!shown) return;
  const box = chart.getBoundingClientRect();
  const target = shown.getBoundingClientRect();
  const center = target.left + target.width / 2;
  tooltip.style.left = "0px";	// measure it at its full width
  const { offsetWidth: width, offsetHeight: height } = tooltip;
  const wide = Boolean(shown.closest(".range-columns"));
  let left, side, gap = 6;	// the corner tail reaches 8px, just onto the segment
  if (wide && target.right + gap + width <= box.right) {
    left = target.right + gap;
    side = "left";
  } else if (wide && target.left - gap - width >= box.left) {
    left = target.left - gap - width;
    side = "right";
  } else {
    // The edge tail stays clear of the round corners.
    gap = 8;
    left = Math.max(box.left, Math.min(center - 32, box.right - width));
    side = "edge";
    tooltip.style.setProperty("--tail-x", `${Math.max(30, Math.min(center - left, width - 30))}px`);
  }
  let top = target.top - gap - height;
  const below = top < 12;
  if (below) top = target.bottom + gap;
  tooltip.dataset.tail = `${below ? "top" : "bottom"}-${side}`;
  tooltip.style.left = `${left - box.left}px`;
  tooltip.style.top = `${top - box.top}px`;
}

const segmentAt = event => event.target.closest?.(".range-segment");

chart.addEventListener("pointerover", event => {
  if (event.pointerType === "touch") return;
  const link = segmentAt(event);
  if (link) showTooltip(link);
  else if (tooltip.contains(event.target)) {
    clearTimeout(hideTimer);
    hideTimer = 0;
  } else hideTooltipSoon();
});
chart.addEventListener("pointerleave", event => {
  if (event.pointerType !== "touch") hideTooltipSoon();
});

// Touch screens cannot hover: the first tap on a segment shows its note, and
// a second tap on the same segment opens the verse.
let firstTap = false;
document.addEventListener("pointerdown", event => {
  const link = segmentAt(event);
  firstTap = event.pointerType === "touch" && Boolean(link) && link !== shown;
  if (!link && !tooltip.contains(event.target)) hideTooltip();
});
chart.addEventListener("click", event => {
  const link = segmentAt(event);
  if (!link || !firstTap) return;
  firstTap = false;
  event.preventDefault();
  showTooltip(link);
});

chart.addEventListener("focusin", event => {
  const link = segmentAt(event);
  if (!link?.matches(":focus-visible")) return;
  showTooltip(link);
  requestAnimationFrame(placeTooltip);	// after the page scrolls to the segment
});
chart.addEventListener("focusout", event => {
  if (event.target === shown) hideTooltip();
});

// Up and down move through a bar, which starts at the bottom in the wide layout.
// Its segments run sideways in the narrow one, so left and right work there too.
chart.addEventListener("keydown", event => {
  const link = segmentAt(event);
  if (!link || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const links = [...link.parentElement.children];
  const index = links.indexOf(link);
  const sideways = Boolean(link.closest(".range-rows"));
  let next;
  if (event.key === (sideways ? "ArrowDown" : "ArrowUp") || (sideways && event.key === "ArrowRight")) next = index + 1;
  else if (event.key === (sideways ? "ArrowUp" : "ArrowDown") || (sideways && event.key === "ArrowLeft")) next = index - 1;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = links.length - 1;
  else return;
  event.preventDefault();
  const target = links[Math.max(0, Math.min(next, links.length - 1))];
  if (target === link) return;
  link.tabIndex = -1;
  target.tabIndex = 0;
  target.focus();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") hideTooltip();
});
// The tooltip follows its segment until that scrolls out of the chart.
chart.addEventListener("scroll", event => {
  if (!shown) return;
  const view = event.target.getBoundingClientRect();
  const target = shown.getBoundingClientRect();
  if (target.bottom < view.top || target.top > view.bottom || target.right < view.left || target.left > view.right) hideTooltip();
  else placeTooltip();
}, true);
addEventListener("pagehide", hideTooltip);

// --- Topics ------------------------------------------------------------------

function select(topic) {
  hideTooltip();
  const rows = new Map(topic.books.map(row => [row[0], row]));
  const totals = topic.books.map(row => row[1].length);

  if (title) {
    title.querySelector("span").textContent = topic.title;
    title.href = topic.url;
  }
  count.textContent = `${plural(totals.reduce((sum, total) => sum + total, 0), "reference")} in ${plural(rows.size, "book")}.`;

  chart.replaceChildren(
    buildChart("range-columns", rows),
    buildChart("range-rows", rows),
    tooltip,
  );
  chart.topicTitle = topic.title;
  updateScrolling();

  for (const button of topicList ? topicList.children : []) {
    button.setAttribute("aria-pressed", String(button.topic === topic));
  }
}

function offer(offered) {
  topicList.replaceChildren(...offered.map(topic => {
    const button = element("button", "chip", topic.title);
    button.type = "button";
    button.topic = topic;
    button.addEventListener("click", () => select(topic));
    return button;
  }));
  if (offered.length) select(offered[0]);
}

function randomTopics() {
  const current = new Set([...topicList.children].map(button => button.topic));
  let pool = topics.filter(topic => !current.has(topic));
  if (pool.length < 7) pool = [...topics];
  for (let index = 0; index < Math.min(7, pool.length); index++) {
    const other = index + Math.floor(Math.random() * (pool.length - index));
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  return pool.slice(0, 7);
}

if (topicList) {
  // Every load starts with seven random topics in place of the page's own links.
  offer(randomTopics());
  topicList.dataset.ready = "";
  root.querySelector("[data-range-shuffle]").addEventListener("click", () => offer(randomTopics()));
} else {
  select(topics[0]);
}
root.querySelector("[data-range-view]").hidden = false;
updateScrolling(); // now that the chart is showing and has a size
new ResizeObserver(() => {
  updateScrolling();
  placeTooltip();
}).observe(chart);
