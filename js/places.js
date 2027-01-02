/* Place search, photos, weather, exchange rates. Everything here talks to public web services. */
"use strict";

async function getJson(url, opts = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), opts.timeout || 9000);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, ...opts, signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const tryJson = (url, opts) => getJson(url, opts).catch(() => null);
const wiki = (host, params) => "https://" + host + "/w/api.php?" + new URLSearchParams({ action: "query", format: "json", origin: "*", ...params });

// ------------------------------------------------------------------ matching names
const FILLER = new Set(["the", "and", "for", "near", "of", "at", "in", "to", "hotel", "station", "park", "temple", "shrine", "castle", "market", "museum", "beach", "airport", "restaurant", "cafe", "city", "street", "lunch", "dinner", "breakfast", "visit", "check", "tour", "walk"]);
const tokens = text => (String(text || "").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
/** 0 when a result is not about the place. Generic words alone ("castle") never count as a match. */
function nameScore(place, candidate) {
  const want = [...new Set(tokens(place))], text = String(candidate || "").toLowerCase();
  const key = want.filter(t => !FILLER.has(t));
  if (!key.length) return want.length && want.every(t => text.includes(t)) ? want.length : 0;
  const hits = key.filter(t => text.includes(t)).length;
  return hits / key.length >= 0.5 ? hits + want.filter(t => FILLER.has(t) && text.includes(t)).length * 0.3 : 0;
}

// ------------------------------------------------------------------ photos
// Older versions saved these stock pictures for any place. They only count as a photo of the place they really show.
const STOCK_PHOTOS = [["1493976040374-85c8e12f0c0e", /$^/], ["1537996194471-e657df975ab4", /$^/], ["1542314831-068cd1dbfeeb", /$^/], ["1545569341-9eb8b30979d9", /senso|asakusa/i], ["1542051841857-5f90071e7989", /shibuya/i], ["1579871494447-9811cf80d66c", /tsukiji/i], ["1478436127897-769e1b3f0f36", /meiji/i], ["1536098561742-ca998e48cbcc", /tokyo tower/i]];
const isStock = (url, name) => STOCK_PHOTOS.some(([id, re]) => url.includes(id) && !re.test(name));
const KNOWN_PHOTOS = [[/super\s*hotel.*beppu|スーパーホテル別府/i, "https://www.superhotel.co.jp/img/common_gallery/348/43_DSC03554-E4.jpg"]];
const photoLog = cacheJson.get("fw_photo_v1"); // device only: { tried: {place: time}, bad: {url: time} }
photoLog.tried = photoLog.tried || {}; photoLog.bad = photoLog.bad || {};
const stopPhoto = s => [s.wallpaperImage, s.image].find(u => u && !photoLog.bad[u] && !isStock(u, s.name)) || "";
const tripPhotos = trip => trip.days.flatMap(d => d.stops.map(s => ({ url: stopPhoto(s), name: s.name, category: s.category }))).filter(p => p.url);
function tripCover(trip) {
  if (trip.coverImage && !photoLog.bad[trip.coverImage] && (!isStock(trip.coverImage, "") || /tokyo|kyoto|japan/i.test(trip.title) && trip.coverImage.includes("1493976040374"))) return trip.coverImage;
  return (tripPhotos(trip)[0] || {}).url || "";
}
function photoFailed(url) {
  if (photoLog.bad[url] || !/^https:/.test(url)) return;
  photoLog.bad[url] = Date.now();
  state.trips.forEach(t => t.days.forEach(d => d.stops.forEach(s => { if (s.wallpaperImage === url || s.image === url) delete photoLog.tried[photoKey(t, s)]; })));
  savePhotoLog(); findMissingPhotos();
}
function savePhotoLog() {
  const recent = (o, days) => Object.fromEntries(Object.entries(o).filter(([, t]) => Date.now() - t < days * 86400000).slice(-400));
  photoLog.tried = recent(photoLog.tried, 7); photoLog.bad = recent(photoLog.bad, 14);
  cacheJson.set("fw_photo_v1", photoLog);
}
const destination = trip => trip.title.split(/[:|]/)[0].trim();
const photoKey = (trip, s) => destination(trip) + "|" + s.name;
async function findPhoto(name, near) {
  const usable = u => u && !photoLog.bad[u];
  const known = KNOWN_PHOTOS.find(([re, u]) => re.test(name) && usable(u));
  if (known) return { url: known[1] };
  let answered = false;
  for (const q of [name + " " + near, name]) {
    const w = await tryJson(wiki("en.wikipedia.org", { generator: "search", gsrsearch: q, gsrlimit: 4, prop: "pageimages|info", inprop: "url", piprop: "thumbnail", pithumbsize: 1000 }));
    answered = answered || Boolean(w);
    const page = Object.values(w?.query?.pages || {}).filter(p => usable(p.thumbnail?.source) && nameScore(name, p.title)).sort((a, b) => nameScore(name, b.title) - nameScore(name, a.title))[0];
    if (page) return { url: page.thumbnail.source, source: "Wikipedia", page: page.fullurl };
  }
  for (const q of [name + " " + near, name]) {
    const o = await tryJson("https://api.openverse.org/v1/images/?page_size=20&q=" + encodeURIComponent(q));
    answered = answered || Boolean(o);
    const hit = (o?.results || []).map(r => ({ r, u: r.thumbnail || r.url, n: nameScore(name, r.title + " " + (r.tags || []).map(t => t.name).join(" ")) })).filter(x => usable(x.u) && x.n).sort((a, b) => b.n - a.n)[0];
    if (hit) return { url: hit.u, source: "Openverse", page: hit.r.foreign_landing_url, creator: hit.r.creator, license: [hit.r.license, hit.r.license_version].filter(Boolean).join(" ") };
  }
  const c = await commonsPhotos(name);
  if (c.length) return c.find(p => usable(p.url)) || null;
  return answered || navigator.onLine ? null : undefined;
}
async function commonsPhotos(name, limit = 12) {
  const plain = v => { const d = new DOMParser().parseFromString(String(v || ""), "text/html"); return (d.body.textContent || "").trim().slice(0, 80); };
  const data = await tryJson(wiki("commons.wikimedia.org", { generator: "search", gsrsearch: "filetype:bitmap " + name, gsrnamespace: 6, gsrlimit: limit, prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: 1000 }));
  return Object.values(data?.query?.pages || {}).map(p => ({ p, i: p.imageinfo?.[0], n: nameScore(name, p.title) })).filter(x => x.i && x.n).sort((a, b) => b.n - a.n)
    .map(({ i }) => ({ url: i.thumburl || i.url, source: "Wikimedia Commons", page: i.descriptionurl, creator: plain(i.extmetadata?.Artist?.value), license: i.extmetadata?.LicenseShortName?.value }));
}
function setStopPhoto(stop, p) {
  stop.wallpaperImage = p.url;
  const extra = { wallpaperImageSource: p.source, wallpaperImagePage: p.page, wallpaperImageCreator: p.creator, wallpaperImageLicense: p.license };
  Object.entries(extra).forEach(([k, v]) => { if (v) stop[k] = v; else delete stop[k]; });
  delete stop.wallpaperImageAttribution;
}
let photoRun = false;
/** Find photos for places of the open trip that have none, three at a time. */
async function findMissingPhotos() {
  // Journeys shows the trip under way, which need not be the one opened last.
  const live = state.trips.find(t => FW.logDayIndex(t) >= 0), trip = state.activeView === "home" && live || activeTrip();
  if (!trip || photoRun || !navigator.onLine) return;
  const day = Math.max(0, FW.logDayIndex(trip));
  const todo = [...trip.days.slice(day), ...trip.days.slice(0, day)].flatMap(d => d.stops).filter(s => s.name && !stopPhoto(s) && !photoLog.tried[photoKey(trip, s)]).map(s => ({ id: s.id, name: s.name, key: photoKey(trip, s) }));
  if (!todo.length) return;
  photoRun = true;
  let found = 0;
  const worker = async () => {
    for (let job; (job = todo.shift());) {
      const p = await findPhoto(job.name, destination(trip)).catch(() => undefined);
      if (p !== undefined) photoLog.tried[job.key] = Date.now();
      const at = findStop(trip.id, job.id);
      if (p && at && at.stop.name === job.name && !stopPhoto(at.stop)) { setStopPhoto(at.stop, p); found++; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  photoRun = false; savePhotoLog();
  if (found) { saveState(); renderWhenIdle(); }
}
function compressImage(dataUrl, maxWidth = 1200, quality = .78, maxChars = 135000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("This picture could not be read."));
    img.onload = () => {
      let out = "";
      for (const [w, q] of [[maxWidth, quality], [960, .7], [760, .62], [560, .55]]) {
        const scale = Math.min(1, Math.min(w, maxWidth) / img.width), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/webp", q);
        if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", q);
        if (out.length <= maxChars) break;
      }
      resolve(out);
    };
    img.src = dataUrl;
  });
}
const readImageFile = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => compressImage(r.result).then(resolve, reject);
  r.onerror = () => reject(new Error("This picture could not be read."));
  r.readAsDataURL(file);
});

