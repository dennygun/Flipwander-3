/* Offline: the app itself is stored by the service worker, a pack adds the photos and map of one journey. */
"use strict";

const packId = id => String(id).replace(/[^a-zA-Z0-9_-]/g, "_");
const packCache = id => "fw-offline-trip-" + packId(id);
const offlineMeta = id => store.json("offline_pack_" + packId(id));
/** Map tiles around the places of a journey, for the zoom levels people use to find their way. */
function packTiles(trip, limit = 260) {
  const urls = new Set(), pts = trip.days.flatMap(d => d.stops).filter(FW.hasCoords);
  for (const z of [6, 9, 11, 13, 15, 16]) for (const p of pts) {
    const n = 2 ** z, r = p.lat * Math.PI / 180, x = Math.floor((p.lng + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n), pad = z >= 15 ? 1 : z >= 11 ? 1 : 0;
    for (let dx = -pad; dx <= pad; dx++) for (let dy = -pad; dy <= pad; dy++) if (urls.size < limit) urls.add("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/" + z + "/" + (y + dy) + "/" + (x + dx));
  }
  return [...urls];
}
/** The same area for the new map, whose streets stay sharp when zoomed in further than the last stored level. */
function packVector(trip, limit = 320) {
  const urls = new Set(), pts = trip.days.flatMap(d => d.stops).filter(FW.hasCoords);
  for (const pad of [0, 1]) for (const z of [0, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) for (const p of pts) {
    const n = 2 ** z, r = p.lat * Math.PI / 180, x = Math.floor((p.lng + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    for (let dx = -pad; dx <= pad; dx++) for (let dy = -pad; dy <= pad; dy++) if (y + dy >= 0 && y + dy < n && urls.size < limit) urls.add(vtKey(z, (x + dx + n) % n, y + dy));
  }
  return [...urls];
}
const packPhotos = trip => [...new Set([tripCover(trip), ...tripPhotos(trip).map(p => p.url)])].filter(u => /^https:/.test(u)).slice(0, 120);
let packing = false;
function openOffline() {
  const trip = activeTrip(), meta = offlineMeta(trip.id), files = trip.travelWallet.filter(w => w.attachmentId).length;
  const d = openDialog({
    title: "Save for offline", eyebrow: trip.title, body: h`<p>The app, your plan, wallet and checklist already work without a signal. This also stores the photos and a street map around your places.</p>
      <ul class="tasks"><li class="is-ok">${icon("circle-check")}<div><b>Plan, wallet and checklist</b><small>Always on this device${files > 0 && ", with " + plural(files, "ticket file")}</small></div></li>
      <li class="${meta ? "is-ok" : ""}">${icon(meta ? "circle-check" : "circle")}<div><b>Photos and map</b><small id="packInfo">${meta ? "Saved " + new Date(meta.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) + (meta.failedCount ? ". " + meta.failedCount + " files could not be saved." : "") : "Not saved yet"}</small></div></li></ul>
      <div class="bar" id="packBar" hidden><i style="width:0"></i></div>
      <div class="btn-row end">${meta && h`<button type="button" class="btn danger-text" data-act="pack-remove">Remove</button>`}<button type="button" class="btn primary" data-act="pack-save">${icon("download")} ${meta ? "Update" : "Save"}</button></div>`
  });
  d.tripId = trip.id;
}
on({
  "offline-pack": openOffline,
  "pack-save": async el => {
    if (packing) return;
    if (!("caches" in window) || !navigator.serviceWorker) return toast("This browser cannot store files for offline use");
    if (!navigator.onLine) return toast("Connect to the internet first");
    const trip = findTrip(topDialog().tripId), photos = packPhotos(trip), tiles = prefs.newMap ? packVector(trip) : packTiles(trip), todo = photos.concat(tiles), bar = $("#packBar"), info = $("#packInfo");
    packing = true; el.disabled = true; bar.hidden = false;
    // The map only asks for its second file when it is first shown, which may be without a signal.
    if (prefs.newMap) await Promise.all([loadMapLibre(), fetch("vendor/maplibre-gl-worker.mjs")]).catch(() => {});
    let done = 0, failed = 0, images = 0;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const cache = await caches.open(packCache(trip.id)), keep = new Set([...photos, ...packTiles(trip), ...packVector(trip)]);
      for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);
      const work = async () => {
        for (let url; (url = todo.shift());) {
          try {
            if (!(await cache.match(url))) {
              const img = photos.includes(url);
              const res = url.startsWith(VT) ? await vtDownload(url) : await fetch(url, { mode: "cors", credentials: "omit" }).catch(() => fetch(url, { mode: "no-cors", credentials: "omit" }));
              if (!res.ok && res.type !== "opaque") throw new Error(res.status);
              await cache.put(url, res); if (img) images++;
            } else if (photos.includes(url)) images++;
          } catch (e) { failed++; }
          done++; $("i", bar).style.width = done / (photos.length + tiles.length) * 100 + "%";
          if (info.isConnected) info.textContent = done + " of " + (photos.length + tiles.length);
        }
      };
      await Promise.all([work(), work(), work(), work()]);
      store.set("offline_pack_" + packId(trip.id), { tripId: trip.id, title: trip.title, savedAt: new Date().toISOString(), imageCount: images, failedCount: failed, assetCount: done - failed });
      if (info.isConnected) closeDialog();
      renderWhenIdle();
      toast(done === failed && done ? "Nothing could be saved. Check your connection." : failed ? "Saved, except for " + plural(failed, "file") : "Ready for offline");
    } finally { packing = false; el.disabled = false; }
  },
  "pack-remove": async () => { const id = topDialog().tripId; await caches.delete(packCache(id)); store.remove("offline_pack_" + packId(id)); closeDialog(); render(); toast("Offline photos and map removed"); }
});

// ------------------------------------------------------------------ install and updates
let installPrompt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
window.addEventListener("appinstalled", () => { installPrompt = null; });
on({ install: async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; closeAllDialogs(); } });
async function registerWorker() {
  if (!("serviceWorker" in navigator) || !isSecureContext) return;
  const first = !navigator.serviceWorker.controller;
  let reloading = false, updateAccepted = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!first && !reloading && updateAccepted) { reloading = true; location.reload(); } });
  const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
  const offer = worker => { if (navigator.serviceWorker.controller) toast("A new version of FlipWander is ready", { action: "Update", sticky: true, onAction: () => { updateAccepted = true; worker.postMessage("SKIP_WAITING"); } }); };
  if (reg.waiting) offer(reg.waiting);
  reg.addEventListener("updatefound", () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => { if (w.state === "installed") setTimeout(() => { if (reg.waiting === w) offer(w); }, 1500); }); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); });
}
