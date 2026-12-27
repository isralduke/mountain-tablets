// Suggestions under the search box: the first seven results, in a list that the
// arrow keys move through while focus stays in the box.
(() => {
  const LIMIT = 7;
  const TYPING_DELAY = 250;
  const ANNOUNCE_DELAY = 3000; // after the list last changed, so it does not talk over typing
  const form = document.querySelector("[data-site-search]");
  const input = form.querySelector("input");
  const popup = form.querySelector("[data-search-popup]");
  const list = popup.querySelector("[role=listbox]");
  const all = popup.querySelector("a");
  const status = form.querySelector("[data-search-status]");
  const { find, load, markedText, plural } = siteSearch;
  let active = -1;
  let latest = 0; // tells a slow search that a newer one has started
  let typing;
  let announcing;

  // The page's own form works without these.
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");

  function announce(message) {
    clearTimeout(announcing);
    status.textContent = "";
    if (message) announcing = setTimeout(() => { status.textContent = message; }, ANNOUNCE_DELAY);
  }

  function setActive(index) {
    list.children[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = list.children[active];
    if (!option) return input.removeAttribute("aria-activedescendant");
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  }

  function close() {
    clearTimeout(typing);
    latest += 1;
    setActive(-1);
    announce("");
    popup.hidden = true;
    input.setAttribute("aria-expanded", "false");
  }

  function option({ title, url, kind, text }, index) {
    const link = document.createElement("a");
    link.id = `search-suggestion-${index}`;
    link.href = url;
    link.tabIndex = -1;
    link.setAttribute("role", "option");
    link.setAttribute("aria-selected", "false");
    const parts = [["ref-title", [title]], ["search-kind", [kind]], ["ref-note", text]];
    for (const [className, content] of parts) {
      if (!content.length) continue;
      const part = document.createElement("span");
      part.className = className;
      part.append(...content);
      link.append(part, " ");
    }
    return link;
  }

  async function firstResults({ reference, topics, verses, otherTopics, chapters }) {
    const topicItem = topic => ({
      title: topic.title, url: topic.url, kind: `Topic, ${plural(topic.verses.length, "verse")}`, text: [],
    });
    const items = [
      ...(reference ? [{ ...reference, kind: "Go to this passage", text: [] }] : []),
      ...topics.map(topicItem),
      ...verses.map(({ title, url, note, isKey, topic }) => ({
        title, url, kind: `${isKey ? "Key verse" : "Verse"} in ${topic}`, text: note ? [note] : [],
      })),
    ].slice(0, LIMIT);
    const room = LIMIT - items.length;
    const more = await Promise.all([
      ...otherTopics.slice(0, room).map(async get => topicItem(await get())),
      ...chapters.slice(0, Math.max(0, room - otherTopics.length)).map(async get => {
        const { title, url, text } = await get();
        return { title, url, kind: "Bible", text: markedText(text) };
      }),
    ]);
    return [...items, ...more];
  }

  async function suggest() {
    const query = input.value.trim();
    if (query.length < 2) return close();
    const search = latest += 1;
    let results, items;
    try {
      results = await find(query);
      items = await firstResults(results);
    } catch (error) {
      console.warn(error);
      if (search === latest) close(); // the form still opens the results page
      return;
    }
    if (search !== latest) return;
    setActive(-1);
    list.replaceChildren(...items.map(option));
    list.scrollTop = 0;
    const found = items.length > 0;
    list.hidden = !found;
    all.href = `/search/?q=${encodeURIComponent(query)}`;
    all.textContent = !found ? `No results for “${query}”. Search tips`
      : results.total > items.length ? `See all ${plural(results.total, "result")}` : "Open the results page";
    popup.hidden = false;
    input.setAttribute("aria-expanded", String(found));
    announce(found
      ? `${plural(items.length, "suggestion")}${results.total > items.length ? ` of ${plural(results.total, "result")}` : ""}. ` +
        "Use the up and down arrow keys to move through them, Enter to open one, and Escape to close the list." +
        (results.total > items.length ? " Press Enter without choosing one to see all results." : "")
      : `No results for ${query}.`);
  }

  // Ready by the time the reader has typed something.
  input.addEventListener("focus", () => load().catch(() => {}), { once: true });

  input.addEventListener("input", () => {
    clearTimeout(typing);
    announce(""); // the count is about to change
    setActive(-1);
    latest += 1;
    if (input.value.trim().length < 2) close();
    else typing = setTimeout(suggest, TYPING_DELAY);
  });

  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    const count = popup.hidden || list.hidden ? 0 : list.children.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (popup.hidden) suggest();
      // Past either end comes the box itself, then the other end.
      else if (count) setActive(event.key === "ArrowDown" ? (active + 2) % (count + 1) - 1 : (active + count + 1) % (count + 1) - 1);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      list.children[active].click();
    }
  });

  form.addEventListener("keydown", event => {
    if (event.key !== "Escape" || popup.hidden) return;
    event.preventDefault(); // the first Escape closes the list and keeps the text
    input.focus();
    close();
  });
  form.addEventListener("submit", close);
  form.addEventListener("focusout", event => {
    if (!form.contains(event.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", event => {
    if (!popup.hidden && !form.contains(event.target)) close();
  });
  // A suggestion can lead to another verse of the same page.
  list.addEventListener("click", close);
  // Keeps focus in the box when a suggestion is pressed.
  list.addEventListener("mousedown", event => event.preventDefault());
})();
