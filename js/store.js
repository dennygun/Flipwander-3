/* State, device storage, automatic backups and cloud sync. */
"use strict";

const STORAGE_KEY_PREFIX = "flipwander_v2_";
const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyDPvFlQfjlNlaQkraPFYKbf8ri8rB_eDvo",
  authDomain: "flipwander-2.firebaseapp.com",
  projectId: "flipwander-2",
  storageBucket: "flipwander-2.firebasestorage.app",
  messagingSenderId: "270918873349",
  appId: "1:270918873349:web:5ed9f7a8634a333f4a076c"
};
const VIEWS = ["home", "today", "flip", "edit", "grid", "map", "checklist", "budget"];

let state = {
  user: null, trips: [], activeTripId: "", activeDayIndex: -1, bookPageIndex: 0, activeView: "home",
  mapScope: "all", flipDirection: "none"
};
let prefs = { theme: "auto", homeCurrency: "IDR", googleMapsApiKey: "", newMap: false, shares: {} };

// ------------------------------------------------------------------ device storage
const store = {
  get(key) { try { return localStorage.getItem(STORAGE_KEY_PREFIX + key); } catch (e) { return null; } },
  json(key) { try { return JSON.parse(store.get(key) || "null"); } catch (e) { return null; } },
  remove(key) { try { localStorage.removeItem(STORAGE_KEY_PREFIX + key); } catch (e) {} },
  /** Returns false when the browser refuses. Only caches that can be fetched again are ever cleared to make room. */
  set(key, value) {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    for (const clear of [null, "fw_wx_v2", "fw_photo_v1", "fw_rates_v1"]) {
      try {
        if (clear) localStorage.removeItem(clear);
        localStorage.setItem(STORAGE_KEY_PREFIX + key, text);
        return true;
      } catch (e) {}
    }
    return false;
  }
};
const cacheJson = {
  get(key) { try { return JSON.parse(localStorage.getItem(key) || "null") || {}; } catch (e) { return {}; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
};

function idb(name, version, stores) {
  let opening = null;
  const open = () => opening || (opening = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("This browser cannot store files."));
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => stores.forEach(s => { if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: "id" }); });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error || new Error("Could not open storage on this device.")); };
  }));
  const run = (mode, fn) => open().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(stores[0], mode), req = fn(tx.objectStore(stores[0]));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error("Could not save on this device."));
  }));
  return {
    put: v => run("readwrite", s => s.put(v)), get: id => run("readonly", s => s.get(id)),
    remove: id => run("readwrite", s => s.delete(id)), all: () => run("readonly", s => s.getAll())
  };
}
const backupDb = idb("flipwander-backups", 1, ["backups"]);

/** Keep a copy of the current journeys. Daily copies live for two weeks, up to 20 in total. */
async function takeBackup(reason, trips = state.trips) {
  if (!trips.length) return;
  try {
    const id = reason === "daily" ? "daily_" + FW.localIso(new Date()) : new Date().toISOString();
    await backupDb.put({ id, reason, savedAt: new Date().toISOString(), trips: cleanCopy(trips), user: state.user ? state.user.email : "" });
    const all = (await backupDb.all()).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    await Promise.all(all.slice(20).map(b => backupDb.remove(b.id)));
  } catch (e) { console.warn("Backup skipped:", e); }
}

// ------------------------------------------------------------------ journeys
const cleanCopy = v => JSON.parse(JSON.stringify(v));
const PRESETS = {
  "@preset:tokyo_cover": "photo-1493976040374-85c8e12f0c0e", "@preset:sensoji": "photo-1545569341-9eb8b30979d9",
  "@preset:shibuya": "photo-1542051841857-5f90071e7989", "@preset:tsukiji": "photo-1579871494447-9811cf80d66c",
  "@preset:meiji": "photo-1478436127897-769e1b3f0f36", "@preset:bali_cover": "photo-1537996194471-e657df975ab4"
};
const isBundledSample = t => Boolean(t) && ((t.id === "trip_tokyo_2026" && t.title === "Tokyo: Neon, Temples & Markets") || (t.id === "trip_bali_2026" && t.title === "Bali: Emerald Terraces & Cliffs"));
function hydrateTrips(list) {
  const url = v => PRESETS[v] ? "https://images.unsplash.com/" + PRESETS[v] + "?auto=format&fit=crop&w=1200&q=85" : v;
  const trips = FW.normalizeTrips((Array.isArray(list) ? list : []).filter(t => t && !isBundledSample(t)));
  trips.forEach(t => { t.coverImage = url(t.coverImage); t.days.forEach(d => d.stops.forEach(s => { s.image = url(s.image); s.wallpaperImage = url(s.wallpaperImage); })); });
  return trips;
}

