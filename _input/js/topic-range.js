// The home page's chapter map of one topic. It shows a random topic, and a button
// picks another. The data is embedded in the page; see topicRange in
// lib/topicVerses.js. The map matches _includes/chapter-map.njk, which draws it
// on topic pages.
const root = document.querySelector("[data-topic-range]");
const { books, topics } = JSON.parse(root.querySelector("[data-range-data]").textContent);
let current;
const title = root.querySelector("[data-range-title]");
const count = root.querySelector("[data-range-count]");
const chart = root.querySelector("[data-range-chart]");
const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

function element(name, className, ...children) {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
const hiddenText = text => element("span", "visually-hidden", text);

// A reference, which links to its verses, or "…" for chapters without any.
function buildSquare(book, address) {
  const label = address ? address.split("#")[1].replace("-", "–") : "…";
  const text = element(address ? "span" : "i", "", label);
  text.setAttribute("aria-hidden", "true");
  if (!address) return text;
  const link = element("a", "", text, hiddenText(`${book.title} ${label}`));
  link.href = book.url + address;
  return link;
}

function buildMap(topic) {
  const map = element("div", "chapter-map");
  let testament;
  let list;
  for (const [index, squares] of topic.books) {
    const book = books[index];
    if (book.testament !== testament) {
      testament = book.testament;
      list = element("ul");
      list.setAttribute("role", "list");
      map.append(element("h3", "map-testament", testament), list);
    }
    const total = squares.filter(Boolean).length;
    list.append(element("li", "map-book",
      element("span", "map-name", `${book.title} (${total}`, hiddenText(total === 1 ? " reference" : " references"), ")"),
      element("span", "map-chapters", ...squares.map(address => buildSquare(book, address)))));
  }
  return map;
}

function select(topic) {
  current = topic;
  title.querySelector("span").textContent = topic.title;
  title.href = topic.url;
  count.textContent = `${plural(topic.references, "reference")} in ${plural(topic.chapters, "chapter")} of ${plural(topic.books.length, "book")}.`;
  chart.replaceChildren(buildMap(topic));
}

function selectRandom() {
  const others = topics.filter(topic => topic !== current);
  if (others.length) select(others[Math.floor(Math.random() * others.length)]);
}

selectRandom();
root.querySelector("[data-range-shuffle]").addEventListener("click", selectRandom);
root.querySelector("[data-range-view]").hidden = false;
