// Chart of how often one topic refers to each book of the Bible. The home page
// offers a choice of topics; a topic page charts only its own.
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

// One layout of the chart: vertical bars on wide screens, rows on narrow ones.
// Both are built and CSS shows the one that fits.
function buildChart(className, topic, rows, largest) {
  const view = element("div", className);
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
      const [, total, path, reference] = row;
      const bar = element("span", "range-segments");
      for (let index = 0; index < total; index++) bar.append(element("span"));
      const name = element("span", "range-name", shortName(book.title));
      const track = element("span", "range-track", bar, element("span", "range-total", String(total)));
      // Screen readers get the full sentence in place of the short name and count.
      name.setAttribute("aria-hidden", "true");
      track.setAttribute("aria-hidden", "true");
      const link = element("a", "range-bar", name, track,
        element("span", "visually-hidden", `${book.title}, ${plural(total, "reference")}. Go to first reference of ${topic.title}`));
      link.href = `/books/${book.folder}/${path}`;
      link.style.setProperty("--share", total / largest);
      link.title = `${book.title}, ${plural(total, "reference")}. Opens ${book.title} ${reference}`;
      bars.append(link);
    }
    const group = element("div", "range-testament", element("p", "range-label", testament.name), bars);
    group.style.setProperty("--empty", empty);
    view.append(group);
  }
  return view;
}

// While the wide chart is too big for its box it can be focused, so the arrow
// keys scroll it. Otherwise that would be a Tab stop that does nothing.
function updateScrolling() {
  const view = chart.querySelector(".range-columns");
  if (!view) return;
  if (view.scrollWidth > view.clientWidth) {
    view.tabIndex = 0;
    view.setAttribute("role", "group");
    view.setAttribute("aria-label", `${chart.topicTitle}, verses by book chart, scrollable`);
  } else {
    for (const name of ["tabindex", "role", "aria-label"]) view.removeAttribute(name);
  }
}

function select(topic) {
  const rows = new Map(topic.books.map(row => [row[0], row]));
  const totals = topic.books.map(row => row[1]);
  const largest = Math.max(1, ...totals);

  if (title) {
    title.querySelector("span").textContent = topic.title;
    title.href = topic.url;
  }
  count.textContent = `${plural(totals.reduce((sum, total) => sum + total, 0), "reference")} in ${plural(rows.size, "book")}.`;

  // Bars share the width that the empty books leave, within limits.
  const barWidth = Math.floor((990 - (books.length - rows.size) * 5) / Math.max(1, rows.size)) - 2;
  chart.style.setProperty("--bar-width", `${Math.max(24, Math.min(44, barWidth))}px`);
  chart.style.setProperty("--column-gap", largest > 24 ? "1px" : "2px");
  chart.style.setProperty("--row-gap", largest > 60 ? "0px" : largest > 24 ? "1px" : "2px");
  chart.replaceChildren(
    buildChart("range-columns", topic, rows, largest),
    buildChart("range-rows", topic, rows, largest),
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
new ResizeObserver(updateScrolling).observe(chart);