const activeTrip = () => state.trips.find(t => t.id === state.activeTripId) || state.trips[0] || null;
const findTrip = id => state.trips.find(t => t.id === id) || null;
/** Look a stop up by id: sync can replace trip objects while a dialog is open. */
function findStop(tripId, stopId) {
  const trip = findTrip(tripId);
  if (trip) for (const day of trip.days) { const i = day.stops.findIndex(s => s.id === stopId); if (i >= 0) return { trip, day, stop: day.stops[i], index: i, dayIndex: trip.days.indexOf(day) }; }
  return null;
}
const newId = prefix => prefix + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);

const userKey = () => state.user && state.user.email ? "user_" + state.user.email.toLowerCase().trim() : "guest";
let savedAt = "", storageFull = false;

function loadTrips(key) {
  const raw = store.get(key);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    savedAt = data.updatedAt || "";
    if (data.googleMapsApiKey && !prefs.googleMapsApiKey) { prefs.googleMapsApiKey = data.googleMapsApiKey; savePrefs(); }
    return { trips: hydrateTrips(data.trips), position: data };
  } catch (e) {
    console.error("Saved journeys could not be read:", e);
    store.set("damaged_" + Date.now(), raw); // never overwrite what we could not read
    return null;
  }
}
function applyPosition(p) {
  if (!p) return;
  if (findTrip(p.activeTripId)) state.activeTripId = p.activeTripId;
  if (VIEWS.includes(p.activeView)) state.activeView = p.activeView;
  if (Number.isInteger(p.activeDayIndex)) state.activeDayIndex = p.activeDayIndex;
  clampPosition();
}
function clampPosition() {
  const trip = activeTrip();
  state.activeTripId = trip ? trip.id : "";
  state.activeDayIndex = trip ? Math.max(-1, Math.min(state.activeDayIndex, trip.days.length - 1)) : -1;
}
function loadInitialState() {
  Object.assign(prefs, store.json("prefs") || {});
  const user = store.json("last_user");
  if (user && user.email) state.user = user;
  const saved = loadTrips(userKey());
  if (saved) {
    state.trips = saved.trips;
    applyPosition(saved.position);
    applyPosition(store.json("position"));
  }
  takeBackup("daily");
}
const savePrefs = () => store.set("prefs", prefs);
const savePosition = () => store.set("position", { activeTripId: state.activeTripId, activeDayIndex: state.activeDayIndex, activeView: state.activeView });

function persist() {
  savedAt = new Date().toISOString();
  const ok = store.set(userKey(), {
    trips: state.trips, activeTripId: state.activeTripId, activeDayIndex: state.activeDayIndex, activeView: state.activeView, updatedAt: savedAt
  });
  if (!ok && !storageFull) toast("This device's storage is full, so new changes may not be kept. Remove some uploaded photos.", { sticky: true });
  storageFull = !ok;
  return ok;
}
/** Call after every change to a journey. */
function saveState() {
  state.trips.forEach(t => { if (FW.isIsoDate(t.startDate)) t.dates = FW.dateRangeLabel(t.startDate, t.days.length); });
  persist();
  queueSync();
}
/** Run a change that can be undone from the toast. */
function undoable(message, change) {
  const before = cleanCopy(state.trips), pos = { activeTripId: state.activeTripId, activeDayIndex: state.activeDayIndex, activeView: state.activeView };
  if (change() === false) return;
  const after = cleanCopy(state.trips);
  saveState(); clampPosition(); syncHistory(); render();
  toast(message, { action: "Undo", onAction() {
    // Put this change back without losing anything edited since.
    state.trips = hydrateTrips(FW.mergeTrips(after, state.trips, before));
    applyPosition(pos); saveState(); syncHistory(); render(); toast("Undone");
  } });
}

// ------------------------------------------------------------------ cloud sync
let fbApp = null, fbAuth = null, fbDb = null, stopListening = null, authKnown = false;
const sync = { timer: 0, busy: false, again: false, status: "local", error: "", nonce: "", keepIds: [], retry: 0 };

