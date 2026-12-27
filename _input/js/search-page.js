// The results page: everything found for the ?q= in the address, in the order
// set by js/search.js.
(async () => {
  const query = (new URLSearchParams(location.search).get("q") || "").trim();
  const body = document.querySelector("[data-search-results]");
  const count = document.querySelector("[data-search-count]");
  const { find, markedText, plural, topicVerses } = siteSearch;

  function element(name, className, ...children) {
    const node = document.createElement(name);
    if (className) node.className = className;
    node.append(...children);
    return node;
  }
  function link(text, url) {
    const node = element("a", "", text);
    node.href = url;
    return node;
  }
  function card({ title, url, text }) {
    const node = element("a", "ref", element("span", "ref-title", title));
    if (text.length) node.append(element("span", "ref-note", ...text));
    node.href = url;
    return element("li", "", node);
  }

  // One group of cards. More are loaded a step at a time, because a common word
  // can be in hundreds of chapters.
  async function section(heading, getters, { step, label, className = "ref-grid" }) {
    const grid = element("ul", className);
    grid.setAttribute("role", "list");
    const node = element("section", "search-group", heading, grid);
    const id = `search-group-${body.childElementCount}-${label.replace(/\W+/g, "-")}`;
    heading.id = id;
    node.setAttribute("aria-labelledby", id);
    let shown = 0;
    async function showMore() {
      const items = await Promise.all(getters.slice(shown, shown + step).map(get => get()));
      const cards = items.map(card);
      grid.append(...cards);
      shown += cards.length;
      return cards[0];
    }
    await showMore();
    if (shown < getters.length) {
      const button = element("button", "toggle-button");
      button.type = "button";
      const relabel = () => {
        button.textContent = `Show ${Math.min(step, getters.length - shown)} more ${label} (${shown} of ${getters.length} shown)`;
      };
      relabel();
      button.addEventListener("click", async () => {
        if (button.getAttribute("aria-disabled")) return;
        button.setAttribute("aria-disabled", "true");
        try {
          const first = await showMore();
          first.querySelector("a").focus();
        } finally {
          button.removeAttribute("aria-disabled");
        }
        if (shown < getters.length) relabel();
        else button.remove();
      });
      node.append(button);
    }
    return node;
  }

  function browse(...before) {
    return element("p", "", ...before, "You can also browse all ", link("topics", "/topics/"), " or ", link("books", "/#books"), ".");
  }

  if (!query) {
    body.append(browse("Type a word, a question, or a reference such as “John 3:16” in the search box above. "));
    return;
  }
  document.getElementById("site-search").value = query;
  document.title = `${query} | ${document.title}`;
  document.querySelector("[data-search-title]").textContent = `Results for “${query}”`;

  try {
    const { reference, topics, otherTopics, chapters, total } = await find(query);
    const groups = [];
    if (reference) {
      groups.push(await section(element("h2", "", "Bible passage"), [() => ({ ...reference, text: [] })], { step: 1, label: "passages" }));
    }
    for (const topic of topics) {
      const own = topicVerses([topic]);
      const getters = own.map(({ title, url, note, isKey }) => () =>
        ({ title, url, text: [[isKey && "Key verse", note].filter(Boolean).join(": ")].filter(Boolean) }));
      groups.push(await section(element("h2", "", link(topic.title, topic.url), ` (${own.length})`), getters,
        { step: 8, label: `${topic.title} verses` }));
    }
    if (otherTopics.length) {
      const getters = otherTopics.map(get => async () => {
        const { title, url, verses } = await get();
        return { title, url, text: [plural(verses.length, "verse")] };
      });
      const name = topics.length ? "Other Topics" : "Topics";
      groups.push(await section(element("h2", "", `${name} (${getters.length})`), getters, { step: 8, label: "topics" }));
    }
    if (chapters.length) {
      const getters = chapters.map(get => async () => {
        const { title, url, text } = await get();
        return { title, url, text: markedText(text) };
      });
      groups.push(await section(element("h2", "", `Books (${plural(getters.length, "chapter")})`), getters,
        { step: 12, label: "chapters", className: "ref-grid search-passages" }));
    }
    body.replaceChildren(...groups);
    if (!groups.length) body.append(browse("Try fewer words, another spelling, or a reference such as “John 3:16”. "));
    count.textContent = total ? `${plural(total, "result")}.` : `No results for “${query}”.`;
  } catch (error) {
    console.error(error);
    body.replaceChildren(browse("Search isn’t working right now. "));
    count.textContent = "Search isn’t available.";
  }
})();
