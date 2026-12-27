// Saves the whole site on the device, offers updates to that copy, and reopens
// the installed app where the reader left off. pwa/sw.js serves the saved copy;
// lib/offline.js makes the files it is unpacked from.
(() => {
  const CURRENT = "offline-current";
  const CHECK_AGAIN = 10 * 60 * 1000;
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const supported = "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window;
  const panel = document.querySelector("[data-offline-panel]");
  const cacheName = ({ name, hash }) => `offline-${name}-${hash}`;
  const megabytes = bytes => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  // Storage can be switched off, and nothing here should break the page then.
  const memory = {
    get(store, key) { try { return store().getItem(key); } catch { return null; } },
    set(store, key, value) { try { store().setItem(key, value); } catch { /* not remembered */ } },
    remove(store, key) { try { store().removeItem(key); } catch { /* nothing to remove */ } },
  };
  const local = () => localStorage;
  const session = () => sessionStorage;

  /* --- The saved copy ----------------------------------------------------- */

  async function savedRelease() {
    if (!await caches.has(CURRENT)) return null;
    const record = await (await caches.open(CURRENT)).match("/offline/current");
    return record ? record.json() : null;
  }

  async function latestRelease() {
    try {
      const response = await fetch("/offline/files/latest.json", { cache: "no-store" });
      return response.ok ? await response.json() : null;
    } catch {
      return null; // offline
    }
  }

  const isNewer = (latest, saved) => latest.version !== saved.version && latest.built > saved.built;
  const missingPacks = (latest, saved) => latest.packs.filter(pack =>
    !saved?.packs.some(item => item.name === pack.name && item.hash === pack.hash));
  const downloadSize = (latest, saved) =>
    megabytes(missingPacks(latest, saved).reduce((sum, pack) => sum + pack.bytes, 0));

  async function removeCaches(keep = []) {
    const names = (await caches.keys()).filter(name => name.startsWith("offline-") && !keep.includes(name));
    await Promise.all(names.map(name => caches.delete(name)));
  }
  const cachesOf = release => release ? [CURRENT, ...release.packs.map(cacheName)] : [];

  async function unpack(pack, received) {
    const response = await fetch(pack.url);
    if (!response.ok) throw new Error(`${pack.url}: ${response.status}`);
    const chunks = [];
    for (const reader = response.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received(value.length);
    }
    const opened = new Blob(chunks).stream().pipeThrough(new DecompressionStream("gzip"));
    const bytes = await new Response(opened).arrayBuffer();
    const listLength = new DataView(bytes).getUint32(0);
    const list = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, listLength)));
    if (list.length !== pack.files) throw new Error(`${pack.url}: incomplete`);

    const cache = await caches.open(cacheName(pack));
    let start = 4 + listLength;
    const files = list.map(([url, type, length]) => {
      const file = { url, type, body: bytes.slice(start, start + length) };
      start += length;
      return file;
    });
    for (let at = 0; at < files.length; at += 50) {
      await Promise.all(files.slice(at, at + 50).map(({ url, type, body }) =>
        cache.put(url, new Response(body, { headers: { "Content-Type": type } }))));
    }
  }

  // The copy already on the device stays in use until the new one is complete,
  // so a download that stops halfway changes nothing.
  async function download(progress) {
    const saved = await savedRelease();
    const latest = await latestRelease();
    if (!latest) throw new Error("offline");
    await navigator.serviceWorker.register("/sw.js"); // without it, a saved copy can't be opened
    const packs = missingPacks(latest, saved);
    const total = packs.reduce((sum, pack) => sum + pack.bytes, 0);
    let received = 0;
    try {
      for (const pack of packs) {
        await caches.delete(cacheName(pack)); // left by a download that stopped
        await unpack(pack, length => progress((received += length) / total));
      }
      await (await caches.open(CURRENT)).put("/offline/current", new Response(JSON.stringify(latest)));
    } catch (error) {
      await removeCaches(cachesOf(saved));
      throw error;
    }
    await removeCaches(cachesOf(latest));
    navigator.storage?.persist?.().catch(() => {});
  }

  // One download at a time, even with the site open in two windows.
  function downloadOnce(progress) {
    if (!navigator.locks) return download(progress);
    return navigator.locks.request("offline-download", { ifAvailable: true }, lock => {
      if (!lock) throw new Error("busy");
      return download(progress);
    });
  }

  function problem(error) {
    if (error.name === "QuotaExceededError") return "There isn’t enough free space on this device.";
    if (error.message === "busy") return "The site is already being saved in another window.";
    return "That didn’t work. Check your connection and try again.";
  }

  function button(label, onClick) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", onClick);
    return node;
  }

  /* --- The banner across the top ------------------------------------------ */

  let banner = null;

  function placeBanner(change) {
    const root = document.documentElement;
    const textTop = () => document.querySelector("main").getBoundingClientRect().top;
    const heightBefore = parseFloat(root.style.getPropertyValue("--banner-height")) || 0;
    const topBefore = textTop();
    change();
    const height = banner?.isConnected ? banner.offsetHeight : 0;
    root.style.setProperty("--banner-height", `${height}px`);
    // Partway down a page, move the text by the banner's height, so that the
    // banner doesn't cover the lines being read. Browsers differ in whether
    // they already did.
    const off = textTop() - topBefore - (height - heightBefore);
    if (scrollY > 0 && Math.abs(off) > 1) scrollBy({ top: off, behavior: "instant" });
  }

  function closeBanner() {
    if (!banner) return;
    const hadFocus = banner.contains(document.activeElement);
    placeBanner(() => banner.remove());
    banner = null;
    if (hadFocus) document.querySelector("main").focus({ preventScroll: true });
  }

  function showBanner(text, ...buttons) {
    if (!banner) {
      banner = document.createElement("section");
      banner.className = "offline-banner";
      banner.setAttribute("aria-label", "Offline copy");
      const message = document.createElement("p");
      message.setAttribute("role", "status");
      const actions = document.createElement("div");
      banner.append(message, actions);
      placeBanner(() => document.querySelector(".skip-link").after(banner));
      new ResizeObserver(() => {
        if (banner) document.documentElement.style.setProperty("--banner-height", `${banner.offsetHeight}px`);
      }).observe(banner);
    }
    const [message, actions] = banner.children;
    const hadFocus = actions.contains(document.activeElement);
    message.textContent = text;
    actions.replaceChildren(...buttons);
    if (hadFocus) (buttons[0] || document.querySelector("main")).focus({ preventScroll: true });
  }

  async function downloadFromBanner(isUpdate) {
    const doing = isUpdate ? "Updating" : "Saving";
    showBanner(`${doing}… Keep this page open.`);
    const message = banner.firstElementChild;
    try {
      await downloadOnce(share => {
        // Spoken once at the start, not with every step.
        message.setAttribute("aria-live", "off");
        message.textContent = `${doing}… ${Math.round(share * 100)}%. Keep this page open.`;
      });
      message.removeAttribute("aria-live");
      if (isUpdate) {
        // This page may be older than the copy that was just saved.
        memory.set(session, "offline-updated", "yes");
        location.reload();
      } else {
        showBanner("Saved. You can now read without a connection.", button("Close", closeBanner));
      }
    } catch (error) {
      console.error(error);
      message.removeAttribute("aria-live");
      showBanner(problem(error), button("Try again", () => downloadFromBanner(isUpdate)), button("Close", closeBanner));
    }
  }

  // An update is offered to anyone with a saved copy, and a first copy to
  // readers who installed the app. "Not now" lasts until the next version.
  async function offer() {
    if (banner || panel) return;
    const [saved, latest] = [await savedRelease(), await latestRelease()];
    if (!latest || banner) return;
    const isUpdate = Boolean(saved);
    if (isUpdate ? !isNewer(latest, saved) : !installed) return;
    const answer = isUpdate ? latest.version : "save";
    if (memory.get(local, "offline-not-now") === answer) return;
    showBanner(
      isUpdate ? `An update is available (${downloadSize(latest, saved)}).`
        : `Save the site to read without a connection? (${downloadSize(latest, saved)})`,
      button(isUpdate ? "Update" : "Save", () => downloadFromBanner(isUpdate)),
      button("Not now", () => { memory.set(local, "offline-not-now", answer); closeBanner(); }),
    );
  }

  /* --- The panel on the Read offline page ---------------------------------- */

  const status = panel?.querySelector("[data-offline-status]");
  const actions = panel?.querySelector("[data-offline-actions]");

  function showPanel(text, ...buttons) {
    const hadFocus = actions.contains(document.activeElement);
    status.textContent = text;
    actions.replaceChildren(...buttons);
    if (hadFocus && buttons[0]) buttons[0].focus();
  }

  async function drawPanel(before = "") {
    const [saved, latest] = [await savedRelease(), await latestRelease()];
    const remove = button("Remove the saved copy", async () => {
      await removeCaches();
      const registration = await navigator.serviceWorker.getRegistration();
      await registration?.unregister();
      drawPanel("Removed. ");
    });
    const start = label => button(label, downloadFromPanel);
    if (saved) {
      const date = new Date(saved.updated).toLocaleDateString("en-US", { dateStyle: "long" });
      if (latest && isNewer(latest, saved)) {
        showPanel(`${before}An update is available. Your saved copy is from ${date}.`,
          start(`Update (${downloadSize(latest, saved)})`), remove);
      } else {
        showPanel(`${before}The site is saved on this device${latest ? " and up to date" : ""}. This copy is from ${date}.`, remove);
      }
    } else if (latest) {
      showPanel(`${before}The site isn’t saved on this device.`, start(`Save for offline (${downloadSize(latest, saved)})`));
    } else {
      showPanel("You’re offline, and the site isn’t saved on this device.", button("Try again", () => drawPanel()));
    }
  }

  async function downloadFromPanel() {
    showPanel("Saving… Keep this page open.");
    const bar = document.createElement("progress");
    bar.setAttribute("aria-label", "Saving the site");
    actions.replaceChildren(bar);
    try {
      await downloadOnce(share => { bar.value = share; });
      await drawPanel("Done. ");
    } catch (error) {
      console.error(error);
      showPanel(problem(error), button("Try again", downloadFromPanel));
    }
    actions.querySelector("button")?.focus();
  }

  /* --- Where the reader left off (installed app only) ---------------------- */

  // home.njk's launch script goes back to this page; see _base.njk.
  function rememberPlace() {
    const page = location.pathname + location.search;
    memory.set(local, "last-page", JSON.stringify({ page, top: Math.round(scrollY) }));
  }

  if (installed) {
    const top = Number(memory.get(session, "resume-at"));
    memory.remove(session, "resume-at");
    addEventListener("load", () => {
      if (top > 0) scrollTo({ top, behavior: "instant" });
      rememberPlace();
    });
    // Phones may close the app without warning, so don't wait for that.
    let pause;
    addEventListener("scroll", () => {
      clearTimeout(pause);
      pause = setTimeout(rememberPlace, 300);
    }, { passive: true });
    addEventListener("pagehide", rememberPlace);
    document.addEventListener("visibilitychange", () => { if (document.hidden) rememberPlace(); });
  }

  /* --- Start --------------------------------------------------------------- */

  async function start() {
    if (!supported) {
      if (panel) showPanel("This browser can’t save the site. Try the latest Safari, Chrome, Edge, or Firefox.");
      return;
    }
    if (installed || await savedRelease()) navigator.serviceWorker.register("/sw.js").catch(console.error);
    if (panel) return drawPanel();

    if (memory.get(session, "offline-updated")) {
      memory.remove(session, "offline-updated");
      showBanner("Updated. You have the latest version.", button("Close", closeBanner));
      return;
    }
    await offer();
    let checked = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || Date.now() - checked < CHECK_AGAIN) return;
      checked = Date.now();
      offer().catch(console.error);
    });
  }
  start().catch(console.error);
})();
