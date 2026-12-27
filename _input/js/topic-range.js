// Chart of how often one topic refers to each book of the Bible. The home page
// shows a random topic, and a button picks another; a topic page charts only its
// own. Each bar is one link, to the book's first reference on the topic's page.
// The data is embedded in the page; see topicRange in lib/topicVerses.js.
const root = document.querySelector("[data-topic-range]");
const { books, topics } = JSON.parse(root.querySelector("[data-range-data]").textContent);
const randomButton = root.querySelector("[data-range-shuffle]");
let current;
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

// One bar, with its total inside. Screen readers get the hidden text instead.
function barLink(topic, book, [, total, id]) {
  const count = element("span", "range-total", String(total));
  count.setAttribute("aria-hidden", "true");
  const link = element("a", "range-fill", count,
    element("span", "visually-hidden", `${book.title}, ${plural(total, "reference")}`));
  link.href = `${topic.url}#${id}`;
  link.style.setProperty("--count", total);
  return link;
}

// One layout of the chart: vertical bars on wide screens, rows on narrow ones.
// Both are built and CSS shows the one that fits.
function buildChart(className, topic) {
  const rows = new Map(topic.books.map(row => [row[0], row]));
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
      const name = element("span", "range-name", shortName(book.title));
      name.title = book.title;
      // Screen readers get the link's text in place of the short name.
      name.setAttribute("aria-hidden", "true");
      bars.append(element("div", "range-bar", name,
        element("span", "range-track", barLink(topic, book, row))));
    }
    const group = element("div", "range-testament", element("p", "range-label", testament.name), bars);
    group.style.setProperty("--empty", empty);
    view.append(group);
  }
  const chartView = element("div", className, view);
  chartView.style.setProperty("--most", Math.max(...topic.books.map(row => row[1])));
  return chartView;
}

// --- Topics ------------------------------------------------------------------

function select(topic) {
  current = topic;
  const total = topic.books.reduce((sum, row) => sum + row[1], 0);

  if (title) {
    title.querySelector("span").textContent = topic.title;
    title.href = topic.url;
  }
  count.textContent = `${plural(total, "reference")} in ${plural(topic.books.length, "book")}.`;

  chart.replaceChildren(
    buildChart("range-columns", topic),
    buildChart("range-rows", topic),
  );
}

function selectRandom() {
  const others = topics.filter(topic => topic !== current);
  if (others.length) select(others[Math.floor(Math.random() * others.length)]);
}

if (randomButton) {
  selectRandom();
  randomButton.addEventListener("click", selectRandom);
} else {
  select(topics[0]);
}
root.querySelector("[data-range-view]").hidden = false;

// --- Links to a reference on a topic page -------------------------------------

// Opens the list that holds a reference, if that list is closed.
function openListAround(hash) {
  const target = document.getElementById(decodeURIComponent(hash.slice(1)));
  const list = target?.closest("[data-collapsible]:not([data-open])");
  if (list && target.closest("[data-extra]")) document.querySelector(`[data-toggle][aria-controls="${list.id}"]`).click();
  return target;
}

// Arriving from the home page, or going back: by now the chart has pushed the
// reference down, or it was in a closed list, so go to it again.
function goToReference() {
  const target = openListAround(location.hash);
  if (!target?.matches(".ref")) return;
  target.scrollIntoView();
  target.focus({ preventScroll: true });
}
goToReference();
chart.addEventListener("click", event => {
  const link = event.target.closest(".range-fill");
  if (link?.pathname === location.pathname) openListAround(link.hash);
});
addEventListener("hashchange", goToReference);
