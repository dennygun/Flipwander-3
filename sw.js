/* Offline support. scripts/stamp.mjs fills in VERSION and FILES when the site is published. */
"use strict";

const VERSION = "dev";
const FILES = [];
// Caches are shared by every site on the same address, and FlipWander 2.1 clears all names that start with "fw-app-".
const PREFIX = "fw3-app-", APP = PREFIX + VERSION, TILES = "fw-tiles", MAX_TILES = 500;
const INDEX = new URL("./", self.registration.scope).href;

self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(APP);
  // All or nothing: a half-stored version would mix old and new files.
  // Someone who uses the new map keeps it offline after an update too.
  const map = ["vendor/maplibre-gl.css", "vendor/maplibre-gl.mjs", "vendor/maplibre-gl-worker.mjs"], used = await caches.match(new URL(map[1], INDEX).href);
  await cache.addAll([INDEX, ...FILES, ...(used ? map : [])].map(url => new Request(url, { cache: "reload" })));
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== APP) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener("message", event => { if (event.data === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET") return;
  if (url.origin === self.location.origin) return event.respondWith(appFile(request));
  if (request.destination === "image") event.respondWith(image(request, url));
});

async function appFile(request) {
  const cache = await caches.open(APP), key = request.mode === "navigate" ? INDEX : request;
  const saved = await cache.match(key, { ignoreSearch: true });
  if (saved && FILES.length) return saved;
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.status === 200) cache.put(key, fresh.clone());
    return fresh;
  } catch (e) { return saved || Response.error(); }
}

async function image(request, url) {
  const saved = await caches.match(request.url);
  if (saved) return saved;
  if (!url.hostname.endsWith("arcgisonline.com")) return fetch(request);
  const fresh = await fetch(request.url, { mode: "cors", credentials: "omit" });
  if (fresh.ok) {
    const cache = await caches.open(TILES);
    await cache.put(request.url, fresh.clone());
    if (Math.random() < .05) { const keys = await cache.keys(); await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map(k => cache.delete(k))); }
  }
  return fresh;
}
