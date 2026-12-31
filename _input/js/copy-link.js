// Shows a tooltip over selected text, with a button that copies a link to it.
// The link is a text fragment (#:~:text=…), which browsers scroll to and
// highlight. In a chapter it also names the verse, for browsers that can't.

const letterOrDigit = /[\p{L}\p{N}\p{M}]/u;

// Whether a word starts or ends at this place. "Lord’s" and "18,000" are one word.
function isWordEdge(text, at) {
  const [before2, before, after, after2] = [at - 2, at - 1, at, at + 1].map(i => text[i] ?? " ");
  const word = char => letterOrDigit.test(char);
  if (word(before) && word(after)) return false;
  if (word(before2) && /['’.,]/.test(before) && word(after)) return false;
  return !(word(before) && /['’.,]/.test(after) && word(after2));
}

// The text directive for text.slice(start, end), such as "text=In the,earth." or
// "text=10-,He put", or null if no directive leads there. `text` is all of the
// page's text, with "\n" between blocks. `numbers` holds the [start, end] of the
// verse numbers in it.
function textDirective(text, start, end, numbers = []) {
  const lower = text.toLowerCase();
  const numberAt = at => numbers.find(([from, to]) => at >= from && at < to);
  const wordStarts = (from, to) => [...text.slice(from, to).matchAll(/\S+/g)].map(({ index }) => from + index);
  const wordEnds = (from, to) => [...text.slice(from, to).matchAll(/\S+/g)].map(match => from + match.index + match[0].length);
  const blockStart = at => text.lastIndexOf("\n", at - 1) + 1;
  const blockEnd = at => (text.indexOf("\n", at) + 1 || text.length + 1) - 1;
  // Verse numbers can't be selected, so they and the space around a selection drop out.
  const skipForward = at => {
    while (at < text.length && (/\s/.test(text[at]) || numberAt(at))) at = numberAt(at)?.[1] ?? at + 1;
    return at;
  };
  const skipBack = at => {
    while (at > 0 && (/\s/.test(text[at - 1]) || numberAt(at - 1))) at = numberAt(at - 1)?.[0] ?? at - 1;
    return at;
  };

  function firstMatch(term, from, endsWord) {
    for (let at = lower.indexOf(term, from); at >= 0; at = lower.indexOf(term, at + 1)) {
      if (isWordEdge(text, at) && (!endsWord || isWordEdge(text, at + term.length))) return at;
    }
    return -1;
  }
  // Whether a browser, which goes to the first match, would end up at from-to. As
  // in the standard, only the outer ends have to be the edges of words, so that
  // "10-,He put" finds "10He put".
  function leadsTo(from, to, { prefix, first, last, suffix }) {
    const [p, f, l, s] = [prefix, first, last, suffix].map(term => term?.toLowerCase());
    const afterSpace = at => at + lower.slice(at).search(/\S|$/);
    const hasSuffix = at => {
      if (!s) return true;
      const next = afterSpace(at);
      return lower.startsWith(s, next) && isWordEdge(text, next + s.length);
    };
    for (let next = 0; ;) {
      let at = firstMatch(p ?? f, next, !p && (l || !s));
      if (at < 0) return false;
      next = at + 1;
      if (p) {
        at = afterSpace(at + p.length);
        if (!lower.startsWith(f, at) || ((l || !s) && !isWordEdge(text, at + f.length))) continue;
      }
      let stop = at + f.length;
      if (l) {
        let lastAt = firstMatch(l, stop, !s);
        while (lastAt >= 0 && !hasSuffix(lastAt + l.length)) lastAt = firstMatch(l, lastAt + 1, !s);
        if (lastAt < 0) return false;
        stop = lastAt + l.length;
      } else if (!hasSuffix(stop)) continue;
      return at === from && stop === to;
    }
  }

  // Adds words until the first match is the right one.
  function describe(from, to) {
    // A term can't cross blocks, and is safer without a verse number inside it.
    const stops = [...text.slice(from, to).matchAll(/\n/g)].map(({ index }) => [from + index, from + index + 1])
      .concat(numbers.filter(number => number[0] > from && number[1] < to)).sort((a, b) => a[0] - b[0]);
    const bodies = [];
    if (!stops.length && to - from <= 80) bodies.push({ first: text.slice(from, to) });
    else {
      // A word right beside a verse number is one word with it to a browser.
      const isEdge = at => isWordEdge(text, at);
      const firstEnds = wordEnds(from, stops[0]?.[0] ?? to).filter(isEdge);
      const lastStarts = wordStarts(stops.at(-1)?.[1] ?? from, to).filter(isEdge).reverse();
      if (!firstEnds.length) firstEnds.push(stops[0][1]);
      if (!lastStarts.length) lastStarts.push(stops.at(-1)[0]);
      for (let count = 4; count <= 12; count += 2) {
        const [firstEnd, lastStart] = [firstEnds, lastStarts].map(words => words[count - 1] ?? words.at(-1));
        if (firstEnd <= lastStart) bodies.push({ first: text.slice(from, firstEnd), last: text.slice(lastStart, to) });
      }
    }
    // The words beside the selection, in one block. The same goes for these: after
    // a verse number, the number has to come first.
    const beforeEnd = text.slice(0, from).trimEnd().length;
    const afterStart = to + text.slice(to).search(/\S|$/);
    const beforeStarts = wordStarts(blockStart(beforeEnd), beforeEnd).reverse();
    const afterEnds = wordEnds(afterStart, blockEnd(afterStart));
    for (let count = 0; count <= 8; count += 1) {
      const prefix = text.slice(beforeStarts[Math.max(count, 1) - 1] ?? beforeStarts.at(-1) ?? beforeEnd, beforeEnd);
      const suffix = text.slice(afterStart, afterEnds[Math.max(count, 1) - 1] ?? afterEnds.at(-1) ?? afterStart);
      const besides = count ? [[prefix, ""], ["", suffix], [prefix, suffix]] : [["", ""]];
      for (const body of bodies) {
        for (const beside of besides) {
          const parts = { ...body,
            prefix: beside[0] || (isWordEdge(text, from) ? undefined : prefix),
            suffix: beside[1] || (isWordEdge(text, to) ? undefined : suffix) };
          if (leadsTo(from, to, parts)) return parts;
        }
      }
    }
    return null;
  }

  start = skipForward(start);
  end = skipBack(end);
  if (start >= end) return null;
  // Browsers match whole words only.
  while (start > 0 && !isWordEdge(text, start) && !numberAt(start - 1)) start -= 1;
  while (end < text.length && !isWordEdge(text, end) && !numberAt(end)) end += 1;

  // Text that repeats, such as a refrain, may need the rest of its line or paragraph,
  // or to leave out a first or last line that is also elsewhere on the page.
  const lineStart = skipForward(blockStart(start));
  const lineEnd = skipBack(blockEnd(end));
  const spans = [[start, end], [lineStart, end], [start, lineEnd], [lineStart, lineEnd]];
  for (let from = start, to = end, count = 0; count < 3; count += 1) {
    from = skipForward(blockEnd(from));
    to = skipBack(blockStart(to));
    spans.push([from, end], [start, to], [from, to]);
  }
  let parts = null;
  for (const [from, to] of spans) {
    parts = from < to ? describe(from, to) : null;
    if (parts) break;
  }
  if (!parts) return null;
  const encode = term => encodeURIComponent(term).replace(/-/g, "%2D");
  return "text=" + [
    parts.prefix && `${encode(parts.prefix)}-`,
    encode(parts.first),
    parts.last && encode(parts.last),
    parts.suffix && `-${encode(parts.suffix)}`,
  ].filter(Boolean).join(",");
}

// The page's text as a browser searches it, and where the range is in it.
function readPageText(range) {
  let text = "";
  let start;
  let end;
  const numbers = [];
  const newBlock = () => { text = `${text.trimEnd()}\n`; };
  function readText(node) {
    if (start === undefined && node !== range.startContainer && range.comparePoint(node, 0) >= 0) start = text.length;
    if (end === undefined && node !== range.endContainer && range.comparePoint(node, 0) > 0) end = text.length;
    for (let i = 0; i <= node.data.length; i += 1) {
      if (node === range.startContainer && i === range.startOffset) start = text.length;
      if (node === range.endContainer && i === range.endOffset) end = text.length;
      if (i === node.data.length) break;
      if (!/\s/.test(node.data[i])) text += node.data[i];
      else if (!/\s$/.test(text)) text += " ";
    }
  }
  function readElement(element) {
    if (element.matches("script, style, .copy-link")) return;
    if (element.matches("br")) return newBlock();
    const { display, visibility } = getComputedStyle(element);
    if (display === "none" || visibility === "hidden") return;
    const isBlock = display !== "inline" && display !== "contents";
    if (isBlock) newBlock();
    const from = text.length;
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) readText(child);
      else if (child.nodeType === Node.ELEMENT_NODE) readElement(child);
    }
    if (element.matches(".verse-number")) numbers.push([from, text.length]);
    if (isBlock) newBlock();
  }
  readElement(document.body);
  return { text, start: start ?? text.length, end: end ?? text.length, numbers };
}

// The part of the address before the text: the last verse number at or before the
// selection, or the collapsed list it is in, which disclosure.js then opens.
function placeInPage(range) {
  const at = range.startContainer;
  const element = at.nodeType === Node.ELEMENT_NODE ? at : at.parentElement;
  if (element.closest("[data-extra]")) return element.closest("[data-collapsible]").id;
  if (!element.closest("#chapter-text")) return "";
  const passed = [...document.querySelectorAll("#chapter-text .verse-number[id]")]
    .filter(number => range.comparePoint(number, 0) <= 0);
  return passed.at(-1)?.id ?? "";
}

// Text that can't be told apart from the same words elsewhere on the page gets a
// link to its verse, or to the page.
function linkToRange(range) {
  const { text, start, end, numbers } = readPageText(range);
  const directive = textDirective(text, start, end, numbers);
  const place = placeInPage(range);
  const url = location.origin + location.pathname + location.search;
  if (directive) return { url: `${url}#${place}:~:${directive}`, message: "Link copied" };
  if (/^\d+:\d+$/.test(place)) return { url: `${url}#${place}`, message: "Verse link copied" };
  return { url: place ? `${url}#${place}` : url, message: "Page link copied" };
}

const copyTip = document.createElement("div");
copyTip.className = "copy-link";
copyTip.hidden = true;
copyTip.innerHTML = `<button type="button"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg><span role="status">Copy link</span></button>`;
document.body.append(copyTip);
const copyButton = copyTip.querySelector("button");
const copyLabel = copyTip.querySelector("span");
let copyRange = null;	// what the tooltip is for, or was for until it closed
let focusedBefore = null;
let copyTimer;
let isSelecting = false;	// the mouse button is down
let isPressingTip = false;

function hideCopyTip() {
  clearTimeout(copyTimer);
  if (document.activeElement === copyButton) keepSelection(returnFocus);
  copyTip.hidden = true;
}

// Safari clears the selection when a button takes focus, so this puts it back.
function keepSelection(moveFocus) {
  const selection = getSelection();
  const { anchorNode, anchorOffset, focusNode, focusOffset, isCollapsed } = selection;
  moveFocus();
  if (!isCollapsed && selection.isCollapsed) selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
}

// Whether the tooltip's text is still what is selected. If so, the tooltip stays as
// it is, open or closed.
function isCopyRangeSelected() {
  const selection = getSelection();
  if (!copyRange || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  return range.compareBoundaryPoints(Range.START_TO_START, copyRange) === 0 &&
    range.compareBoundaryPoints(Range.END_TO_END, copyRange) === 0;
}

// Tab goes on from what had focus before, or else from the selected text: from the
// last link or button before it.
function returnFocus() {
  if (focusedBefore?.isConnected) return focusedBefore.focus({ preventScroll: true });
  const before = [...document.querySelectorAll("a[href], button, input, summary")]
    .filter(element => element.getClientRects().length && copyRange.comparePoint(element, 0) < 0).at(-1);
  before?.focus({ preventScroll: true });
  (before ?? copyButton).blur();
}

// Above the selection. Below it where there is no room, and on touch screens, whose
// own menu goes above.
function placeCopyTip() {
  if (copyTip.hidden) return;
  const lines = [...copyRange.getClientRects()].filter(({ width, height }) => width && height);
  if (!lines.length) return hideCopyTip();
  const top = Math.min(...lines.map(line => line.top));
  const bottom = Math.max(...lines.map(line => line.bottom));
  const first = lines.filter(line => line.top < top + 8);
  const middle = (Math.min(...first.map(line => line.left)) + Math.max(...first.map(line => line.right))) / 2;
  const { offsetWidth: width, offsetHeight: height } = copyTip;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  let y = isTouch || top - height - 8 < 0 ? bottom + (isTouch ? 28 : 8) : top - height - 8;
  // A selection taller than the screen: stay in view.
  y = Math.max(8, Math.min(y, innerHeight - height - 8));
  const x = Math.max(8, Math.min(middle - width / 2, document.documentElement.clientWidth - width - 8));
  copyTip.style.left = `${x + scrollX}px`;
  copyTip.style.top = `${y + scrollY}px`;
}

function showCopyTip() {
  const selection = getSelection();
  if (isSelecting || !selection.rangeCount || !selection.toString().trim()) return;
  const range = selection.getRangeAt(0).cloneRange();
  const around = range.commonAncestorContainer;
  const element = around.nodeType === Node.ELEMENT_NODE ? around : around.parentElement;
  // The home page's chart shows another topic on each visit, so links can't find it.
  if (element.closest(".copy-link, [data-range-view], input, textarea")) return;
  copyRange = range;
  copyLabel.textContent = "Copy link";
  copyTip.hidden = false;
  placeCopyTip();
  // A click in the text can focus the whole text, which is no place to go back to.
  if (document.activeElement !== copyButton) {
    focusedBefore = document.activeElement?.tabIndex >= 0 ? document.activeElement : null;
  }
  keepSelection(() => copyButton.focus({ preventScroll: true }));
}

document.addEventListener("selectionchange", () => {
  if (isPressingTip || isCopyRangeSelected()) return;
  hideCopyTip();
  copyRange = null;
  if (!getSelection().isCollapsed) copyTimer = setTimeout(showCopyTip, 250);
});
document.addEventListener("pointerdown", event => {
  isPressingTip = copyTip.contains(event.target);
  isSelecting = event.pointerType === "mouse" && !isPressingTip;
});
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(type, () => {
    if (!isSelecting) return;
    isSelecting = false;
    if (isCopyRangeSelected()) return;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(showCopyTip, 0);
  });
}
document.addEventListener("keydown", event => {
  if (copyTip.hidden) return;
  // Shift with an arrow key changes the selection, but not from inside the button.
  if (event.key === "Escape" || (event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key))) hideCopyTip();
});
addEventListener("resize", placeCopyTip);
// The tooltip moves with the page, but not with a list that scrolls on its own.
document.addEventListener("scroll", event => {
  if (event.target !== document) placeCopyTip();
}, true);

// Pressing the button must not clear the selection.
copyTip.addEventListener("mousedown", event => event.preventDefault());
copyButton.addEventListener("click", async () => {
  isPressingTip = false;
  try {
    const { url, message } = linkToRange(copyRange);
    await navigator.clipboard.writeText(url);
    copyLabel.textContent = message;
  } catch {
    copyLabel.textContent = "Couldn’t copy";
  }
  placeCopyTip();
  clearTimeout(copyTimer);
  copyTimer = setTimeout(hideCopyTip, 2000);
});
