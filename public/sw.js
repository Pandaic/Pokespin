/**
 * Pokespin 离线 Service Worker（C09 iPad PWA）。
 * - HTML / JS / CSS / 清单 JSON 采用 Network-First，避免本地刷新或发版后吃到旧构建；
 * - PNG / WOFF2 等静态资源采用 Cache-First + 后台更新，兼顾加载速度与离线可用。
 */
const CACHE_NAME = "pokespin-v1.2.0";
const CORE_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/manifest.json",
  "./assets/sheets/sheets.json",
  "./assets/fonts/zpix.woff2",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
];

function isNetworkFirstRequest(req) {
  if (req.mode === "navigate") {
    return true;
  }
  const url = new URL(req.url);
  const path = url.pathname.toLowerCase();
  return (
    path.endsWith(".html") ||
    path.endsWith(".js") ||
    path.endsWith(".css") ||
    path.endsWith("/manifest.json") ||
    path.endsWith("/sheets.json")
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_SHELL)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") {
    return;
  }
  if (isNetworkFirstRequest(req)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
