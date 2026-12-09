// Service worker for simson.io/tools: offline support and silent updates, for the chrome and for
// every tool, including tools running in the chrome's iframe. No build step, no precache list to
// maintain: the list of pages to keep offline comes from tools.json and media/tools.json.
//
// Strategies
//   pages, *.json, *.xml, *.webmanifest   network first (revalidated on every load, so online visitors
//                                          always get the latest version); the cache answers when
//                                          offline or when the network takes longer than NET_TIMEOUT.
//   other files in this folder             stale-while-revalidate (screenshots, data files).
//   pinned CDN files                       cache first (a versioned URL never changes).
//   unpinned CDN files, Google Fonts CSS   stale-while-revalidate.
//   anything else (map tiles, APIs, …)     not touched.
//
// Updates: a changed page that was served from the cache is announced to open windows with
// {type: 'updated', urls}; the chrome applies it only where it changed (see setupOffline in
// index.html). The chrome also sends {type: 'check'} when the tab comes back to the foreground and
// every few minutes. A changed tools.json saves new tools for offline use straight away.
// See AGENTS.md ("Offline and updates").
'use strict';

const VERSION = 1;                         // bump when this file's caching logic changes
const PREFIX = 'simson-tools-';            // the origin hosts other apps: only touch our own caches
const CACHE = PREFIX + 'v' + VERSION;
const SCOPE = self.registration.scope;     // https://simson.io/tools/
const NET_TIMEOUT = 3500;                  // ms before a slow network loses to the cache
const WARM_EVERY = 6 * 60 * 60 * 1000;     // refresh all offline copies at most this often
const WARM_MARK = SCOPE + '__offline-warmed';

// CDNs whose files are worth keeping offline. Everything else cross-origin goes straight to the network.
const CDN_HOSTS = new Set([
  'cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'esm.sh', 'cdn.skypack.dev',
  'cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'
]);
const SHELL = ['./', 'tools.json', 'media/tools.json', 'manifest.webmanifest', 'opensearch.xml',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

const abs = (u) => new URL(u, SCOPE).href;
const inScope = (u) => u.startsWith(SCOPE);
// A versioned CDN URL (name@1.2.3, /1.2.3/, /r128/) never changes, so the cache can answer first.
const isPinned = (u) => {
  const { hostname, pathname } = new URL(u);
  if (hostname === 'fonts.gstatic.com') return true;
  if (/@latest\b/.test(pathname)) return false;
  return /@\d|\/v?\d+\.\d+(\.\d+)?[/.-]|\/r\d+\//.test(pathname);
};
// Pages are stored without their query, so ?q=… opens offline too.
const pageKey = (u) => { const x = new URL(u); x.search = ''; x.hash = ''; return x.href; };
const isRegistry = (u) => u === abs('tools.json') || u === abs('media/tools.json');
const isPageish = (u) => /\/$|\.html$|\.json$|\.xml$|\.webmanifest$/.test(new URL(u).pathname);

/* ---------- lifecycle ---------- */

self.addEventListener('install', (event) => {
  // Only the chrome itself is needed to start offline; everything else is warmed in the background.
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => fetchAndStore(c, abs(u)).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    // Carry over what an older version stored so an update never makes tools unavailable offline.
    if (old.length) {
      const cache = await caches.open(CACHE);
      for (const k of old) {
        const oc = await caches.open(k);
        for (const req of await oc.keys()) {
          if (req.url === WARM_MARK || await cache.match(req)) continue;
          const res = await oc.match(req);
          if (res) await cache.put(req, res);
        }
        await caches.delete(k);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  const port = event.ports && event.ports[0];
  if (msg.type === 'warm') {
    event.waitUntil(warm(!!msg.force).catch(() => {}));
  } else if (msg.type === 'check') {
    event.waitUntil((async () => {
      const changed = await check(msg.urls || []).catch(() => []);
      if (port) port.postMessage({ type: 'checked', changed });
      await warm(changed.some(isRegistry)).catch(() => {});
    })());
  }
});

/* ---------- fetch ---------- */

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = req.url;
  const { hostname, origin } = new URL(url);

  if (req.mode === 'navigate') {
    if (inScope(url)) event.respondWith(networkFirst(event, pageKey(url), true));
    return;
  }
  if (origin === self.location.origin) {
    if (!inScope(url) || url === abs('sw.js')) return;
    if (isPageish(url)) event.respondWith(networkFirst(event, url, false));
    else event.respondWith(staleWhileRevalidate(event, req, url));
    return;
  }
  if (CDN_HOSTS.has(hostname)) {
    event.respondWith(isPinned(url) ? cacheFirst(event, req) : staleWhileRevalidate(event, req, url));
  }
});

// Fetch the latest copy, revalidating against the server (GitHub Pages answers 304 when unchanged).
function fetchFresh(url) {
  return fetch(url, { cache: 'no-cache', credentials: 'same-origin' });
}

// Cross-origin: ask for a CORS response first, which works for <script src> and for module/fetch
// requests alike, and only fall back to an opaque one if the CDN refuses CORS.
async function fetchCdn(req) {
  try {
    const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
    if (res.ok) return res;
  } catch (e) { /* fall through */ }
  return fetch(req);
}

// Our own pages are stored only when not redirected: a redirected response can't answer a
// navigation. CDN files may redirect (cdn.tailwindcss.com, @latest) and are fine to keep.
const storable = (url, res) => res.type === 'opaque' || (res.ok && !(inScope(url) && res.redirected));

async function fetchAndStore(cache, url) {
  const res = inScope(url) ? await fetchFresh(url) : await fetchCdn(new Request(url));
  if (storable(url, res)) await cache.put(url, res.clone());
  return res;
}

async function networkFirst(event, key, isNav) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key, { ignoreSearch: isNav });
  const network = (async () => {
    const res = await fetchFresh(isNav ? event.request.url : key);
    if (res.ok && !res.redirected) {
      await cache.put(key, res.clone());
    }
    return res;
  })();
  // A new or changed tool: save it for offline use now, not at the next periodic refresh.
  if (isRegistry(key) && cached) {
    event.waitUntil(network.then((res) => (res.ok && differs(cached, res) ? warm(true) : null)).catch(() => {}));
  }

  if (!cached) {
    try {
      const res = await network;
      // A redirected response can't answer a navigation (GitHub Pages adds the trailing slash).
      if (isNav && res.redirected) return Response.redirect(res.url, 302);
      return res;
    } catch (e) {
      return isNav ? offlinePage() : Response.error();
    }
  }

  // Race the network against a timeout; the slow request keeps running and updates the cache.
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), NET_TIMEOUT); });
  const fresh = await Promise.race([network.catch(() => null), timeout]);
  clearTimeout(timer);
  // Any real answer wins (a 404 means the page is gone); a server error falls back to the cache.
  if (fresh && fresh.status < 500) return isNav && fresh.redirected ? Response.redirect(fresh.url, 302) : fresh;

  // Served from the cache: tell open windows if the network later shows a newer version.
  event.waitUntil(network.then((res) => {
    if (res.ok && !res.redirected && differs(cached, res)) return announce([key]);
  }).catch(() => {}));
  return cached;
}

