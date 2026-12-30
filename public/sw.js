const cachePrefix = `vocal-cleaner-2-web:${self.registration.scope}:`;
const cacheName = cachePrefix + "5";
const paths = [
    "./", "./index.html", "./style.css", "./app.js?v=5", "./audio.js", "./presets.js",
    "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./worker.js?v=5", "./engine.js",
    "./mp3.js", "./vendor/lamejs/lame.min.js", "./engine/vc2.wasm", "./engine/weights.bin", "./engine/DeepFilterNet3_onnx.tar.gz",
    ...["index", "wasi", "fd", "fs_mem", "fs_opfs", "wasi_defs", "debug", "strace"].map(
        name => `./vendor/dist/${name}.js`)
];
const navigation = new Set(["./", "./index.html"].map(path => new URL(path, self.registration.scope).href));
const eligible = new Set(paths.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        await cache.addAll(paths.map(path => new Request(path, { cache: "reload" })));
        await self.skipWaiting();
    })());
});
self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});
self.addEventListener("fetch", event => {
    if (event.request.method !== "GET") return;
    const url = new URL(event.request.url);
    url.search = "";
    if (event.request.mode === "navigate" && navigation.has(url.href)) {
        event.respondWith((async () => {
            try {
                const response = await fetch(event.request, { cache: "no-store" });
                if (response.ok) return response;
            } catch {
                // Offline: serve the installed release.
            }
            const cache = await caches.open(cacheName);
            return await cache.match(url.href) || Response.error();
        })());
        return;
    }
    if (!eligible.has(event.request.url)) return;
    event.respondWith(caches.open(cacheName).then(async cache => {
        return await cache.match(event.request) || fetch(event.request);
    }));
});
