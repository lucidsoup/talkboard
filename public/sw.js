// Caches the app so Talk, Type and (after its one-time download) Describe
// work with no internet.
// Bump VERSION whenever you change any app file so devices pick up the update.
const VERSION = "talkboard-v5";
const LIB_CACHE = "talkboard-lib";  // describer library files from the CDN (kept across versions)
const SHELL = [
    "./",
    "index.html",
    "hand.css",
    "styles.css",
    "app.js",
    "describer-worker.js",
    "manifest.webmanifest",
    "icons/icon-180.png",
    "icons/icon-192.png",
    "icons/icon-512.png",
];
// Michael's lettering font. It is not in the repo yet, so a missing file must not stop install.
const OPTIONAL = ["fonts/LucidSoupHand.woff2"];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(VERSION)
            .then((c) => c.addAll(SHELL)
                .then(() => Promise.all(OPTIONAL.map((f) => c.add(f).catch(() => {})))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    // Only delete our own old app caches. The model files live in the
    // "transformers-cache" cache (managed by the library) and must be kept.
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys
                .filter((k) => k.startsWith("talkboard-") && k !== VERSION && k !== LIB_CACHE)
                .map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const url = new URL(event.request.url);
    if (event.request.method !== "GET") return;

    // Describer library (JS + WebAssembly) from the CDN: cache first, it's versioned.
    if (url.hostname === "cdn.jsdelivr.net") {
        event.respondWith(
            caches.open(LIB_CACHE).then(async (cache) => {
                const hit = await cache.match(event.request);
                if (hit) return hit;
                const res = await fetch(event.request);
                if (res.ok) cache.put(event.request, res.clone());
                return res;
            })
        );
        return;
    }

    // Model downloads (huggingface.co) are cached by the library itself.
    if (url.origin !== self.location.origin) return;

    // App files: network first (so updates show up), falling back to the cache offline.
    event.respondWith(
        fetch(event.request)
            .then((res) => {
                const copy = res.clone();
                caches.open(VERSION).then((c) => c.put(event.request, copy));
                return res;
            })
            .catch(() => caches.match(event.request, { ignoreSearch: true })
                .then((hit) => hit || caches.match("index.html")))
    );
});