function setSyncStatus(status, error = "") {
  sync.status = status; sync.error = error;
  // The first look at the cloud is a real wait. Saving later on is not, and stays quiet.
  if (status !== "syncing" && status !== "local") sync.seen = true;
  if (typeof glow === "function") glow("cloud", status === "syncing" && (!sync.seen || !state.trips.length));
  if (typeof renderSyncStatus === "function") renderSyncStatus();
}
const firebaseConfig = () => { const c = store.json("firebase_config"); return c && c.apiKey && c.projectId ? c : DEFAULT_FIREBASE_CONFIG; };
const signedIn = () => Boolean(fbAuth && fbAuth.currentUser && state.user && state.user.uid === fbAuth.currentUser.uid);
const baseKey = () => "base_" + state.user.uid;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => { s.remove(); reject(new Error("Could not load " + src)); };
    document.head.appendChild(s);
  });
}
let firebaseLoading = null;
function startFirebase() {
  return firebaseLoading || (firebaseLoading = (async () => {
    if (typeof firebase === "undefined") for (const n of ["app", "auth", "firestore"]) await loadScript("vendor/firebase-" + n + "-compat.js");
    fbApp = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig());
    fbAuth = firebase.auth(); fbDb = firebase.firestore();
    fbAuth.getRedirectResult().catch(err => { if (err && err.code) toast("Google sign-in did not finish: " + (err.message || err.code)); });
    fbAuth.onAuthStateChanged(user => { authKnown = true; user ? onSignedIn(user) : onNoUser(); });
  })().catch(err => { firebaseLoading = null; console.warn("Cloud sync could not start:", err); setSyncStatus(state.user && state.user.uid ? "offline" : "local"); throw err; }));
}
function onNoUser() {
  setSyncStatus(state.user && state.user.uid ? "signedout" : "local");
  render();
}
function onSignedIn(user) {
  const name = user.displayName || (user.email || "Traveler").split("@")[0];
  const next = { uid: user.uid, name, email: user.email || user.uid, initials: name.split(/\s+/).map(p => p[0]).join("").slice(0, 2).toUpperCase(), isFirebase: true };
  const switching = !state.user || state.user.email !== next.email;
  if (switching) {
    // Journeys made before signing in come along. Journeys of another account do not.
    const carry = state.user && state.user.uid ? [] : state.trips;
    if (carry.length) takeBackup("before sign-in", carry);
    state.user = next;
    const own = loadTrips(userKey());
    state.trips = own ? own.trips : [];
    const extra = carry.filter(t => !findTrip(t.id));
    state.trips = extra.concat(state.trips);
    sync.keepIds = extra.map(t => t.id);
    if (own) { applyPosition(own.position); returnToToday(); }
    clampPosition();
    if (state.trips.length) { const t = savedAt; if (persist()) store.remove("guest"); savedAt = own ? t : ""; }
  } else state.user = next;
  store.set("last_user", state.user);
  render();
  if (stopListening) stopListening();
  setSyncStatus("syncing");
  let first = true;
  stopListening = fbDb.collection("users").doc(user.uid).onSnapshot(doc => {
    if (doc.metadata.fromCache || doc.metadata.hasPendingWrites) return;
    const data = doc.data();
    if (first || !data || data.pushNonce !== sync.nonce) { first = false; syncNow(); }
  }, err => setSyncStatus("error", err.message || err.code));
}
async function signOut() {
  if (stopListening) stopListening();
  stopListening = null; clearTimeout(sync.timer);
  if (fbAuth && fbAuth.currentUser) await fbAuth.signOut().catch(() => {});
  state.user = null; store.remove("last_user");
  const guest = loadTrips("guest");
  state.trips = guest ? guest.trips : [];
  state.activeView = "home"; clampPosition(); savePosition();
  setSyncStatus("local"); render();
}
/** True when this device holds changes the cloud has not confirmed. */
function hasUnsynced() {
  if (!state.user || !state.user.uid) return false;
  const base = store.json(baseKey());
  return !base || !FW.same(base, state.trips);
}
function queueSync(delay = 900) {
  if (!state.user || !state.user.uid) return setSyncStatus("local");
  if (fbDb && !signedIn()) return setSyncStatus(authKnown ? "signedout" : "syncing");
  if (!navigator.onLine) return setSyncStatus("offline");
  setSyncStatus("syncing");
  clearTimeout(sync.timer);
  sync.timer = setTimeout(syncNow, delay);
}
/** Read the cloud copy, combine it with this device's edits and write the result, all in one transaction. */
async function syncNow() {
  if (!signedIn()) return;
  if (sync.busy) { sync.again = true; return; }
  if (!navigator.onLine) return setSyncStatus("offline");
  sync.busy = true; sync.again = false;
  clearTimeout(sync.timer); setSyncStatus("syncing");
  const uid = state.user.uid, ref = fbDb.collection("users").doc(uid);
  try {
    await shrinkPhotos();
    const started = cleanCopy(state.trips), startedAt = savedAt, base = store.json(baseKey());
    const nonce = "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    const result = await fbDb.runTransaction(async tx => {
      const doc = await tx.get(ref), data = doc.exists ? doc.data() : {};
      const remote = hydrateTrips(data.trips);
      const { trips, dropped } = base ? { trips: FW.mergeTrips(base, started, remote), dropped: [] } : FW.firstMerge(started, startedAt, remote, data.updatedAt, sync.keepIds);
      const merged = cleanCopy(trips);
      const changed = !FW.same(merged, data.trips || []);
      if (changed) tx.set(ref, { trips: merged, activeTripId: state.activeTripId, activeDayIndex: state.activeDayIndex, activeView: state.activeView, pushNonce: nonce, updatedAt: new Date().toISOString() }, { merge: true });
      return { merged, dropped, changed, remote };
    });
    if (!state.user || state.user.uid !== uid) return;
    if (result.changed) sync.nonce = nonce;
    sync.keepIds = [];
    if (result.dropped.length || (!base && started.length)) await takeBackup("before first sync", started);
    const current = cleanCopy(state.trips);
    const adopted = FW.same(current, started) ? result.merged : FW.mergeTrips(FW.slim(started), current, result.merged);
    if (!store.set(baseKey(), FW.slim(result.merged))) store.remove(baseKey());
    if (!FW.same(adopted, current)) {
      if (result.merged.length < started.length) await takeBackup("before sync", started);
      const arrived = !state.trips.length;
      state.trips = hydrateTrips(cleanCopy(adopted));
      if (arrived) state.activeView = "home";
      clampPosition(); persist(); renderWhenIdle();
      if (!arrived) toast("Updated with changes from your other device");
    }
    if (!FW.same(adopted, result.merged)) sync.again = true;
    sync.retry = 0; setSyncStatus("synced");
    importLegacyExpenses(uid);
  } catch (err) {
    console.warn("Sync failed:", err);
    const offline = !navigator.onLine || (err && err.code === "unavailable");
    const tooBig = /maximum|exceeds|too large/i.test((err && err.message) || "");
    setSyncStatus(offline ? "offline" : "error", tooBig ? "Your journeys hold too many uploaded photos for cloud sync. Remove a few and try again." : (err && (err.message || err.code)) || "Unknown error");
    sync.retry = Math.min(6, sync.retry + 1);
    if (!tooBig) { clearTimeout(sync.timer); sync.timer = setTimeout(syncNow, 5000 * 2 ** sync.retry); }
  } finally {
    sync.busy = false;
    if (sync.again) queueSync(300);
  }
}
/** A Firestore document holds 1 MB, so uploaded photos are compressed further when an account gets close to it. */
async function shrinkPhotos() {
  const size = () => new Blob([JSON.stringify(state.trips)]).size;
  if (size() < 900000) return;
  const photos = [];
  state.trips.forEach(t => {
    if (t.coverImage.startsWith("data:")) photos.push([t, "coverImage"]);
    t.days.forEach(d => d.stops.forEach(s => ["image", "wallpaperImage"].forEach(k => { if (s[k].startsWith("data:")) photos.push([s, k]); })));
  });
  if (!photos.length) return;
  const budget = Math.max(24000, Math.floor((840000 - (size() - photos.reduce((n, [o, k]) => n + o[k].length, 0))) / photos.length));
  for (const [width, quality] of [[840, .68], [640, .55], [480, .5]]) {
    for (const [o, k] of photos) if (o[k].length > budget) o[k] = await compressImage(o[k], width, quality, budget);
    if (size() < 900000) break;
  }
  persist();
}
/** FlipWander 1.0 kept its data under another key on this device. Bring it over once. */
function importLegacyExpenses(uid) {
  if (store.get("legacy_done_" + uid)) return;
  store.set("legacy_done_" + uid, "1");
  try {
    const old = JSON.parse(localStorage.getItem("flipwander_v1_user_" + state.user.email.toLowerCase().trim()) || "null");
    if (!old || !Array.isArray(old.trips)) return;
    const trips = hydrateTrips(old.trips);
    let added = 0;
    if (!state.trips.length) { state.trips = trips; added = trips.length; }
    else trips.forEach(t => {
      const mine = findTrip(t.id);
      if (mine && !mine.expenses.length && t.expenses.length) { mine.expenses = t.expenses; added++; }
    });
    if (added) { clampPosition(); saveState(); render(); toast("Brought over your FlipWander 1.0 data"); }
  } catch (e) { console.warn("FlipWander 1.0 import skipped:", e); }
}

window.addEventListener("online", () => { if (fbDb) queueSync(200); else startFirebase().catch(() => {}); });
window.addEventListener("offline", () => { if (state.user && state.user.uid) setSyncStatus("offline"); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && signedIn() && navigator.onLine && hasUnsynced()) queueSync(200); });
// Another tab saved: show its version here instead of overwriting it later.
window.addEventListener("storage", e => {
  if (e.key !== STORAGE_KEY_PREFIX + userKey() || !e.newValue) return;
  const saved = loadTrips(userKey());
  if (saved && !FW.same(saved.trips, state.trips)) { state.trips = saved.trips; clampPosition(); renderWhenIdle(); }
});
