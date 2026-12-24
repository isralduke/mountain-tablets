# Mountain Tablets PWA specification

Status: discussion specification, not an implemented feature.
Written: December 23, 2026.

This document captures the desired experience, a repository-specific technical
approach, and the information needed to implement and verify it later.
Recommendations and open decisions are distinguished from confirmed requirements.

## 1. Desired experience

Mountain Tablets should remain an Eleventy website hosted on GitHub Pages at
<https://mountaintablets.com/>, while also working as an installable progressive
web app (PWA) on iOS, Android, and supporting desktop browsers.

### Confirmed requirements

- Prefer current online content, with an easy fallback to offline reading.
- Refresh the current page to obtain the latest successfully deployed site.
- Remember the previous page URL so readers can seamlessly resume.
- Preserve direct links: opening a particular chapter or topic should open that
  destination rather than redirect to a previously visited page.
- Keep an obvious route to Home.
- Continue using the existing site architecture and hosting.

The discussion also supports remembering scroll position and verse anchors.
These should be included in the resume experience, subject to the safeguards below.

### Recommended additions

- Automatically save visited reading pages.
- Offer explicit downloads of individual books or the whole Bible.
- Offer all topics as a separate download; also allow a complete-site download.
- Provide visible, accessible Refresh and Offline reading controls.
- Explain when saved content is being shown and which downloads are complete.

Download choices and final interface placement still need confirmation. No
offline download should occur silently just because someone installs the app.

### Not in scope

- App Store or Google Play distribution, native wrappers, or a framework rewrite.
- Accounts, a database, cloud synchronization, or cross-device reading history.
- Push notifications or guaranteed background updates.
- Offline copies of linked third-party articles or YouTube videos.
- Changes to authored scripture, topics, resource associations, or verse ordering.

## 2. Current repository and integration points

The app can be implemented as progressive enhancement of the existing site:

| Existing file or area | Relevant responsibility |
| --- | --- |
| [`.eleventy.js`](./.eleventy.js) | Eleventy configuration, filters, and asset passthrough. |
| [`_input/_layouts/_base.njk`](./_input/_layouts/_base.njk) | Shared document head, skip link, and site footer; suitable for manifest metadata and shared PWA script. |
| [`_input/_layouts/home.njk`](./_input/_layouts/home.njk) | Home entry point; suitable for offline download discovery. |
| [`_input/_layouts/chapter.njk`](./_input/_layouts/chapter.njk) | Reading content and navigation; preserve existing main-content target. |
| [`_input/_includes/breadcrumbs.njk`](./_input/_includes/breadcrumbs.njk) | Existing Home links on non-home pages. |
| [`_input/_includes/chapter-navigation.njk`](./_input/_includes/chapter-navigation.njk) | Previous/next navigation that must work for downloaded chapters. |
| [`_input/js/book-sections.js`](./_input/js/book-sections.js) | Existing disclosure, focus, live-region, and scroll behavior. Do not interfere with it. |
| [`_input/css/styles.css`](./_input/css/styles.css) | Existing colors, responsive layout, focus styles, and local font references. |
| [`_input/_data/site.yaml`](./_input/_data/site.yaml) | Site identity and configurable interface wording. |
| [`_input/_data/lastUpdated.js`](./_input/_data/lastUpdated.js) | Footer date from the latest Git commit. This is not a reliable cache version by itself. |
| [`test/eleventy.test.js`](./test/eleventy.test.js) | Existing template and browser-script unit tests. |
| [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) | Tests, production build, artifact upload, and Pages deployment on pushes to `main`. |

The inspected configuration has no PWA manifest or service worker registration.
Stylesheet and script references now include content-hash query parameters to
avoid reusing outdated assets when refreshed HTML references a new deployment.
This is basic website cache busting, not offline caching or PWA implementation.
Generated output is in [`_output/`](./_output/), which must remain generated and
uncommitted. The site uses root-relative URLs and should remain hosted at the
domain root.

The worker can enhance ordinary browser visits as well as installed use.
Installation is not a prerequisite for offline caching.

## 3. Installation and app presentation

### Web app manifest

Add a manifest linked from the shared base layout, with:

- Stable `id`, initially `/`.
- `name` and `short_name` based on Mountain Tablets.
- `scope: "/"`.
- `start_url: "/?launch=pwa"` to distinguish app launch from a normal Home visit.
- `display: "standalone"`.
- Theme and background colors consistent with the site.
- At least 192 x 192 and 512 x 512 icons, with a properly designed maskable icon.

