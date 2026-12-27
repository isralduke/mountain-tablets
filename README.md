# Mountain Tablets

A static Bible-reading and topical-study site built with Eleventy. Content is Markdown with YAML front matter. Nunjucks templates turn it into linked book, chapter, and topic pages.

## Human Created

The curated, reading experience is human-created, by me, Isral Duke. It comes from my own years of study and reflection. The name Mountain Tablets comes from the reading and note-taking hours spent while using a tablet. Moses got the tablets from God and I read and reflected on my iPad.

This means if you disagree with some topic and verse or book associations, it reflects my personal study and interpretation rather than an objective or universally accepted view. It also means I didn’t use AI to produce those associations.

## AI Supported

I personally created the initial schema for linking books to topics. The content came from my own notes, but I used a mixture of Claude Code and VS Code Copilot to assist with repetitive tasks and code generation, consistency, and formatting. I have no interest in hand-cleaning the 1400 or so .md and .yml files. These same AI tools were used to write build scripts, nunjucks logic, JS etc. As a designer who can do some front-end development, I leveraged them to maintain consistency and reduce repetitive coding tasks. 

## Requirements

- Node.js and npm. Eleventy 3 requires Node.js 18 or newer; use a currently
  supported Node.js LTS release. Build and development-server checks were run
  with Node.js 22.15.1 and npm 10.9.2.
- Git and a checkout containing commit history are required when building
  or serving the site, to calculate the footer's last-update date.

No database, API keys, or environment variables are required.

## Install

```sh
git clone https://github.com/isralduke/mountain-tablets.git
cd mountain-tablets
npm ci
```

Run commands from the repository root. `npm ci` installs the locked dependencies,
including the development dependencies needed to build the site.

## Run locally

```sh
npm run dev
```

Open <http://localhost:8080>. Eleventy watches source files and rebuilds when
they change. Stop the server with `Ctrl+C`. `npm start` runs the same command.
To choose a different port:

```sh
npm run dev -- --port=8097
```

## Website icons

`npm run dev` and `npm run build` first save the favicon of any new website in
[_input/resources/](./_input/resources/). If you add one while the dev server is
running, restart it or run `npm run resources:favicons`. Commit the new icons.

Icons go in [_input/images/favicons/](./_input/images/favicons/), one per site.
Sites that refuse are listed, and their cards show a globe. To use your own icon,
save it there under the site's name, such as `example.com.png`.

## Search

The search box on every page suggests seven results, and `/search/` lists all of
them, in this order:

1. A Bible reference, such as "John 3:16". A chapter or verse is shown alone.
2. Topics whose title or `keywords` appear in the search, even inside a
   sentence, with their verses, key verses first.
3. Other topics that mention the words.
4. Chapters of the Bible, each linked to its best matching verse.

Give a topic keywords in its front matter, as one line or a list:

```yaml
keywords: divination, witchcraft, magic spells
```

[Pagefind](https://pagefind.app) indexes the finished pages at the end of
`npm run build`. `npm run dev` does this once, when it starts, so restart it to
search the text of later edits. The matching rules are in
[_input/js/search.js](./_input/js/search.js).

## Offline app

Readers can install the site on a phone and save all of it for reading without a
connection. The build packs the site into `/offline/files/`; see
[pwa-spec.md](./pwa-spec.md) for how it works and what is left to do.

## Build

```sh
npm run build
```

Eleventy reads [_input/](./_input/) and writes the generated site to
[_output/](./_output/). Publish that directory with a static web server.
The templates use root-relative links, so serve it at the domain root unless
you first adapt the URL handling for subdirectory hosting.

Stylesheet and script URLs include a content hash calculated during rendering.
After a deployment, normal browser reloads fetch changed assets under new URLs
instead of reusing outdated cached versions; unchanged assets remain cacheable.
This does not clear the browser's cache or stored site data, and freshness still
depends on receiving the latest deployed HTML from GitHub Pages.

Every page includes a shared footer linking to the GitHub repository and
LinkedIn profile configured in [_input/_data/site.yaml](./_input/_data/site.yaml).
Its last-update date comes from the latest Git commit, displayed in UTC; it
does not use the build date or reflect uncommitted edits.
