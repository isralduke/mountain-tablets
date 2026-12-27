// Finds results for the search box and the results page, in this order:
//   1. a Bible reference, such as "John 3:16"
//   2. topics whose title or keywords appear in the search, with their verses,
//      key verses first
//   3. other topics that mention the words
//   4. chapters of the Bible
// 1 and 2 use /search/data.json (see lib/search.js); 3 and 4 use Pagefind.
globalThis.siteSearch = (() => {
  // Left out of the text search, which needs every word to be on the page.
  const FILLERS = new Set(`a about am an and are as at be been bible but by can could did do does for from had has
    have he her here him his how i if in into is it its me my of on or our please said say says scripture
    scriptures shall she should so tell than that the their them there these they this those to us verse verses
    was we were what when where which who whom whose why will with would you your`.split(/\s+/));
  const OTHER_NAMES = { "song of solomon": "song of songs", revelations: "revelation" };

  // "Fortune-Tellers’" -> ["fortune", "tellers"]
  const words = text => text.normalize("NFKD").toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // Enough to match simple plurals; both sides go through it.
  function singular(word) {
    if (word.length < 4 || /(ss|us|is)$/.test(word)) return word;
    if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
    if (/(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
    return word.replace(/s$/, "");
  }

  // Padded with spaces, so that " omen " is not found in " women ".
  const phrase = text => ` ${words(text).map(singular).join(" ")} `;

  // Topics named in the search: by title first, then by keyword.
  function matchTopics(query, topics) {
    const searched = phrase(query);
    const names = text => phrase(text).trim() !== "" && searched.includes(phrase(text));
    const byTitle = topics.filter(topic => names(topic.title));
    const byKeyword = topics.filter(topic => !byTitle.includes(topic) && topic.keywords.some(names));
    return [...byTitle, ...byKeyword];
  }

  // Each passage once: every topic's key verses, then every topic's others.
  function topicVerses(topics) {
    const found = new Map();
    for (const isKey of [true, false]) {
      for (const topic of topics) {
        const list = isKey ? topic.verses.slice(0, topic.keyCount) : topic.verses.slice(topic.keyCount);
        for (const [title, url, note] of list) {
          if (!found.has(url)) found.set(url, { title, url, note, isKey, topic: topic.title });
        }
      }
    }
    return [...found.values()];
  }

  // "gen 1", "1 John 4:8", "Psalm 23:1-3" or "Mark" -> { title, url }
  function findReference(query, books) {
    const match = query.trim().toLowerCase().replace(/\s+/g, " ")
      .match(/^((?:[123] ?)?[a-z][a-z ]*?)\.?(?: ?(\d+)(?: ?: ?(\d+)(?: ?[-–] ?(\d+))?)?)?$/);
    if (!match) return null;
    const typed = match[1].replace(/^([123]) ?/, "$1 ");
    const name = OTHER_NAMES[typed] || typed;
    const [chapter, start, end] = match.slice(2).map(Number);
    const exact = books.find(book => book.title.toLowerCase() === name);
    if (!chapter) return exact ? { title: exact.title, url: exact.url } : null;
    const book = exact || (name.replace(/^\d /, "").length > 2 &&
      books.find(book => book.title.toLowerCase().startsWith(name)));
    const page = book && book.chapters[chapter - 1];
    if (!page || start > page[1]) return null;
    const url = book.url + page[0];
    if (!start) return { title: `${book.title} ${chapter}`, url };
    // A range has to run forward and stay in the chapter.
    const isRange = end > start && end <= page[1];
    return {
      title: `${book.title} ${chapter}:${start}${isRange ? `–${end}` : ""}`,
      // Only ranges that a topic lists have an anchor, so this goes to the first verse.
      url: `${url}#${chapter}:${start}`,
    };
  }

  // What to hand to Pagefind. Quotation marks ask for an exact phrase.
  function searchWords(query) {
    if (/"[^"]+"/.test(query)) return [query];
    const all = words(query);
    const useful = all.filter(word => !FILLERS.has(word));
    return useful.length ? useful : all;
  }

  // The verse (or section heading) of a chapter with the most matches, as
  // { title, url, text: [{ word, isMatch }] }. Locations count words.
  function bestVerse(page, limit = 30) {
    const content = page.content.split(/\s+/);
    const matches = new Set(page.locations);
    const anchors = page.anchors.filter(({ id }) => !/^\d+:\d+-\d+$/.test(id));
    const parts = anchors.map(({ id, location }, index) => {
      const end = anchors[index + 1]?.location ?? content.length;
      let count = 0;
      for (let at = location; at < end; at++) if (matches.has(at)) count += 1;
      return { id, start: location, end, count, isVerse: /^\d+:\d+$/.test(id) };
    });
    const best = parts.sort((a, b) => b.count - a.count || b.isVerse - a.isVerse || a.start - b.start)[0];
    if (!best || !best.count) return { title: page.meta.title, url: page.url, text: [] };

    let text = [];
    for (let at = best.start; at < best.end; at++) {
      // A verse opens with its number, often joined to the first word: "16For"
      const word = at === best.start && best.isVerse ? content[at].replace(/^[\d:()]+/, "") : content[at];
      if (word) text.push({ word, isMatch: matches.has(at) });
    }
    if (text.length > limit) {
      const first = text.findIndex(({ isMatch }) => isMatch);
      const from = Math.max(0, Math.min(first - Math.floor(limit / 3), text.length - limit));
      const before = from > 0;
      const after = from + limit < text.length;
      text = text.slice(from, from + limit);
      if (before) text.unshift({ word: "…", isMatch: false });
      if (after) text.push({ word: "…", isMatch: false });
    }
    return {
      title: best.isVerse ? page.meta.title.replace(/\d+$/, best.id) : page.meta.title,
      url: `${page.url}#${best.id}`,
      text,
    };
  }

  let loading;
  function load() {
    loading ||= Promise.all([
      import("/pagefind/pagefind.js").then(async pagefind => { await pagefind.init(); return pagefind; }),
      fetch("/search/data.json").then(response => {
        if (!response.ok) throw new Error(`Search data: ${response.status}`);
        return response.json();
      }),
    ]).catch(error => {
      loading = null; // so the next search tries again
      throw error;
    });
    return loading;
  }

  // Pages with every word; if there are none, those with the most of them.
  async function searchPages(pagefind, terms, filters) {
    const { results } = await pagefind.search(terms.join(" "), { filters });
    if (results.length || terms.length < 2) return results;
    const found = new Map();
    for (const term of new Set(terms)) {
      for (const result of (await pagefind.search(term, { filters })).results) {
        const known = found.get(result.id) || { result, count: 0, score: 0 };
        known.count += 1;
        known.score += result.score;
        found.set(result.id, known);
      }
    }
    return [...found.values()].sort((a, b) => b.count - a.count || b.score - a.score).map(({ result }) => result);
  }

  // otherTopics and chapters hold functions that load one result each.
  async function find(query) {
    const [pagefind, { topics, books }] = await load();
    const reference = findReference(query, books);
    // A chapter or verse says exactly what the reader wants. A book's name can
    // also be a word to search for, such as "Mark" or "Numbers".
    const isPassage = reference !== null && /\d$/.test(reference.title);
    const matched = isPassage ? [] : matchTopics(query, topics);
    const terms = isPassage ? [] : searchWords(query);
    const slugs = matched.map(topic => topic.url.split("/").at(-2));
    const [topicPages, chapterPages] = terms.length ? await Promise.all([
      searchPages(pagefind, terms, { type: "Topic", ...(slugs.length && { not: { any: { topic: slugs } } }) }),
      searchPages(pagefind, terms, { type: "Book" }),
    ]) : [[], []];
    const verses = topicVerses(matched);
    const byUrl = new Map(topics.map(topic => [topic.url, topic]));
    return {
      reference,
      topics: matched,
      verses,
      otherTopics: topicPages.map(page => async () => byUrl.get((await page.data()).url)),
      chapters: chapterPages.map(page => async () => bestVerse(await page.data())),
      total: (reference ? 1 : 0) + matched.length + verses.length + topicPages.length + chapterPages.length,
    };
  }

  // Bible text with the searched words marked.
  function markedText(text) {
    return text.flatMap(({ word, isMatch }, index) => {
      let node = word;
      if (isMatch) {
        node = document.createElement("mark");
        node.textContent = word;
      }
      return index ? [" ", node] : [node];
    });
  }

  const plural = (count, noun) => `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;

  return { find, load, markedText, plural, matchTopics, topicVerses, findReference, searchWords, bestVerse };
})();
