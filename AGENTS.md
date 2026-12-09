# AGENTS.md

Static site served by GitHub Pages at **https://simson.io/tools/**. No build step, no package.json, no framework.

```
index.html            outer chrome: landing grid, search palette, tool view (iframe). Rarely changes.
tools.json            registry of all tools; the chrome renders only from this file.
media/tools.json      registry of the media collection (see "Media tools"); fetched only on demand.
media/<slug>/         one media tool per folder, same rules as a tool folder
opensearch.xml        lets browsers add the site as a search engine (?q= opens the match or the palette)
sw.js                 service worker: offline copies of everything, silent updates (see "Offline and updates")
manifest.webmanifest  makes the site installable as an app (PWA); icons in icons/
scripts/check-tools.mjs   validates tools.json and media/tools.json (node, no deps)
<slug>/index.html     one self-contained tool per folder
<slug>/screenshot.png optional preview image
<slug>/README.md      optional short description (shown on GitHub)
```

Routing: `simson.io/tools/<slug>/` is the tool on its own; `simson.io/tools/#<slug>` is the same tool inside the chrome (iframe + sidebar). Order in `tools.json` = display order and the `1`–`9` shortcuts, so append new tools at the end unless asked otherwise.

## Media tools

A second, rarely used collection for media-heavy generators (video exports, large remote data). The chrome's `tools | media` switcher (right of the navbar, key `m`) swaps to it; the whole chrome then uses a forest-green accent instead of red. `media/tools.json` and anything in `media/` are only fetched when someone switches to media or opens a media link, so the main page stays light.

- Routing: `#media` is the media landing page, `#media/<slug>` a media tool in the chrome, `simson.io/tools/media/<slug>/` the tool on its own.
- Add one exactly like a tool, but in `media/<slug>/index.html` and `media/tools.json`, and set `output` (`"image"`, `"video"` or both). Paths in `media/tools.json` (`screenshot`) stay repo-relative, e.g. `media/<slug>/screenshot.png`.
- Slugs and emoji are unique across both registries (the checker enforces it).
- Style: same as "Common styling" with `--accent: #2F6B3A; --accent-ink: #22512B; --accent-bg: #EBF4ED;`.
- Keep big data out of the repo: fetch it at runtime from a public, keyless source (CORS-enabled), only what's needed for the current view. Example: `contour-backgrounds` loads AWS Terrain Tiles on demand.

## Adding a tool (the usual task)

You almost never need to read or touch `index.html`. Do this:

1. **Local tool**: create `<slug>/index.html` (kebab-case slug, single file, see "Tool rules"). Skip for tools hosted elsewhere.
2. **Register it**: append an entry to `tools.json`, including one identifying `emoji`.
3. **Optional**: add `<slug>/screenshot.png` (16:10, ~1280×800, top of the UI is what shows in cards) and a 2–4 line `<slug>/README.md`.
4. **Check**: `node scripts/check-tools.mjs`.

### `tools.json` entry

```json
{
  "slug": "json-formatter",
  "name": "JSON Formatter",
  "emoji": "🧹",
  "description": "One sentence, what it does. Shown on cards and in search.",
  "tags": ["data", "json"],
  "keywords": ["pretty", "format", "minify", "validate"],
  "screenshot": "json-formatter/screenshot.png",
  "added": "2026-10-29"
}
```