Add an Apple touch icon, normally 180 x 180, and appropriate theme metadata.
These are proposed output dimensions; artwork must be supplied or approved.

Use HTTPS in production. Localhost is suitable for service worker development.
GitHub Pages supports the required static assets and HTTPS; no Namecheap DNS
change is needed solely to add a PWA.

### Platform behavior

- iOS/iPadOS: provide instructions for adding the site to the home screen using
  the browser's sharing/menu interface. Exact labels depend on OS and browser.
- Android: use the browser's installation UI where available.
- Desktop: support installation when the browser exposes it.
- Do not depend on an install-prompt API being available everywhere.
- Do not assume standalone mode provides a Reload button or pull-to-refresh.

Retain the current responsive reading layout. Account for display safe areas
where necessary, maintain text zoom and light/dark themes, and do not disable
ordinary browser gestures to imitate native navigation.

## 4. Online-first navigation and refresh

### Core policy

Use network-first for same-origin HTML navigation:

1. Request the destination from the network, revalidating or bypassing the
   browser's HTTP cache as appropriate.
2. When a valid successful response arrives, display it and save an offline copy.
3. If the network is unavailable, use a compatible saved copy of that URL.
4. If there is no saved copy, show a dedicated offline-unavailable page with Home,
   downloaded content, and Retry actions.

Do not use cache-first or stale-while-revalidate for HTML. Those policies can
show an old page on refresh even when a new deployment is available.

Only cache approved same-origin GET requests. Do not cache errors, opaque
responses, external articles, video streams, or arbitrary redirected destinations.
Keep fragments for reading position but exclude them from cache keys; fragments
are not sent in HTTP requests. Normalize only known control parameters such as
`launch=pwa`, not every query parameter.

### Refresh contract

"Latest push" means the latest successful Pages deployment, after GitHub Actions
has finished building and publishing it. A failed build or deployment does not
update the installed app.

Refresh should:

- Stay on the current URL, including its verse anchor.
- Request current HTML rather than immediately return an offline copy.
- Use matching styles and scripts for the returned HTML.
- Restore the reading position where possible.
- Report when it had to use saved content instead.
- Never claim an update succeeded when a request failed.

GitHub Pages and its CDN can temporarily serve an older deployment. Browser cache
control alone cannot promise instant visibility of a just-pushed commit. Do not
promise freshness before deployment completes or claim that a query parameter
guarantees bypassing every upstream cache.

Provide an in-app Refresh action. Do not forcibly reload a chapter while the
reader is reading, either after a deployment or when connectivity returns.

### Slow connections and server errors

Recommended starting timeout: five seconds before offering or using an available
offline copy. This value requires real-device testing.

An explicit Refresh should visibly attempt the network. If it falls back, say
that the latest content could not be retrieved and a saved copy is being shown.
Do not leave requests hanging indefinitely when there is no saved copy.

Treat failures distinctly:

- Network failure or timeout: saved-copy fallback.
- Temporary server failure: saved-copy fallback with an explanatory status.
- HTTP 404: show the real not-found result rather than silently resurrect a removed
  page. An older downloaded page can still be offered explicitly.

Do not trust `navigator.onLine` as proof that the site is reachable. Use actual
request outcomes; online/offline events are only hints.

## 5. Offline reading and downloads

### Automatic saving

Save successfully viewed chapters, book indexes, topic pages, and navigation
pages, together with their required local assets.

Keep a bounded cache for incidental visits. Explicit user downloads should not
be evicted by the app merely because more pages are browsed.

Offline availability is conditional: the browser or OS may reclaim storage,
and clearing site data removes saved content.

### Explicit download groups

Generate download groups from actual Eleventy page URLs, not guessed filenames:

- A book: its index plus every chapter.
- The Bible: all book indexes and chapters.
- Topics: the topic index and all topic pages.
- Complete site: the union of reading pages and required local assets.

Every group should also include the Home page and offline fallback interface.
Required assets include fonts, styles, scripts, and app icons.

Do not include the empty generated resource-record pages. Resource cards are
already part of topic HTML. External destinations remain online-only.

A topic-only download does not imply that every linked Bible chapter has been
saved. Make this limitation clear; a complete download covers internal reading
links.

### Download interface

Show:

- Scope, estimated size, and explicit download action.
- Progress as completed pages/files out of total, plus an accessible status.
- Cancel and Retry for incomplete downloads.
- Completion only after every required response and dependency is stored.
- Downloaded version, update availability when known, and removal controls.
- Clear errors for insufficient storage, failed requests, and interrupted work.

Use bounded concurrency, provisionally four requests at a time. Do not issue
approximately 1,500 simultaneous requests.

Mobile apps can be suspended when backgrounded. Persist completed download
progress and re-check it on return. Do not rely on a worker staying alive for an
entire download or guarantee completion while the device is locked.

## 6. Releases, assets, and safe updates

### Release metadata

Produce a release catalog alongside the generated site. Recommended shape:

```json
{
  "schemaVersion": 1,
  "releaseId": "unique-build-identifier",
  "commit": "full-git-commit-sha",
  "files": [
    {
      "url": "/books/01-genesis/01/",
      "bytes": 12345,
      "sha256": "digest-of-generated-response-body"
    }
  ],
  "groups": {
    "bible": ["/books/01-genesis/", "/books/01-genesis/01/"],
    "topics": ["/topics/"]
  }
}
```

This is a schema illustration, not a complete catalog. Generate the actual
entries from the output and Eleventy metadata. Include local assets, group
membership, and content digests. Exclude the catalog itself from its digest list
to avoid a circular definition.

Use a release identifier unique to the deployed build and a separate cache/schema
version for incompatible implementation changes. Do not use only the footer's
calendar date or package version. Local development also needs an identifier that
changes when relevant output changes without a commit.

### Asset compatibility

Use content-fingerprinted CSS and JavaScript URLs, with matching references in
HTML. The current content-hash query parameters, such as `/css/styles.css?v=HASH`,
address ordinary browser caching. For durable offline generations, prefer
fingerprinted filenames or explicitly retain and verify each asset version; a
query parameter alone does not preserve old bytes on the server.

Stylesheets must also reference the correct font URLs. Each saved page must keep
the assets it requires available.

Fingerprinting alone is insufficient: a new Pages deployment may remove old asset
URLs. The cache must retain old dependencies while old saved pages still use them.
Do not delete every old asset cache when a new worker activates.

### Complete download updates

Keep the previous complete download usable while preparing its replacement:

1. Fetch current release metadata from the network.
2. Download into a staging generation, reusing only verified unchanged content.
3. Verify response success, expected content, digests, and asset dependencies.
4. Mark the new group complete only after all required files exist.
5. Switch the active download reference to the completed generation.
6. Clean up unneeded staging and older generations without breaking retained pages.

Cache Storage does not provide a transaction across hundreds of files. Use a
small IndexedDB record for group state and completion markers; recovery after
interruption must not mistake a partial group for a complete one.

If a deployment changes midway through downloading, digest mismatches or failed
requests should leave the previous complete group intact. Retry against a fresh
catalog rather than mark a mixed generation complete.

Refreshing one online page need not update all downloaded books immediately.
Show that the complete download has an older version and offer its update.

### Service worker lifecycle

Serve the worker at a stable root URL, for example `/sw.js`, with scope `/`.
Use a compatible JavaScript response type and request worker updates without
depending on an old HTTP cache entry.

Keep page-to-worker messages schema-versioned. Refreshing must not require closing
all app windows just to make fresh HTML available.

Do not blindly combine `skipWaiting()`, `clients.claim()`, and an automatic page
reload: that can interrupt reading or pair an old page with incompatible logic.
Compatible worker updates may activate without a forced reload; incompatible
changes need a deliberate handoff and recovery policy.

Include a rollback/recovery approach for a faulty worker. Unregistering it must
not automatically destroy downloaded content or reading position.

## 7. Resume the previous page

### Locally stored state

Keep one small, schema-versioned reading-location record on the device:

```json
{
  "schemaVersion": 1,
  "url": "/books/01-genesis/01/#1:12",
  "scrollY": 640,
  "anchor": "1:12",
  "updatedAt": "ISO-8601-timestamp"
}
```

The chapter-and-verse anchor format above matches the repository's generated
verse IDs; it is not `#verse-12`.

Use localStorage for this small record, not for HTML downloads. Restrict stored
destinations to valid same-origin reading URLs. Exclude launch/control parameters
and offline-management/error pages.

Save on successful page display, hash changes, and throttled scroll updates.
Flush when the document becomes hidden or on `pagehide`; do not rely on `unload`.
Record restored positions only after restoration finishes, so the initial zero
scroll position does not overwrite the saved one.