async function staleWhileRevalidate(event, req, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url);
  const network = (inScope(url) ? fetchFresh(url) : fetchCdn(req)).then(async (res) => {
    if (storable(url, res)) await cache.put(url, res.clone());
    return res;
  });
  if (cached) {
    event.waitUntil(network.catch(() => {}));
    return cached;
  }
  return network.catch(() => Response.error());
}

async function cacheFirst(event, req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req.url);
  if (cached) return cached;
  try {
    const res = await fetchCdn(req);
    if (res.ok || res.type === 'opaque') event.waitUntil(cache.put(req.url, res.clone()));
    return res;
  } catch (e) {
    return Response.error();
  }
}

/* ---------- updates ---------- */

function differs(a, b) {
  const ea = a.headers.get('etag'), eb = b.headers.get('etag');
  if (ea && eb) return ea !== eb;
  const la = a.headers.get('last-modified'), lb = b.headers.get('last-modified');
  if (la && lb) return la !== lb;
  return a.headers.get('content-length') !== b.headers.get('content-length');
}

async function announce(urls) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  wins.forEach((w) => w.postMessage({ type: 'updated', urls }));
}

// Revalidate the given pages now; returns the ones that changed (and stores the new versions).
async function check(urls) {
  const cache = await caches.open(CACHE);
  const changed = [];
  await Promise.all(urls.map(abs).filter(inScope).map(pageKey).map(async (url) => {
    const cached = await cache.match(url);
    const res = await fetchFresh(url);
    if (!res.ok || res.redirected) return;
    await cache.put(url, res.clone());
    if (cached && differs(cached, res)) changed.push(url);
  }));
  return changed;
}