| field | required | notes |
|---|---|---|
| `slug` | yes | kebab-case, unique. Folder name for local tools; also the `#hash` in the chrome. |
| `name` | yes | Title-case display name. |
| `emoji` | yes | Exactly one emoji that identifies the tool in place of a logo, e.g. `"✂️"`. The chrome shows it as an icon (rounded grey square) next to the name in the sidebar, landing grid, search and breadcrumb, and large as the card placeholder when there's no screenshot. Pick one not used by another tool; the checker rejects anything but a single emoji. |
| `description` | yes | One or two sentences, no trailing marketing. |
| `tags` | yes | Lowercase, no `#`, short. They power the tag cloud and `#tag` search, so only use tags someone would actually filter by: a domain or a distinctive file format (`img`, `pdf`, `json`, `csv`, `excel`, `svg`, `data`, `text`, `qr`, `color`, `convert`, …). Reuse existing tags. No fluff: no formats nearly every tool in a domain handles (`png`), no feature names (`crop`, `merge`), no tag that just restates the name; those go in `keywords`. Less is more: 1–5 tags. |
| `keywords` | no | Extra search-only terms (synonyms, file extensions). Not displayed. |
| `url` | no | **Omit for tools in this repo** (defaults to `./<slug>/`). Set to an absolute `https://` URL for a tool hosted elsewhere; then no folder is needed. |
| `screenshot` | no | Repo-relative path or absolute URL. Without it a neutral placeholder is shown. |
| `embed` | no | Default `true`. Set `false` if the tool can't run in an iframe (external site sends `X-Frame-Options`/CSP `frame-ancestors`, needs top-level navigation, OAuth popups, etc.). The chrome then shows an "open in new tab" button instead. |
| `source` | no | Link to source code. Defaults to the GitHub folder for local tools. |
| `added` | no | `YYYY-MM-DD`. |
| `output` | no | What a media tool produces: `"image"`, `"video"`, or `["video", "image"]` for both (main one first). Shown as a badge on its card and as the image/video filter on the media landing page; `#image`/`#video` find it in search. Set it on every media tool. |

External tool example, nothing else to add to the repo:

```json
{
  "slug": "some-hosted-tool",
  "name": "Some Hosted Tool",
  "emoji": "🧰",
  "description": "What it does.",
  "tags": ["text"],
  "url": "https://example.com/tool/",
  "screenshot": "https://example.com/tool/preview.png",
  "embed": false
}
```

## Convenience first (central design principle)

A tool should get the user to a result in as few steps as possible. Accept input in every way people try, start working right away, and make the result easy to take away.

- **Every input path.** Anything that takes a file offers a file picker *and* drag and drop. The drop target is the **whole tool/page**, not a small "drop here" box, with a clear full-window overlay while dragging. Where it makes sense, also accept paste (`Ctrl/⌘+V` of images, files or text) and several files at once.
- **No unnecessary clicks.** Process input as soon as it arrives, with no separate "Convert"/"Go" button unless the work is slow or destructive. Pick sensible defaults so the common case needs no settings, and update output live as options change.
- **Easy output.** One-click copy to clipboard and download, with useful filenames (derived from the input name). Show the result immediately, ideally with a preview.
- **Quick to repeat.** Dropping or pasting new input replaces the old one without a reset step. Remembering the last-used options in `localStorage` is welcome.
- **Obvious at a glance.** The empty state says what to do ("Drop an image anywhere, paste, or choose a file"), focus lands on the main input, and errors say what went wrong in plain words.

## Tool rules

- **Self-contained single `index.html`.** Inline CSS/JS. Libraries from a CDN with a pinned version (cdnjs preferred, e.g. `https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js`). Never `@latest`. No build step.
- **Client-side only.** No servers, no API keys; files the user drops stay in the browser.
- **Works standalone and inside the iframe.** Don't use `window.top`/`parent`, don't add a site header, "back to tools" link or nav: the chrome provides those. Downloads via `<a download>`/Blob and the clipboard API work in the iframe.
- **Keyboard**: the chrome uses `, . b c m o h / 1-9 Esc` and `⌘/Ctrl+P`/`K`, but only while focus is in the chrome, so tools may use any keys. If a tool adds shortcuts, match on `e.key` (not `e.code`), ignore events with `altKey` (AltGr on Windows is ctrl+alt), and pick keys typed without AltGr/Option on a German QWERTZ layout (so no `[ ] { } \ | @ ~`).
- **Responsive** down to 390 px width, `<meta name="viewport" content="width=device-width, initial-scale=1">`, `<title>` = the tool's `name`.

## Common styling

Tools may have their own look, but new ones should default to the site's style so they sit well inside the chrome. Paste this as a starting point and build on it:

```html
<link href="https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500&family=Roboto+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root {
  --ink: #333333;        /* body text */
  --muted: #666666;      /* secondary text (passes AA on white) */
  --faint: #767676;      /* labels, hints (min. grey on white) */
  --line: #E8E8E8;       /* borders, dividers */
  --line-strong: #D6D6D6;/* input borders */
  --bg: #FFFFFF;
  --soft: #FAFAFA;       /* inputs, kbd, subtle panels */
  --accent: #DC3522;     /* simson.io red: links, focus, primary buttons */
  --accent-ink: #B32A1A; /* red text on light bg, hover */
  --accent-bg: #FCEFED;  /* selected/active background */
  --radius: 6px;
  --sans: 'Roboto', system-ui, sans-serif;
  --mono: 'Roboto Mono', ui-monospace, monospace;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 300 16px/1.5 var(--sans); }
h1, h2 { font-weight: 300; margin: 0; }            /* headings are light, not bold */
a { color: var(--accent-ink); }
.card { border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; }
.btn { height: 44px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: var(--radius);
       background: var(--soft); color: var(--ink); font: inherit; font-weight: 400; cursor: pointer; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn.primary:hover { background: var(--accent-ink); }
input, select, textarea { font: inherit; border: 1px solid var(--line-strong); border-radius: var(--radius);
       background: var(--soft); padding: 8px 10px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
code, kbd { font-family: var(--mono); }
</style>
```

Style principles: white ground, light (300) Roboto, thin 1 px grey lines, one red accent used sparingly, 6 px radii, no gradients/glows/emoji-as-icons inside tools (the chrome's tool emoji are the one exception), inline stroke SVG icons, touch targets ≥ 44 px.

## Offline and updates

The site is a PWA: `index.html` registers `sw.js`, which keeps the chrome and every local tool (both registries, run in the iframe or on their own) working offline, and picks up new versions without anyone reloading. Nothing to maintain when adding a tool:

- The list of what to keep offline comes from `tools.json` and `media/tools.json` at runtime: each local tool's page, its screenshot, and the CDN files its page names (`<script src>`, `<link href>`, Google Fonts and their font files, and any `https://…/file.js|.mjs|.css|.wasm` string in the source).
- **Files loaded on demand under a URL the code builds** (e.g. `BASE + 'pdf.worker.min.mjs'`) or the tool's own extra files (e.g. `example.jpg`) aren't found in the source. List them in the head so they're available offline from the start: `<meta name="offline-assets" content="https://…/a.mjs example.jpg">` (relative URLs resolve against the tool's page). Anything missed is still cached the first time it's used.
- Only CDN hosts in `CDN_HOSTS` in `sw.js` are cached (cdnjs, jsDelivr, unpkg, esm.sh, Skypack, Tailwind CDN, Google Fonts). Add a host there if a tool needs another CDN offline. Runtime data (map tiles, APIs) is never cached.
- Pages and `*.json` are network-first (revalidated on every load, falling back to the cache when offline or after 3.5 s); pinned CDN files are cache-first; the rest stale-while-revalidate.
- Opening or refreshing the site always gives the latest version. An open tab also checks when it comes back to the foreground and every 5 minutes, and applies only what changed, at a moment that interrupts nobody:
  - `tools.json` / `media/tools.json`: the lists re-render in place, so a new tool appears without a reload (and is saved for offline use right away);
  - the open tool: its iframe reloads quietly if nobody has used it yet, otherwise it's fresh the next time it's opened;
  - the chrome (`index.html`, a site-wide change): reloads right away on the landing page or in a background tab, otherwise with the next move to another tool or page.
  Only while an update has to wait does the search field turn light red and offer "Reload" (`#updateChip`); most people never see it. Changes to `sw.js` itself take over quietly.
- External tools (`url` set) can't work offline; the chrome says so instead of showing a browser error.
- Bump `VERSION` in `sw.js` only when its caching logic changes; content changes need nothing.

## Running locally

`tools.json` is loaded with `fetch`, so serve over HTTP rather than opening the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/ (chrome) or http://localhost:8000/<slug>/ (tool alone).

## Changing the chrome (rare)

Only when explicitly asked. Everything is in `index.html`: CSS tokens at the top of `<style>`, then markup, then one IIFE script (`SETS` lists the two collections, `normalize()` defines the defaults for `tools.json` fields; `onKey()` holds all shortcuts and must stay in sync with `SHORTCUTS`). If you add a field to `tools.json`, add it to `normalize()`, to the `KNOWN` set in `scripts/check-tools.mjs`, and to the table above. The design source is the "simson.io/tools" Claude Design canvas.