// ------------------------------------------------------------------ search
/** Middle of the places already pinned, so a search for "Central Park" looks near the trip first. */
function tripCenter(trip, day) {
  const pts = (day && day.stops.some(FW.hasCoords) ? day.stops : trip ? trip.days.flatMap(d => d.stops) : []).filter(FW.hasCoords);
  return pts.length ? pts[Math.floor(pts.length / 2)] : null;
}
async function searchPlaces(query, { near = null, thorough = false } = {}) {
  const q = query.trim(), out = [];
  if (q.length < 2) return out;
  const add = (name, detail, lat, lng) => {
    lat = Number(lat); lng = Number(lng);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (out.some(r => FW.haversineKm(r, { lat, lng }) < .25 && nameScore(r.name, name))) return;
    const km = near ? FW.haversineKm(near, { lat, lng }) : null;
    out.push({ name: String(name).trim(), detail: detail || "", lat, lng, km });
  };
  const at = q.match(/!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/) || q.match(/@?(-?\d{1,2}\.\d{3,}),\s*\+?(-?\d{1,3}\.\d{3,})/);
  if (at) {
    const label = (q.match(/\/place\/([^/@]+)/) || [])[1];
    let name = "Pinned location";
    try { if (label) name = decodeURIComponent(label.replace(/\+/g, " ")); } catch (e) {}
    add(name, Number(at[1]).toFixed(4) + ", " + Number(at[2]).toFixed(4), at[1], at[2]);
    return out;
  }
  const bias = near ? { arc: "&location=" + near.lng.toFixed(4) + "," + near.lat.toFixed(4), photon: "&lat=" + near.lat.toFixed(4) + "&lon=" + near.lng.toFixed(4) } : { arc: "", photon: "" };
  const e = encodeURIComponent(q), key = prefs.googleMapsApiKey;
  const [google, photon, arc] = await Promise.all([
    key ? tryJson("https://maps.googleapis.com/maps/api/geocode/json?address=" + e + "&key=" + encodeURIComponent(key)) : null,
    tryJson("https://photon.komoot.io/api/?limit=6&q=" + e + bias.photon),
    tryJson("https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&maxLocations=5&outFields=PlaceName,Place_addr&SingleLine=" + e + bias.arc)
  ]);
  (google?.results || []).forEach(r => add(r.formatted_address.split(",")[0], r.formatted_address, r.geometry.location.lat, r.geometry.location.lng));
  (photon?.features || []).forEach(f => {
    const p = f.properties || {}, c = f.geometry?.coordinates || [];
    add(p.name || p.street || p.city, [p.street && p.name ? p.street : "", p.city || p.county, p.state, p.country].filter(Boolean).join(", "), c[1], c[0]);
  });
  (arc?.candidates || []).forEach(c => add(c.attributes?.PlaceName || c.address.split(",")[0], c.attributes?.Place_addr || c.address, c.location.y, c.location.x));
  // Nominatim's rules forbid search-as-you-type, so it only answers when the others found nothing.
  if (!out.length && thorough) (await tryJson("https://nominatim.openstreetmap.org/search?format=json&limit=5&q=" + e) || []).forEach(r => add(r.display_name.split(",")[0], r.display_name.split(",").slice(1, 4).join(",").trim(), r.lat, r.lon));
  if (near) out.sort((a, b) => (a.km > 400) - (b.km > 400));
  return out.slice(0, 8);
}
/** Best single match for a typed name, or null when nothing plausible is found. */
async function locate(name, trip, day) {
  const near = tripCenter(trip, day), ok = r => nameScore(name, r.name + " " + r.detail) > 0 && (r.km === null || r.km < 1500);
  return (await searchPlaces(name, { near, thorough: true })).find(ok) || (near ? null : (await searchPlaces(name + " " + destination(trip), { thorough: true })).find(ok)) || null;
}
async function placeDetails(stop) {
  const search = await tryJson(wiki("en.wikipedia.org", { list: "search", srsearch: stop.name, srlimit: 3 }));
  const hit = (search?.query?.search || []).find(r => nameScore(stop.name, r.title));
  const [page, photos, address] = await Promise.all([
    hit ? tryJson("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(hit.title.replace(/ /g, "_"))) : null,
    commonsPhotos(stop.name),
    FW.hasCoords(stop) ? tryJson("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + stop.lat + "&lon=" + stop.lng) : null
  ]);
  const far = page?.coordinates && FW.hasCoords(stop) && FW.haversineKm(stop, { lat: page.coordinates.lat, lng: page.coordinates.lon }) > 60;
  const lead = !far && page?.originalimage?.source ? [{ url: page.thumbnail?.source?.replace(/\/\d+px-/, "/1000px-") || page.originalimage.source, source: "Wikipedia", page: page.content_urls?.desktop?.page }] : [];
  return { summary: far ? "" : page?.extract || "", link: far ? "" : page?.content_urls?.desktop?.page || "", address: address?.display_name || "", photos: lead.concat(photos).slice(0, 9) };
}

// ------------------------------------------------------------------ weather (Open-Meteo)
let weatherCache = cacheJson.get("fw_wx_v2");
const weatherBusy = new Map();
function weatherKind(code) {
  const c = Number(code);
  if (c <= 1) return { icon: "sun", label: c ? "Mostly clear" : "Clear" };
  if (c === 2) return { icon: "cloud-sun", label: "Partly cloudy" };
  if (c === 3) return { icon: "cloud", label: "Overcast" };
  if (c === 45 || c === 48) return { icon: "cloud-fog", label: "Fog" };
  if (c >= 51 && c <= 57) return { icon: "cloud-drizzle", label: "Drizzle" };
  if (c >= 95) return { icon: "cloud-lightning", label: "Thunderstorms" };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { icon: "snowflake", label: "Snow" };
  return { icon: "cloud-rain", label: c === 65 || c === 67 || c === 82 ? "Heavy rain" : "Rain" };
}
function weatherTip(w) {
  if (w.code >= 95) return "Storms are likely. Keep an indoor plan ready.";
  if (weatherKind(w.code).icon === "snowflake") return "Pack waterproof boots and warm layers.";
  if (w.rain >= 45 || w.mm >= 4) return "Take an umbrella or a rain jacket.";
  if (w.max >= 31) return "Hot. Take water and sun protection.";
  if (w.min <= 6) return "Cold. Take a warm jacket.";
  if (w.max <= 15) return "Cool. A light jacket is enough.";
  return "Comfortable for walking around.";
}
function weatherFor(spot, iso) {
  if (!spot || !FW.isIsoDate(iso)) return Promise.resolve(null);
  const lat = spot.lat.toFixed(2), lng = spot.lng.toFixed(2), key = lat + "," + lng + "_" + iso, hit = weatherCache[key];
  if (hit && hit.v === 3 && Date.now() - hit.ts < (hit.data.typical ? 30 * 86400000 : 3 * 3600000)) return Promise.resolve(hit.data);
  if (weatherBusy.has(key)) return weatherBusy.get(key);
  const ahead = FW.daysBetween(FW.localIso(new Date()), iso), live = ahead >= -1 && ahead <= 15;
  let date = iso;
  if (!live) while (FW.daysBetween(date, FW.localIso(new Date())) < 7) date = FW.isIsoDate(date.replace(/^\d{4}/, y => y - 1)) ? date.replace(/^\d{4}/, y => y - 1) : date.replace(/^(\d{4})-02-29/, (_, y) => (y - 1) + "-02-28");
  const vars = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max" + (live ? ",precipitation_probability_max" : "");
  const job = tryJson("https://" + (live ? "api.open-meteo.com/v1/forecast" : "archive-api.open-meteo.com/v1/archive") + "?latitude=" + lat + "&longitude=" + lng + "&start_date=" + date + "&end_date=" + date + "&daily=" + vars + "&timezone=auto").then(j => {
    const d = j?.daily, at = k => d[k]?.[0] ?? null;
    if (!d || at("weather_code") === null || at("temperature_2m_max") === null) return hit ? hit.data : null;
    const data = { code: at("weather_code"), max: Math.round(at("temperature_2m_max")), min: Math.round(at("temperature_2m_min")), rain: at("precipitation_probability_max"), mm: at("precipitation_sum"), wind: Math.round(at("wind_speed_10m_max") || 0), typical: !live, year: date.slice(0, 4) };
    weatherCache[key] = { ts: Date.now(), v: 3, data };
    const all = Object.entries(weatherCache);
    if (all.length > 200) weatherCache = Object.fromEntries(all.sort((a, b) => b[1].ts - a[1].ts).slice(0, 150));
    cacheJson.set("fw_wx_v2", weatherCache);
    return data;
  }).finally(() => weatherBusy.delete(key));
  weatherBusy.set(key, job);
  return job;
}
/** Placeholder that fills itself in. The day's weather uses the first pinned stop of that day. */
function weatherChip(trip, dayIndex, stop = null) {
  const iso = FW.dayIso(trip, dayIndex), day = trip.days[dayIndex];
  const spot = stop && FW.hasCoords(stop) ? stop : day && day.stops.find(FW.hasCoords);
  if (!spot || !iso) return "";
  const key = spot.lat + "," + spot.lng + "," + iso, w = weatherSeen.get(key);
  // Weather already looked up is written at once, so a page does not move when it arrives a moment later.
  return w === undefined ? h`<span class="wx" data-wx="${key}"></span>` : w && h`<span class="wx ${w.typical ? "is-typical" : ""}" title="${weatherTitle(w)}">${weatherText(w)}</span>`;
}
const weatherSeen = new Map();
const weatherText = w => h`${icon(weatherKind(w.code).icon)}<b>${w.min}–${w.max}°</b>${w.rain >= 30 ? h`<span>${w.rain}% rain</span>` : ""}`;
const weatherTitle = w => weatherKind(w.code).label + (w.typical ? " · the same date in " + w.year : " · forecast");
/** Ask for the weather of a day before it is opened. */
function expectWeather(trip, dayIndex) {
  const iso = FW.dayIso(trip, dayIndex), spot = trip.days[dayIndex].stops.find(FW.hasCoords), key = spot && spot.lat + "," + spot.lng + "," + iso;
  if (spot && iso && !weatherSeen.has(key)) weatherFor({ lat: Number(spot.lat), lng: Number(spot.lng) }, iso).then(w => { if (w) weatherSeen.set(key, w); });
}
function fillWeather(root = document) {
  $$(".wx[data-wx]", root).forEach(el => {
    const key = el.dataset.wx, [lat, lng, iso] = key.split(",");
    el.removeAttribute("data-wx");
    weatherFor({ lat: Number(lat), lng: Number(lng) }, iso).then(w => {
      if (!w) return el.remove();
      weatherSeen.set(key, w);
      el.innerHTML = weatherText(w).s;
      el.title = weatherTitle(w);
      el.classList.toggle("is-typical", w.typical);
    });
  });
}

// ------------------------------------------------------------------ exchange rates (open.er-api.com, updated daily)
async function exchangeRate(from, to) {
  if (from === to) return { rate: 1, date: "" };
  const cache = cacheJson.get("fw_rates_v1"), saved = cache[from];
  let r = saved;
  if (!saved || Date.now() - saved.ts > 12 * 3600000) {
    const j = await tryJson("https://open.er-api.com/v6/latest/" + from);
    if (j?.result === "success" && j.rates) { r = { ts: Date.now(), rates: j.rates, date: FW.localIso(new Date()) }; cache[from] = r; cacheJson.set("fw_rates_v1", cache); }
  }
  return r && r.rates[to] ? { rate: r.rates[to], date: r.date } : null;
}
