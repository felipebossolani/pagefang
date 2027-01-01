// Keeps the app working without a network. Stores only the site's own files, never documents.
// The build fills in the version and the file list.
const VERSION = "{{version}}";
const FILES = ["{{files}}"];
const CACHE = `pagefang-${VERSION}`;

self.addEventListener("install", (event) => {
  // "reload" skips the HTTP cache, so files of two versions never mix.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
  // No skipWaiting: an open page keeps the version it started with until every tab is closed.
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith("pagefang-") && name !== CACHE);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(request, { ignoreSearch: request.mode === "navigate" })) ?? fetch(request);
  })());
});
