/* Wicked Studio service worker: same-origin, local-only asset caching. */
const VERSION = "wicked-studio-v0.3.2";
const CACHE_PREFIX = "wicked-studio-";
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_CACHE = `${VERSION}-static`;

const SHELL_ROUTES = [
  "/",
  "/dashboard",
  "/ascii",
  "/timeline",
  "/design",
  "/pixel",
  "/typography",
  "/texture",
  "/sound",
  "/collage",
  "/logo",
  "/palette",
  "/poster",
  "/qr",
  "/wallpaper",
  "/help",
  "/changelog",
  "/templates",
  "/convert",
  "/projects",
  "/offline",
  "/sprites",
  "/colors",
  "/batch",
  "/fonts",
  "/assets",
  "/ai-playground",
  "/image-optimizer",
  "/ocr",
  "/patterns",
  "/effects",
  "/eye-lab",
  "/glyph-lab",
  "/cli",
  "/open-data",
  "/ascii-3d",
  "/mermaid-ascii",
  "/video-ascii",
  "/media-lab",
  "/creature-lab",
];

const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.svg",
  "/icon-512.svg",
  "/gif.js",
  "/gif.worker.js",
];

const CACHEABLE_ASSET = /\.(?:js|mjs|css|svg|png|jpe?g|webp|gif|woff2?)$/i;

const OFFLINE_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>Offline - Wicked Studio</title>" +
  "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0911;color:#e9e2f5;font:16px system-ui,sans-serif;text-align:center}main{padding:24px}a{color:#b69aff}</style>" +
  "</head><body><main><h1>You are offline</h1><p>This page is not available offline. Reconnect and try again.</p><a href=\"/dashboard\">Go to the dashboard</a></main></body></html>";

function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function isCacheableAsset(pathname) {
  if (pathname === "/sw.js" || isApiPath(pathname)) return false;
  return (
    pathname.startsWith("/icon") ||
    pathname === "/manifest.webmanifest" ||
    CACHEABLE_ASSET.test(pathname)
  );
}

/* Clients are expected to listen for SW_ACTIVATED (for example, to offer a reload). */
async function notifyClients() {
  try {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) client.postMessage({ type: "SW_ACTIVATED", version: VERSION });
  } catch {
    /* Messaging is best effort. */
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.all([
        ...SHELL_ROUTES.map((route) =>
          shell.add(new Request(route, { cache: "reload" })).catch(() => undefined),
        ),
        ...STATIC_ASSETS.map((asset) =>
          staticCache.add(new Request(asset, { cache: "reload" })).catch(() => undefined),
        ),
      ]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, STATIC_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
      await notifyClients();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  /* API responses and the service worker itself are never cacheable assets. */
  if (isApiPath(url.pathname) || url.pathname === "/sw.js") return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          const cached =
            (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
          if (cached) return cached;

          /* Remember the attempted destination so the offline page can retry it. */
          try {
            const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
            for (const client of windows) {
              client.postMessage({ type: "OFFLINE_NAVIGATE", path: url.pathname + url.search });
            }
          } catch {
            /* Messaging is best effort. */
          }
          const offlinePage = await cache.match("/offline");
          if (offlinePage) return offlinePage;
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
          });
        }
      })(),
    );
    return;
  }

  if (!isCacheableAsset(url.pathname)) return;

  /* Stale-while-revalidate: serve the cached asset immediately, update in the background. */
  event.respondWith(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request);
      const network = (async () => {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      })().catch(() => cached || Response.error());
      event.waitUntil(network.then(() => undefined));
      return cached || (await network);
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(
      (async () => {
        await self.skipWaiting();
        await notifyClients();
      })(),
    );
  }
});