/* ---------- offline copies of every tool ---------- */

// Keeps every local tool (both registries) with its screenshot and the CDN files it names available
// offline. Runs in the background, at most every WARM_EVERY, and right after a new service worker.
let warming = null;
function warm(force) {
  return warming ||= doWarm(force).finally(() => { warming = null; });
}

async function doWarm(force) {
  const cache = await caches.open(CACHE);
  const mark = await cache.match(WARM_MARK);
  if (!force && mark && Date.now() - Number(await mark.text()) < WARM_EVERY) return;

  const pages = [];
  const files = [];
  for (const [reg, dir] of [['tools.json', ''], ['media/tools.json', 'media/']]) {
    let list = [];
    try {
      const res = await fetchFresh(abs(reg));
      if (!res.ok) continue;
      await cache.put(abs(reg), res.clone());
      list = await res.json();
    } catch (e) { continue; }
    for (const t of Array.isArray(list) ? list : []) {
      if (!t || !t.slug) continue;
      if (!t.url) pages.push(abs(dir + t.slug + '/'));
      if (t.screenshot && !/^https?:/.test(t.screenshot)) files.push(abs(t.screenshot));
    }
  }

  const deps = new Set();
  await pool(pages, 4, async (url) => {
    const res = await fetchFresh(url);
    if (!res.ok || res.redirected) return;
    await cache.put(url, res.clone());
    for (const d of dependencies(await res.text(), url)) deps.add(d);
  });
  // Same-origin files: refresh. CDN files: fetch once (pinned) or refresh (unpinned).
  await pool(files, 4, async (url) => { await fetchAndStore(cache, url); });
  await pool([...deps], 4, async (url) => {
    if (isPinned(url) && await cache.match(url)) return;
    const res = await fetchAndStore(cache, url);
    // Stylesheets (Google Fonts) name their font files; keep those too.
    if (res.ok && /css/.test(res.headers.get('content-type') || '')) {
      const css = await res.clone().text();
      const fonts = [...css.matchAll(/url\((['"]?)(https:[^'")]+)\1\)/g)].map((m) => m[2])
        .filter((u) => CDN_HOSTS.has(new URL(u).hostname));
      await pool(fonts, 4, async (f) => { if (!await cache.match(f)) await fetchAndStore(cache, f); });
    }
  });
  await cache.put(WARM_MARK, new Response(String(Date.now())));
}

// CDN files a tool page names: what its <script src> and <link href> load, file URLs (.js, .css, …)
// anywhere in its source, and any listed in <meta name="offline-assets" content="url url …"> for
// files it only loads on demand under a name the page builds at runtime (CDN URLs, or files of its
// own folder such as an example image, relative to the page).
function dependencies(html, base) {
  const out = new Set();
  const add = (u, local) => {
    try {
      const url = new URL(u.replace(/&amp;/g, '&'), base);
      if (CDN_HOSTS.has(url.hostname) || (local && inScope(url.href))) out.add(url.href);
    } catch (e) { /* not a URL */ }
  };
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    if (/\brel=["']?(?:preconnect|dns-prefetch)/i.test(tag)) continue;
    const m = tag.match(/\b(?:src|href)=["']([^"']+)["']/i);
    if (m && /^https:/.test(m[1])) add(m[1]);
  }
  for (const [u] of html.matchAll(/https:\/\/[a-z0-9.-]+\/[^\s"'`<>()\\]*\.(?:m?js|css|wasm|woff2?)(?=[\s"'`<>()?#]|$)/gi)) add(u);
  for (const [u] of html.matchAll(/https:\/\/fonts\.googleapis\.com\/css2?\?[^\s"'`<>()\\]+/gi)) add(u);  // CSS @import
  for (const m of html.matchAll(/<meta\s+name=["']offline-assets["']\s+content=["']([^"']*)["']/gi)) {
    m[1].split(/\s+/).filter(Boolean).forEach((u) => add(u, true));
  }
  return out;
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      try { await fn(item); } catch (e) { /* one failure must not stop the rest */ }
    }
  }));
}

function offlinePage() {
  const html = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Offline</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;font:300 16px/1.5 Roboto,system-ui,sans-serif;color:#333;text-align:center;padding:24px">' +
    '<div><p style="font-size:18px;font-weight:400;margin:0 0 4px">You’re offline</p>' +
    '<p style="margin:0;color:#666">This page hasn’t been saved for offline use yet. It will be the next time you open it with a connection.</p></div>';
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