### Launch and navigation rules

| Situation | Behavior |
| --- | --- |
| Home-screen launch through `/?launch=pwa` | Resume the saved reading page if valid and available. |
| Normal visit to `/` or use of Home | Show Home; do not immediately redirect back to reading. |
| Specific chapter/topic link | Honor that link, including its anchor. |
| Refresh | Reload this page; do not redirect to some different saved URL. |
| Back/forward navigation | Preserve the browser's normal history and scroll restoration. |
| Offline launch, saved page available | Resume it from local storage/cache. |
| Offline launch, saved page missing | Explain and offer Home/downloaded content; do not redirect-loop. |

Check for explicit destination parameters or fragments before applying launch
resume. Treat the manifest launch marker as a best-effort signal and verify actual
iOS/Android relaunch behavior; some platforms may preserve an existing app window
instead of navigating to `start_url`.

Do not overwrite the saved reading page with the temporary launch Home page.
Remove the control marker from visible/history URLs once handled, without adding
an extra history entry.

### Position restoration

- Explicit verse links take precedence over an older saved scroll position.
- For a resumed chapter, prefer a nearby verse anchor, with a small saved offset
  if needed; exact pixels can change with fonts, orientation, or new content.
- For pages without a suitable anchor, use a clamped saved scroll position.
- Restore after page layout, local fonts, and existing disclosure initialization
  are ready, without repeatedly yanking the viewport.
- Do not fight native back/forward restoration or steal keyboard/screen-reader
  focus.
- If content changed or an anchor disappeared, use the best valid position rather
  than fail to open the page.

Remembering expanded lists is not part of the confirmed scope. Restoration should
work with the existing initial list state and must not change the random-seven
preview behavior.

## 8. Storage, privacy, and limits

### Measured baseline

The existing generated output was measured on December 23, 2026, without
rebuilding it:

| Content | Bytes | Approximate decimal MB |
| --- | ---: | ---: |
| Books and chapters | 10,358,496 | 10.36 |
| Topics | 1,797,258 | 1.80 |
| Fonts, CSS, JavaScript, and Home | 315,376 | 0.32 |
| Total generated site | 12,471,130 | 12.47 |

The total includes 1,554 files, of which 78 resource HTML files contain zero bytes.
Future PWA icons, worker, catalogs, and interface pages are not yet included.

Allow approximately 15-25 MB as a preliminary complete-download budget, not a
guaranteed device measurement. Browser metadata, IndexedDB records, other HTTP
caches, and storage allocation add overhead. Staging an update can temporarily
require another content generation.

The saved URL/position record is expected to be under a kilobyte. Actual persistent
storage allocation will be larger than the JSON alone.

### Storage behavior

- Use `navigator.storage.estimate()` where supported, treating the result as an
  estimate rather than an exact per-download total.
- Request persistent storage after explicit download intent where supported;
  denial or lack of support is not fatal.
- Handle quota errors explicitly and keep previous complete downloads intact.
- Offer removal of a selected download and clearing all offline content.
- Keep reading-position reset separate from download removal.
- Verify availability from stored records and files, not just a stale "downloaded"
  label.

All data stays within this site's browser/app storage. No analytics, history
upload, account, or cross-device synchronization is required. Reading locations
can reveal personal study activity, so keep only the necessary last location
rather than an accumulating browsing history.

Browser and installed-app storage may not be shared on every platform. Do not
promise that downloads made in a browser will always appear in an installed app.

## 9. Accessibility and interface behavior

- Use native buttons, visible labels, keyboard focus styles, and adequate touch
  targets.
- Use polite live regions for connectivity, refresh outcomes, download progress,
  completion, and failure. Throttle progress announcements.
- Indicate offline/saved state with text, not color alone.
- Distinguish "saved copy in use" from "device reports offline"; a network failure
  or timeout can occur while the device still reports a connection.
- Preserve current skip links, headings, reading navigation, print behavior, and
  existing disclosure announcements.
- Do not jump to the bottom of a page when controls change.
- Avoid unsolicited reloads or focus movement when connectivity changes.
- Keep the normal website usable with JavaScript disabled or unsupported storage.
- Surface expected storage/worker failures with useful user messages and
  diagnostic logging; do not silently report success.

## 10. Proposed implementation changes

These are likely additions, not files created by this specification:

