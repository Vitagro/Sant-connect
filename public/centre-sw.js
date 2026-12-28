const shell = "sc-centre-v2";
const files = [
  "/centre.html",
  "/js/centre.js",
  "/css/centre.css",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/js/site-locales.js",
  "/js/localization.js",
  "/js/page-language.js",
  ...["en", "es", "pt", "it", "de", "ar"].map(
    (lang) => "/locales/" + lang + ".js",
  ),
];
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(shell).then((cache) => cache.addAll(files))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("sc-centre-") && name !== shell)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== location.origin ||
    url.search ||
    !files.includes(url.pathname)
  )
    return;
  event.respondWith(
    caches
      .open(shell)
      .then(
        async (cache) =>
          (await cache.match(url.pathname)) || fetch(event.request),
      ),
  );
});
