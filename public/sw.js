// Track service worker: offline caching, push notifications, and opening the app where they point.
const VERSION = "v3";
const STATIC_CACHE = `track-static-${VERSION}`;
const PAGE_CACHE = `track-pages-${VERSION}`;

const OFFLINE_HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · track</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;background:#fcfaf2;background-image:radial-gradient(rgba(22,20,26,.14) 1px,transparent 1px);background-size:24px 24px;color:#16141a;text-align:center;padding:24px}
@media(prefers-color-scheme:dark){body{background:#121318;background-image:radial-gradient(rgba(244,244,246,.14) 1px,transparent 1px);color:#f4f4f6}.card{background:#1b1d24;border-color:#f4f4f6;box-shadow:5px 5px 0 0 #000}button{border-color:#f4f4f6;box-shadow:3px 3px 0 0 #000}}
.card{max-width:340px;background:#fff;border:2px solid #16141a;border-radius:18px;padding:24px;box-shadow:5px 5px 0 0 #16141a}
p{opacity:.75;font-size:14px;line-height:1.5}
button{margin-top:14px;border:2px solid #16141a;border-radius:12px;padding:11px 22px;font:700 14px system-ui,sans-serif;background:#7c3aed;color:#fff;box-shadow:3px 3px 0 0 #16141a;cursor:pointer}</style>
<div class="card"><h1>You’re offline.</h1><p>This page isn’t saved on your device yet. Pages you’ve opened before still work.</p><button onclick="location.reload()">Try again</button></div>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, PAGE_CACHE]);
      for (const key of await caches.keys()) if (key.startsWith("track-") && !keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);

// Cached pages hold personal data: the app asks us to drop them on sign-out.
self.addEventListener("message", (event) => {
  if (event.data?.type === "track:clear-cache") event.waitUntil(caches.delete(PAGE_CACHE));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Hashed build assets (marked immutable in production) and icons never change for a given URL: cache first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        const cc = res.headers.get("cache-control") || "";
        if (res.ok && (url.pathname.startsWith("/icons/") || cc.includes("immutable"))) {
          cache.put(request, res.clone());
        }
        return res;
      }),
    );
    return;
  }

  // Pages: network first so data is fresh; fall back to the last copy when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGE_CACHE);
        try {
          const res = await fetch(request);
          if (res.ok && !res.redirected && url.pathname !== "/login") cache.put(request, res.clone());
          return res;
        } catch {
          return (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true })) || new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Track", body: event.data ? event.data.text() : "" };
  }
  const payload = {
    title: data.title || "Track",
    body: data.body || "",
    url: data.url || "/",
    tag: data.tag,
    habitId: data.habitId,
  };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/192",
        badge: "/icons/badge",
        tag: payload.tag,
        renotify: Boolean(payload.tag),
        data: { url: payload.url, habitId: payload.habitId },
        actions: payload.habitId ? [{ action: "done", title: "Mark done" }, { action: "open", title: "Open" }] : [],
      }),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
        windows.forEach((w) => w.postMessage({ type: "track:notify", notification: payload }));
      }),
    ]),
  );
});

async function openUrl(url) {
  // Only ever open pages of this app, whatever a notification's data says.
  let target = new URL("/", self.location.origin).href;
  try {
    const resolved = new URL(url || "/", self.location.origin);
    if (resolved.origin === self.location.origin) target = resolved.href;
  } catch {}
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of windows) {
    if ("focus" in client) {
      await client.focus();
      if ("navigate" in client) return client.navigate(target);
      return;
    }
  }
  return self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (event) => {
  const { url, habitId } = event.notification.data || {};
  event.notification.close();

  if (event.action === "done" && habitId) {
    event.waitUntil(
      fetch(`/api/habits/${habitId}/done`, { method: "POST", credentials: "same-origin" })
        .then(async (res) => {
          if (!res.ok) return openUrl(url);
          const windows = await self.clients.matchAll({ type: "window" });
          windows.forEach((w) => w.postMessage({ type: "track:refresh" }));
        })
        .catch(() => openUrl(url)),
    );
    return;
  }
  event.waitUntil(openUrl(url));
});