- Manifest and approved app icons under the Eleventy input directory.
- Root-scoped service worker emitted as `/sw.js`.
- Shared client script for registration, resume, refresh, and status.
- An offline fallback page and offline-download management interface.
- A small IndexedDB layer for download groups, staging state, and release metadata.
- Build-generated release catalog and fingerprinted asset references.
- Focused tests for new behavior.

Use the existing plain JavaScript and Node tooling where practical. No client
framework or PWA dependency is required by the design. Extract shared storage or
message helpers only where needed to prevent client/worker inconsistencies.

Build integration will need to:

1. Generate fingerprinted assets and make their URLs available to templates.
2. Render the existing Eleventy pages with those references.
3. Generate the release catalog from final output and actual page collections.
4. Verify that catalog entries, digests, groups, and referenced assets resolve.
5. Upload the resulting output through the existing Pages workflow.

Tests that import Eleventy configuration and stub its hooks may need corresponding
updates if new hooks or build data are introduced.

Do not fix unrelated metadata, license, or content issues as part of this work.
If source-link checks block a production build, report the specific cause and
resolve it with appropriate authorization rather than bypassing the check.

## 11. Verification and acceptance criteria

### Automated checks

Use existing Node tests for focused behavior and add browser integration coverage
where real service worker/storage behavior cannot be simulated reliably:

- Manifest metadata, icons, worker scope, and shared script references are valid.
- Online navigation and Refresh obtain new deployed HTML, not stale local HTML.
- Changed CSS/scripts match new HTML; unchanged assets can be reused safely.
- Network failure, timeout, 404, and server failure have distinct correct outcomes.
- Saved pages and required assets render offline.
- An uncached offline destination shows a useful fallback rather than a blank page.
- External resources are not cached as offline content.
- Interrupted, cancelled, quota-failed, and mixed-release downloads never report
  complete; the prior complete download remains usable.
- Worker updates preserve reading and work with an already open app window.
- Resume preserves real verse anchors and does not override Home, direct links,
  refresh, or browser history.
- Unavailable storage and malformed stored state produce a usable website and
  explicit diagnostics.
- Existing disclosure, random preview, focus, and scroll behavior stays intact.

Run the smallest relevant tests first, then source validation and the production
build. The complete deliverable must pass the existing workflow checks.

### Real-device checks

Verify on iPhone, iPad, and Android, in both browser and installed modes:

1. Install and launch; confirm icon, standalone presentation, and readable layout.
2. Download content and confirm reported completion.
3. Disable connectivity, close/reopen the app, and read downloaded chapters.
4. Follow previous/next, book-index, topic, and verse links offline.
5. Attempt a missing offline page and recover through the fallback interface.
6. Restore connectivity, deploy changed chapter content and an asset change, then
   Refresh without closing every window; verify the new release is shown.
7. Resume after leaving a chapter mid-page; verify Home and direct links still work.
8. Interrupt a download by backgrounding/closing the app; verify recovery.
9. Test VoiceOver/TalkBack, keyboard controls, text zoom, dark mode, and rotation.
10. Measure steady-state and update storage instead of relying only on file sizes.

Browser network-offline emulation is useful but not a substitute for mobile
airplane-mode, suspension, relaunch, and storage tests.

## 12. Decisions needed before implementation

The core online-first/offline-fallback/resume behavior is agreed. Confirm:

1. App icon artwork and preferred short display name.
2. Which download choices to expose: books, Bible, topics, complete site.
3. Where Refresh, offline status, and download controls should appear.
4. Whether completed downloads update only on request or also while the app is
   actively open and online. Recommended initial default: explicit bulk updates,
   with visited pages refreshed automatically.
5. Whether download settings should restrict automatic updates on cellular data.
   Browsers cannot reliably identify every metered connection; explicit consent
   is the safest baseline.
6. Initial incidental-cache limit and timeout. Proposed defaults: approximately
   100 visited pages and a five-second network wait before saved-copy fallback.
7. Old-release retention and temporary storage budget during updates.
8. Minimum supported OS/browser versions and access to real devices for testing.

Re-measure the latest successful build before implementation. Record these
decisions without expanding into accounts, synchronization, notifications, or
native-store distribution unless separately requested.

## References

- [MDN: Progressive web apps](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps)
- [MDN: PWA caching strategies](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- [MDN: Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Manifest)
- [MDN: Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [MDN: StorageManager](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager)

Platform installation labels and support change over time. Recheck current
platform guidance when implementing and testing.
