# Tools ⚒️

A collection of small web-based tools and utilities. At least the first iteration of most / all of these is AI generated, usually via Claude Artifacts.

**Browse and search them at [simson.io/tools](https://simson.io/tools/).** The list of tools lives in [`tools.json`](./tools.json); each local tool is a self-contained `index.html` in its own folder. Rarely used, media-heavy generators (video, large data) live separately in [`media/`](./media/) with their own [`media/tools.json`](./media/tools.json), behind the `tools | media` switch. See [`AGENTS.md`](./AGENTS.md) for how to add one.

The site installs as an app (PWA) and works offline, tools included; new versions are picked up automatically ([`sw.js`](./sw.js)).

## License

Unless otherwise specified, all tools are under MIT license.
