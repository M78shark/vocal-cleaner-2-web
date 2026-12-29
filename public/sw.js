const cachePrefix = `vocal-cleaner-2-web:${self.registration.scope}:`;
const cacheName = cachePrefix + "4";
const paths = [
    "./", "./index.html", "./style.css", "./app.js", "./audio.js", "./presets.js",
    "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./worker.js", "./engine.js",
    "./mp3.js", "./vendor/lamejs/lame.min.js", "./engine/vc2.wasm", "./engine/weights.bin", "./engine/DeepFilterNet3_onnx.tar.gz",
    ...["index", "wasi", "fd", "fs_mem", "fs_opfs", "wasi_defs", "debug", "strace"].map(
        name => `./vendor/dist/${name}.js`)
];
const eligible = new Set(paths.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(paths)));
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
    if (event.request.method !== "GET" || !eligible.has(event.request.url)) return;
    event.respondWith(caches.open(cacheName).then(async cache => {
        return await cache.match(event.request) || fetch(event.request);
    }));
});
