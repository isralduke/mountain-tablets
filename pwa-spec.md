# Offline app (PWA)

Mountain Tablets can be added to a phone's Home Screen and read without a
connection. This describes what is built. The longer discussion specification
that came before it is in git history.

## What readers get

- **Read offline page** (`/offline/`, linked in the footer): one button saves the
  whole site, about 8 MB to download and 25 MB on the device. The page also shows
  the date of the saved copy, updates it, and removes it.
- **Banner across the top**: when there is an update for the saved copy, it offers
  "Update" and "Not now". "Not now" lasts until the next version. In the installed
  app, the same banner offers to save the site the first time.
- **Newest pages first**: while the site answers, pages always come from it. The
  saved copy opens when the site can't be reached, returns a server error, or
  takes more than three seconds.
- **Pick up where you left off**: the installed app reopens the last page at the
  same place. Ordinary browser visits remember nothing.

Nothing is saved or updated without the reader choosing it. Everything stays on
the device. Articles and videos on other websites still need a connection.

## How it works

| File | Job |
| --- | --- |
| [`lib/offline.js`](./lib/offline.js) | At the end of the build, packs the site into two compressed files and writes `latest.json`, in `/offline/files/`. |
| [`_input/js/offline.js`](./_input/js/offline.js) | Downloads and unpacks the files, draws the banner and the panel, and remembers the last page. |
| [`_input/pwa/sw.js`](./_input/pwa/sw.js) | Service worker: chooses between the site and the saved copy. |
| [`_input/pwa/manifest.webmanifest`](./_input/pwa/manifest.webmanifest) | App name, icons and start address. |
| [`_input/_layouts/_base.njk`](./_input/_layouts/_base.njk) | Links to the manifest and icons; the home page's launch script. |

- The `pages` file holds the pages, styles, scripts and images. The `search` file
  is bigger but changes only when the text of a chapter or topic does, so most
  updates download only `pages`, about 3 MB.
- Each file is named by its contents. The footer's date is left out of that, so a
  commit that changes nothing else is not an update.
- An update is unpacked beside the old copy, which is deleted only once the new
  one is complete. A download that stops halfway changes nothing.
- The service worker is registered only for readers who save the site or install
  the app.
- `npm run dev` packs the site once, when it starts. Restart it to test an update.

## Still to do

- [ ] Replace the placeholder icon: edit `_input/pwa/icon.svg` and export the
  three PNG sizes. Keep the drawing inside the middle 80%.
- [ ] Decide the final short name. It is "MT" in the manifest, `_base.njk`, and
  the Read Offline page.
- [ ] Test on a real iPhone, iPad and Android phone in airplane mode: install,
  save, search, close and reopen, and update.
- [ ] Test with VoiceOver and TalkBack.
