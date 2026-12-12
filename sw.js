// Service worker: simpan semua berkas supaya bisa dipakai tanpa internet.
const VERSION = "v3";
const CACHE = "blobtrack-" + VERSION;
const CORE = [
  "./", "index.html", "css/style.css", "manifest.webmanifest",
  "js/app.js", "js/engine.js", "js/hero.js",
  "js/vendor/blobtrack.js", "js/vendor/mediabunny.min.mjs",
  "js/vendor/bricolage-grotesque-latin-wght-normal.woff2",
  "js/vendor/JetBrainsMono-Regular.ttf",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
];
const BIG = ["js/vendor/opencv.js"]; // ~10 MB, boleh gagal tanpa membatalkan instalasi

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    await Promise.allSettled(BIG.map(u => c.add(u)));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("blobtrack-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const vendor = req.url.includes("/js/vendor/") || req.url.includes("/icons/");
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    // Berkas vendor tidak berubah: langsung dari cache.
    if (hit && vendor) return hit;
    // Lainnya: tampilkan yang tersimpan sambil memperbarui di belakang layar.
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
    if (hit) { net.catch(() => {}); return hit; }
    try { return await net; }
    catch { return (req.mode === "navigate" && await c.match("index.html")) || Response.error(); }
  })());
});
