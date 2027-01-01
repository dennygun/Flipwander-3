/* FlipWander core: pure logic with no DOM, storage or network access.
   Loaded as a classic script in the browser (window.FW) and with require() in tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FW = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CATEGORIES = ["Sightseeing", "Food & Drink", "Activity", "Stay", "Shopping", "Transit"];
  const EXPENSE_CATEGORIES = ["Food & Drink", "Transit", "Stay", "Activity", "Shopping", "Other"];
  const CURRENCIES = {
    IDR: ["Rp ", 0], JPY: ["¥", 0], USD: ["$", 2], EUR: ["€", 2], GBP: ["£", 2], SGD: ["S$", 2],
    MYR: ["RM ", 2], THB: ["฿", 0], KRW: ["₩", 0], CNY: ["CN¥", 2], HKD: ["HK$", 2], TWD: ["NT$", 0],
    AUD: ["A$", 2], NZD: ["NZ$", 2], VND: ["₫", 0], PHP: ["₱", 2], INR: ["₹", 0], CHF: ["CHF ", 2],
    CAD: ["C$", 2], AED: ["AED ", 2], TRY: ["₺", 2], SAR: ["SAR ", 2]
  };

  // ---------------------------------------------------------------- small helpers
  const pad2 = n => String(n).padStart(2, "0");
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const str = (v, fallback = "") => typeof v === "string" ? v : (v === null || v === undefined || typeof v === "object" ? fallback : String(v));
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  // ---------------------------------------------------------------- dates (calendar dates only, computed in UTC so no time zone can shift them)
  const isIsoDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(Date.parse(s + "T00:00:00Z"));
  function addDays(iso, n) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  const localIso = d => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  function formatDate(iso, opts) {
    if (!isIsoDate(iso)) return "";
    return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", ...(opts || { month: "short", day: "numeric" }) });
  }
  function dateRangeLabel(startIso, dayCount) {
    const n = Math.max(1, dayCount);
    const days = n + (n === 1 ? " Day" : " Days");
    if (!isIsoDate(startIso)) return days;
    return n === 1 ? formatDate(startIso) + " · " + days
      : formatDate(startIso) + " – " + formatDate(addDays(startIso, n - 1)) + " · " + days;
  }
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  /** Start date of a trip. Older trips only carry a label such as "Dec 20 – Dec 23 · 4 Days". */
  function tripStart(trip, now = new Date()) {
    if (!trip) return "";
    const iso = str(trip.startDate).slice(0, 10);
    if (isIsoDate(iso)) return iso;
    const m = str(trip.dates).match(/([A-Za-z]{3,9})\s+(\d{1,2})(?:\s*[–-]\s*([A-Za-z]{3,9})?\s*\d{1,2})?/);
    if (!m) return "";
    const start = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (!start) return "";
    const end = m[3] ? MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1 : start;
    let year = now.getFullYear();
    if (end && start > end && now.getMonth() + 1 <= end) year--;
    const guess = year + "-" + pad2(start) + "-" + pad2(m[2]);
    return isIsoDate(guess) ? guess : "";
  }
  const dayIso = (trip, i, now) => { const s = tripStart(trip, now); return s ? addDays(s, i) : ""; };

  // ---------------------------------------------------------------- times
  const TIME_WORDS = { morning: 540, noon: 720, lunch: 720, afternoon: 840, evening: 1080, dinner: 1140, night: 1200 };
  /** Minutes since midnight, or null when the text holds no time. Accepts 24h, AM/PM, "9.30" and words such as "Morning". */
  function parseTime(text) {
    const t = str(text).trim().toLowerCase();
    if (t in TIME_WORDS) return TIME_WORDS[t];
    const m = t.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\.?/);
    if (!m || (!m[2] && !m[3])) return null;
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (m[3] === "p" && h < 12) h += 12;
    if (m[3] === "a" && h === 12) h = 0;
    return h > 23 || min > 59 ? null : h * 60 + min;
  }
  const formatTime = total => { const w = ((Math.round(total) % 1440) + 1440) % 1440; return pad2(Math.floor(w / 60)) + ":" + pad2(w % 60); };
  function formatDuration(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 60) return m + " min";
    if (m >= 2880) return Math.round(m / 1440) + " days";
    return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
  }

  // ---------------------------------------------------------------- normalising untrusted or older data
  const cleanId = (v, fallback) => { const s = str(v).replace(/[^\w:.-]/g, "_").slice(0, 80); return s || fallback; };
  function cleanImage(v) {
    const s = str(v).trim();
    if (/^data:image\/(png|jpe?g|webp|gif|avif);/i.test(s) || /^https:\/\//i.test(s) || /^@preset:/.test(s)) return s;
    return /^http:\/\//i.test(s) ? "https://" + s.slice(7) : "";
  }
  function uniqueIds(items, prefix) {
    const seen = new Set();
    items.forEach((item, i) => {
      let id = cleanId(item.id, prefix + i);
      for (let n = 2; seen.has(id); n++) id = cleanId(item.id, prefix + i) + "_" + n;
      seen.add(id);
      item.id = id;
    });
    return items;
  }
  const objects = v => (Array.isArray(v) ? v : []).filter(isObj).map(x => ({ ...x }));
  const hasCoords = s => Boolean(s) && typeof s.lat === "number" && typeof s.lng === "number";
  function normalizeStop(raw) {
    const s = { ...raw };
    // Photo look-up bookkeeping belongs to the device, not to the itinerary.
    for (const k of Object.keys(s)) if (/^wallpaper(Lookup|Failed)/.test(k)) delete s[k];
    s.name = str(s.name).slice(0, 200);
    s.summary = str(s.summary); s.notes = str(s.notes);
    if ("userReview" in s) s.userReview = str(s.userReview);
    const start = parseTime(s.time);
    const range = str(s.time).match(/[-–]\s*(\d{1,2}:\d{2}\s*(?:[ap]m)?)\s*$/i);
    if (range && start !== null && !s.durationMin) {
      const end = parseTime(range[1]);
      if (end !== null && end > start) s.durationMin = end - start;
    }
    s.time = formatTime(start === null ? 540 : start);
    s.durationMin = Math.max(5, Math.min(1440, Math.round(num(s.durationMin)) || 60));
    s.category = s.category === "Food" ? "Food & Drink" : (CATEGORIES.includes(s.category) ? s.category : "Sightseeing");
    s.cost = Math.max(0, num(s.cost));
    const lat = s.lat === null || s.lat === "" ? NaN : Number(s.lat), lng = s.lng === null || s.lng === "" ? NaN : Number(s.lng);
    const ok = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
    s.lat = ok ? lat : null; s.lng = ok ? lng : null;
    s.transitModeToNext = { walking: "walk", walk: "walk", driving: "drive", drive: "drive" }[s.transitModeToNext] || "transit";
    s.image = cleanImage(s.image);
    s.wallpaperImage = cleanImage(s.wallpaperImage);
    for (const k of ["arrived", "left"]) if (k in s && !(s[k] = cleanStamp(s[k]))) delete s[k];
    if ("wallpaperImagePage" in s && !/^https?:\/\//i.test(str(s.wallpaperImagePage))) delete s.wallpaperImagePage;
    return s;
  }
  function normalizeTrip(raw) {
    if (!isObj(raw) || !raw.id) return null;
    const t = { ...raw };
    t.id = cleanId(t.id, "trip");
    t.title = str(t.title).trim() || "Untitled journey";
    t.subtitle = str(t.subtitle);
    t.currency = str(t.currency, "IDR").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "IDR";
    t.currencySymbol = str(t.currencySymbol).slice(0, 6) || (CURRENCIES[t.currency] || [t.currency + " "])[0];
    t.coverImage = cleanImage(t.coverImage);
    if ("palette" in t && !(Number.isInteger(t.palette) && t.palette > 0)) delete t.palette;
    t.collaborators = [...new Set((Array.isArray(t.collaborators) ? t.collaborators : []).filter(x => typeof x === "string" && x.trim()).map(x => x.trim().slice(0, 60)))];
    if (!t.collaborators.length) t.collaborators = ["You"];
    t.days = uniqueIds(objects(t.days), "day_").map((d, i) => ({
      ...d,
      title: str(d.title).trim() || "Day " + (i + 1),
      editorialNote: str(d.editorialNote),
      stops: uniqueIds(objects(d.stops), "s" + i + "_").map(normalizeStop)
    }));
    if (!t.days.length) t.days = [{ id: "day_1", title: "Arrival & First Impressions", editorialNote: "", stops: [] }];
    t.checklist = uniqueIds(objects(t.checklist), "ck_").map(c => ({ ...c, text: str(c.text), category: str(c.category, "General") || "General", done: Boolean(c.done) }));
    t.expenses = uniqueIds(objects(t.expenses), "ex_").map(e => ({ ...e, title: str(e.title), amount: num(e.amount), category: str(e.category, "Other") || "Other", paidBy: str(e.paidBy) || t.collaborators[0] }));
    t.travelWallet = uniqueIds(objects(t.travelWallet), "wallet_");
    t.log = uniqueIds(objects(t.log).filter(e => cleanStamp(e.at)), "log_").map(e => ({ ...e, at: cleanStamp(e.at), text: str(e.text) }));
    t.dates = isIsoDate(str(t.startDate).slice(0, 10)) ? dateRangeLabel(t.startDate.slice(0, 10), t.days.length) : str(t.dates);
    return t;
  }
  // ---------------------------------------------------------------- search
  /** Letters without case or accents, so "kofuku" finds "Kōfuku". */
  const fold = v => str(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  /** Everything that holds all the words of q, best match first: the journey in use, then names that start with it, then the rest. */
  function searchTrips(trips, q, activeId = "", limit = 40) {
    const words = fold(q).split(/\s+/).filter(Boolean), out = [];
    if (!words.length) return out;
    for (const t of trips) {
      const add = (kind, day, id, title, text, ...more) => {
        const name = fold(title), all = [name, fold(text), ...more.map(fold)].join(" ");
        if (!words.every(w => all.includes(w))) return;
        out.push({ kind, tripId: t.id, day, id, title: str(title) || "Untitled", text: str(text), rank: (t.id === activeId ? 0 : 10) + (name.startsWith(words[0]) ? 0 : words.every(w => name.includes(w)) ? 1 : 2) });
      };
      const dayOf = iso => { const s = str(t.startDate).slice(0, 10), i = isIsoDate(s) && isIsoDate(str(iso).slice(0, 10)) ? Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(s)) / 864e5) : -1; return i >= 0 && i < t.days.length ? i : -1; };
      add("trip", -1, t.id, t.title, t.dates, t.subtitle);
      t.days.forEach((d, i) => { add("day", i, d.id, d.title, "", d.editorialNote); d.stops.forEach(s => add("stop", i, s.id, s.name, s.category, s.notes, s.summary)); });
      (t.log || []).forEach(e => e.text && add("note", dayOf(e.at), e.id, e.text, ""));
      t.expenses.forEach(e => add("expense", dayOf(e.date), e.id, e.title, formatMoney(num(e.amount), t.currency, t.currencySymbol), e.category, e.paidBy));
      (t.travelWallet || []).forEach(w => add("booking", dayOf(w.date), w.id, w.title, w.type, w.provider, w.location, w.reference, w.notes));
      t.checklist.forEach(c => add("task", -1, c.id, c.text, c.done ? "Done" : c.category));
    }
    return out.sort((a, b) => a.rank - b.rank).slice(0, limit);
  }
  const normalizeTrips = list => uniqueIds((Array.isArray(list) ? list : []).map(normalizeTrip).filter(Boolean), "trip_");

  /** Copy of a trip that is safe to hand to other people. The wallet and the log always stay private. */
  function shareableTrip(trip, { budget = false } = {}) {
    const c = JSON.parse(JSON.stringify(trip));
    delete c.travelWallet; delete c.budgetTarget; delete c.log;
    if (!budget) c.expenses = [];
    const slim = v => str(v).startsWith("data:") ? "" : str(v);
    c.coverImage = slim(c.coverImage);
    c.days.forEach(d => d.stops.forEach(s => { s.image = slim(s.image); s.wallpaperImage = slim(s.wallpaperImage); delete s.visited; delete s.arrived; delete s.left; }));
    return c;
  }

  // ---------------------------------------------------------------- distance, transit and schedule
  function haversineKm(a, b) {
    const r = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Longer legs use faster services, so speed rises with distance: [up to km, km/h].
  const SPEEDS = {
    walk: [[Infinity, 4.7]],
    drive: [[8, 24], [40, 45], [Infinity, 72]],
    transit: [[8, 22], [40, 42], [150, 75], [Infinity, 150]]
  };
  const OVERHEAD = { walk: 0, drive: 4, transit: 7 };
  function travelMinutes(km, mode) {
    let left = km, from = 0, hours = 0;
    for (const [to, speed] of SPEEDS[mode]) {
      const part = Math.min(left, to - from);
      hours += part / speed; left -= part; from = to;
      if (left <= 0) break;
    }
    return Math.max(mode === "walk" ? 2 : 5, Math.round(hours * 60 + OVERHEAD[mode]));
  }
  const GMODE = { walk: "walking", drive: "driving", transit: "transit" };
  const point = s => hasCoords(s) ? s.lat + "," + s.lng : s.name;
  function directionsUrl(from, to, mode) {
    return "https://www.google.com/maps/dir/?api=1" + (from ? "&origin=" + encodeURIComponent(point(from)) : "") +
      "&destination=" + encodeURIComponent(point(to)) + "&travelmode=" + (GMODE[mode] || "transit");
  }
  function dayRouteUrl(stops) {
    if (stops.length < 2) return stops[0] ? directionsUrl(null, stops[0], "transit") : "";
    const modes = new Set(stops.slice(0, -1).map(s => s.transitModeToNext));
    // Google Maps does not support waypoints for transit, so mixed days open as driving.
    const mode = modes.size === 1 && modes.has("walk") ? "walk" : "drive";
    const via = stops.slice(1, -1).slice(0, 9).map(point).join("|");
    return directionsUrl(stops[0], stops[stops.length - 1], mode) + (via ? "&waypoints=" + encodeURIComponent(via) : "");
  }
  /** Travel between two stops, or null when either has no known location and no time was entered by hand. */
  function estimateLeg(a, b, mode = (a.transitModeToNext || "transit")) {
    const known = hasCoords(a) && hasCoords(b);
    const manual = mode === "transit" && num(a.liveTransitMinutes) > 0;
    if (!known && !manual) return null;
    const km = mode === "transit" && num(a.liveTransitKm) > 0 ? num(a.liveTransitKm) : known ? haversineKm(a, b) * 1.28 : 0;
    return {
      mode, km: Math.round(km * 10) / 10, minutes: manual ? num(a.liveTransitMinutes) : travelMinutes(km, mode), manual,
      label: mode === "walk" ? "Walk" : mode === "drive" ? "Drive" : (str(a.liveTransitRoute).trim() || str(a.transitVehicle).trim() || "Transit")
    };
  }
  /** Start, end, onward leg and clashes for each stop of a day. */
  function daySchedule(stops) {
    let prev = -1, offset = 0;
    const rows = stops.map(stop => {
      const raw = parseTime(stop.time) ?? 540;
      // A stop at 00:30 listed after one at 22:00 belongs to the small hours of the same night out.
      if (prev >= 0 && raw + offset < prev && prev % 1440 >= 1200 && raw < 300) offset += 1440;
      const start = raw + offset; prev = start;
      return { stop, start, end: start + stop.durationMin, leg: null, slack: null, issue: "" };
    });
    rows.forEach((row, i) => {
      const next = rows[i + 1];
      if (!next) return;
      row.leg = estimateLeg(row.stop, next.stop);
      row.slack = next.start - row.end - (row.leg ? row.leg.minutes : 0);
      if (next.start < row.start) row.issue = "order";
      else if (row.slack < 0) row.issue = "late";
    });
    return rows;
  }
  function dayTotals(stops) {
    return stops.reduce((t, s, i) => {
      const leg = stops[i + 1] ? estimateLeg(s, stops[i + 1]) : null;
      return leg ? { minutes: t.minutes + leg.minutes, km: Math.round((t.km + leg.km) * 10) / 10 } : t;
    }, { minutes: 0, km: 0 });
  }
  /** Keep the first start time and stay lengths, and move each later stop to when you can really arrive (rounded up to 5 min). */
  function retimeDay(stops) {
    let clock = stops.length ? parseTime(stops[0].time) ?? 540 : 0;
    return stops.map((s, i) => {
      const out = { ...s, time: formatTime(clock) };
      const leg = stops[i + 1] ? estimateLeg(s, stops[i + 1]) : null;
      clock = Math.ceil((clock + s.durationMin + (leg ? leg.minutes : 15)) / 5) * 5;
      return out;
    });
  }
  /** Shortest order that keeps the first stop first, and an overnight stay (or the last stop) last. */
  function optimizeOrder(stops) {
    const n = stops.length;
    const fail = reason => ({ order: stops, savedKm: 0, reason });
    if (n < 4) return fail("few");
    if (!stops.every(hasCoords)) return fail("location");
    const d = stops.map(a => stops.map(b => haversineKm(a, b)));
    const len = p => p.reduce((sum, x, i) => i ? sum + d[p[i - 1]][x] : 0, 0);
    const original = stops.map((_, i) => i);
    const pinEnd = stops[n - 1].category === "Stay" || haversineKm(stops[0], stops[n - 1]) < 0.3;
    const last = pinEnd ? n - 1 : n;
    const improve = path => {
      for (let again = true, guard = 0; again && guard < 60; guard++) {
        again = false;
        for (let i = 1; i < last - 1; i++) for (let k = i + 1; k < last; k++) {
          const alt = path.slice(0, i).concat(path.slice(i, k + 1).reverse(), path.slice(k + 1));
          if (len(alt) + 1e-9 < len(path)) { path = alt; again = true; }
        }
        for (let i = 1; i < last; i++) for (let k = 1; k < last; k++) {
          if (i === k) continue;
          const alt = path.slice(); const [x] = alt.splice(i, 1); alt.splice(k, 0, x);
          if (len(alt) + 1e-9 < len(path)) { path = alt; again = true; }
        }
      }
      return path;
    };
    const left = new Set(original.slice(1, last)), nearest = [0];
    while (left.size) {
      const from = nearest[nearest.length - 1];
      const next = [...left].reduce((a, b) => d[from][b] < d[from][a] ? b : a);
      nearest.push(next); left.delete(next);
    }
    if (pinEnd) nearest.push(n - 1);
    const best = [improve(original), improve(nearest)].sort((a, b) => len(a) - len(b))[0];
    const savedKm = Math.round((len(original) - len(best)) * 1.28 * 10) / 10;
    if (savedKm < 0.2) return fail("best");
    const order = best.map(i => {
      const s = { ...stops[i] };
      // Hand-entered transit details describe the old next stop.
      if (best.indexOf(i) !== n - 1 && best[best.indexOf(i) + 1] !== i + 1) clearLiveTransit(s);
      return s;
    });
    return { order, savedKm, reason: "" };
  }
  function clearLiveTransit(stop) {
    delete stop.liveTransitRoute; delete stop.liveTransitMinutes; delete stop.liveTransitKm; delete stop.transitVehicle;
    return stop;
  }

  // ---------------------------------------------------------------- where are we in the trip?
  /** status: unscheduled | upcoming | active | complete. `now` is device-local time, which phones switch on arrival. */
  function tripMoments(trip, now = new Date()) {
    const start = tripStart(trip, now);
    const none = { status: "unscheduled", dayIndex: -1, daysUntil: null, current: null, next: null };
    if (!start || !trip.days.length) return none;
    const dayIndex = daysBetween(start, localIso(now));
    const minute = dayIndex * 1440 + now.getHours() * 60 + now.getMinutes();
    const entries = trip.days.flatMap((day, d) => daySchedule(day.stops).map((r, s) => ({
      stop: r.stop, day, dayIndex: d, stopIndex: s, start: d * 1440 + r.start, end: d * 1440 + r.end, leg: r.leg,
      date: addDays(start, d), time: formatTime(r.start)
    }))).sort((a, b) => a.start - b.start);
    const lastEnd = Math.max(trip.days.length * 1440, ...entries.map(e => e.end));
    const status = dayIndex < 0 ? "upcoming" : minute >= lastEnd ? "complete" : "active";
    // With overlapping stops, the one that started most recently is the one you are at.
    const current = entries.filter(e => minute >= e.start && minute < e.end).pop() || null;
    const next = entries.find(e => e.start > minute && e !== current) || null;
    return { status, dayIndex: Math.min(dayIndex, trip.days.length - 1), daysUntil: -dayIndex, current, next, minute };
  }

  // ---------------------------------------------------------------- money
  const decimals = code => (CURRENCIES[code] || ["", 2])[1];
  const roundMoney = (n, code) => { const f = 10 ** decimals(code); return Math.round(n * f) / f; };
  function formatMoney(amount, code, symbol) {
    const n = num(amount), sym = symbol || (CURRENCIES[code] || [code + " "])[0];
    const dec = decimals(code);
    const text = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dec && n % 1 ? dec : 0, maximumFractionDigits: dec });
    return (n < 0 ? "−" : "") + sym + text;
  }
  function budgetSummary(trip) {
    const spent = roundMoney(trip.expenses.reduce((s, e) => s + e.amount, 0), trip.currency);
    const planned = roundMoney(trip.days.reduce((s, d) => s + d.stops.reduce((x, p) => x + p.cost, 0), 0), trip.currency);
    const by = {};
    trip.expenses.forEach(e => { by[e.category] = (by[e.category] || 0) + e.amount; });
    const categories = Object.entries(by).map(([name, amount]) => ({ name, amount: roundMoney(amount, trip.currency), share: spent ? amount / spent : 0 })).sort((a, b) => b.amount - a.amount);
    return { spent, planned, categories, target: num(trip.budgetTarget) };
  }
  /** Who owes whom. An expense with no splitWith list is shared by everyone. */
  function settleUp(trip) {
    const f = 10 ** decimals(trip.currency), bal = new Map(trip.collaborators.map(p => [p, 0]));
    trip.expenses.forEach(e => {
      const cents = Math.round(e.amount * f);
      const people = (Array.isArray(e.splitWith) && e.splitWith.length ? e.splitWith : trip.collaborators).slice();
      if (!people.length) return;
      const base = Math.trunc(cents / people.length), extra = cents - base * people.length;
      people.forEach((p, i) => bal.set(p, (bal.get(p) || 0) - base - (i < Math.abs(extra) ? Math.sign(extra) : 0)));
      bal.set(e.paidBy, (bal.get(e.paidBy) || 0) + cents);
    });
    const balances = [...bal].map(([name, c]) => ({ name, amount: c / f }));
    const debt = [...bal].filter(x => x[1] < 0).map(([n, c]) => [n, -c]).sort((a, b) => b[1] - a[1]);
    const credit = [...bal].filter(x => x[1] > 0).map(([n, c]) => [n, c]).sort((a, b) => b[1] - a[1]);
    const transfers = [];
    for (let i = 0, j = 0; i < debt.length && j < credit.length;) {
      const pay = Math.min(debt[i][1], credit[j][1]);
      transfers.push({ from: debt[i][0], to: credit[j][0], amount: pay / f });
      if (!(debt[i][1] -= pay)) i++;
      if (!(credit[j][1] -= pay)) j++;
    }
    return { balances, transfers };
  }

  // ---------------------------------------------------------------- exports
  function toCsv(trip) {
    // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet.
    const cell = v => { let s = str(v); if (/^[=+\-@\t]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [["Date", "Item", "Category", "Paid by", "Split with", "Amount", "Currency", "Original amount", "Original currency"]];
    trip.expenses.forEach(e => rows.push([e.date || "", e.title, e.category, e.paidBy, (e.splitWith && e.splitWith.length ? e.splitWith : trip.collaborators).join(" + "), e.amount, trip.currency, e.originalAmount || "", e.originalCurrency || ""]));
    return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
  }
  function toIcs(trip, now = new Date()) {
    const start = tripStart(trip, now);
    if (!start) return "";
    const esc = v => str(v).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
    const bytes = c => { const n = c.codePointAt(0); return n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4; };
    const fold = line => { let out = "", size = 0; for (const c of line) { if (size + bytes(c) > 74) { out += "\r\n "; size = 1; } out += c; size += bytes(c); } return out; };
    // Floating times (no zone): 09:00 stays 09:00 wherever the phone is.
    const at = (d, min) => addDays(start, d + Math.floor(min / 1440)).replace(/-/g, "") + "T" + formatTime(min).replace(":", "") + "00";
    const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FlipWander//Itinerary//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:" + esc(trip.title)];
    trip.days.forEach((day, d) => daySchedule(day.stops).forEach(r => {
      lines.push("BEGIN:VEVENT", "UID:" + trip.id + "-" + r.stop.id + "@flipwander", "DTSTAMP:" + stamp, "DTSTART:" + at(d, r.start), "DTEND:" + at(d, r.end),
        "SUMMARY:" + esc(r.stop.name), "DESCRIPTION:" + esc([day.title, r.stop.notes].filter(Boolean).join("\n")));
      if (hasCoords(r.stop)) lines.push("GEO:" + r.stop.lat + ";" + r.stop.lng);
      lines.push("LOCATION:" + esc(r.stop.name), "END:VEVENT");
    }));
    return lines.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
  }

  // ---------------------------------------------------------------- three-way merge for sync
  /** Key-order independent text of a value, with long embedded photos reduced to a fingerprint. */
  function slim(v) {
    if (typeof v === "string") {
      if (v.length < 400 || !v.startsWith("data:")) return v;
      let h = 5381;
      for (let i = 0; i < v.length; i++) h = ((h * 33) ^ v.charCodeAt(i)) >>> 0;
      return "photo:" + v.length + ":" + h.toString(36);
    }
    if (Array.isArray(v)) return v.map(slim);
    if (isObj(v)) { const o = {}; Object.keys(v).sort().forEach(k => { if (v[k] !== undefined) o[k] = slim(v[k]); }); return o; }
    return v;
  }
  const canon = v => v === undefined ? "" : JSON.stringify(slim(v));
  const same = (a, b) => a === b || canon(a) === canon(b);
  const keyed = a => Array.isArray(a) && a.every(x => isObj(x) && x.id);
  const texts = a => Array.isArray(a) && a.every(x => typeof x === "string");
  /** Combine edits made on this device with edits made elsewhere since both last agreed (base).
      Different fields and items combine. When both changed the same field, this device wins. An edit beats a deletion. */
  function merge3(base, local, remote) {
    if (same(local, remote)) return local;
    if (base !== undefined) {
      if (same(base, local)) return remote;
      if (same(base, remote)) return local;
    }
    if (isObj(local) && isObj(remote)) {
      const b = isObj(base) ? base : {}, out = {};
      for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
        const v = merge3(b[k], local[k], remote[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (texts(local) && texts(remote) && local.length + remote.length) {
      const b = texts(base) ? base : [];
      return [...new Set([...local, ...remote])].filter(x => (local.includes(x) && remote.includes(x)) || !b.includes(x));
    }
    if (keyed(local) && keyed(remote) && local.length + remote.length) {
      const map = a => new Map((keyed(a) ? a : []).map(x => [x.id, x]));
      const B = map(base), L = map(local), R = map(remote), keep = new Map();
      for (const id of new Set([...L.keys(), ...R.keys()])) {
        const b = B.get(id), l = L.get(id), r = R.get(id);
        if (l && r) keep.set(id, merge3(b, l, r));
        else if (!b || !same(b, l || r)) keep.set(id, l || r);
      }
      const common = a => [...a.keys()].filter(id => B.has(id) && L.has(id) && R.has(id)).join();
      const localMoved = common(L) !== common(B);
      const [lead, other] = localMoved || !B.size ? [L, R] : [R, L];
      const order = [...lead.keys()];
      let after = null;
      for (const id of other.keys()) {
        if (!lead.has(id)) order.splice(after === null ? 0 : order.indexOf(after) + 1, 0, id);
        after = id;
      }
      return order.filter(id => keep.has(id)).map(id => keep.get(id));
    }
    return local === undefined ? (base === undefined ? remote : undefined) : local;
  }
  /** Merge trip lists, then drop the stale copy of any stop that moved to another day on one device while being edited on the other. */
  function mergeTrips(base, local, remote) {
    const merged = merge3(base, local, remote).map(t => ({ ...t }));
    merged.forEach(t => {
      const days = t.days || [], where = new Map(), was = new Map();
      const before = (base || []).find(b => b.id === t.id);
      ((before && before.days) || []).forEach(d => d.stops.forEach(s => was.set(s.id, d.id)));
      days.forEach(d => d.stops.forEach(s => where.set(s.id, [...(where.get(s.id) || []), d.id])));
      t.days = days.map(d => ({
        ...d, stops: d.stops.filter(s => {
          const at = where.get(s.id);
          if (at.length < 2) return true;
          return (at.find(id => id !== was.get(s.id)) || at[0]) === d.id;
        })
      }));
    });
    return merged;
  }

  /** First sync on a device, when there is no common version to compare with. The newer side wins trip by trip.
      Returns the trips to use, plus local ones that look deleted elsewhere (the caller backs those up). */
  function firstMerge(local, localTime, remote, remoteTime, keepIds = []) {
    const lt = Date.parse(localTime || "") || 0, rt = Date.parse(remoteTime || "") || 0;
    const L = new Map(local.map(t => [t.id, t])), R = new Map(remote.map(t => [t.id, t]));
    const trips = remote.map(t => L.has(t.id) && lt > rt ? L.get(t.id) : t), dropped = [];
    local.filter(t => !R.has(t.id)).forEach(t => {
      const created = Number((t.id.match(/(\d{13})/) || [])[1]) || 0;
      if (!remote.length || lt > rt || created > rt || keepIds.includes(t.id)) trips.unshift(t); else dropped.push(t);
    });
    return { trips, dropped };
  }

  // ---------------------------------------------------------------- itinerary text import
  function inferCategory(text) {
    const t = str(text).toLowerCase();
    if (/\b(hotel|resort|ryokan|hostel|inn|check-?\s?in|airbnb|villa|penginapan|menginap)\b/.test(t)) return "Stay";
    if (/\b(ramen|cafe|coffee|kopi|dinner|lunch|breakfast|restaurant|restoran|izakaya|sushi|bbq|yatai|food|eat|bistro|bakery|makan|sarapan)\b/.test(t)) return "Food & Drink";
    if (/\b(airport|bandara|flight|train|shinkansen|station|stasiun|bus|ferry|transfer|taxi|subway|metro)\b/.test(t)) return "Transit";
    if (/\b(mall|shopping|outlet|belanja|market|pasar)\b/.test(t)) return "Shopping";
    return "Sightseeing";
  }
  function findStartDate(text, now = new Date()) {
    const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    if (iso && isIsoDate(iso[0])) return iso[0];
    const M = "(jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)[a-z]*";
    const md = text.match(new RegExp("\\b" + M + "\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b", "i"));
    const dm = text.match(new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+" + M + "\\.?(?:,?\\s+(20\\d{2}))?\\b", "i"));
    const hit = [md && [md.index, md[1], md[2], md[3]], dm && [dm.index, dm[2], dm[1], dm[3]]].filter(Boolean).sort((a, b) => a[0] - b[0])[0];
    if (!hit) return "";
    const month = { mei: 5, agu: 8, okt: 10, des: 12 }[hit[1].toLowerCase()] || MONTHS.indexOf(hit[1].toLowerCase()) + 1;
    const make = y => { const s = y + "-" + pad2(month) + "-" + pad2(hit[2]); return isIsoDate(s) ? s : ""; };
    if (hit[3]) return make(hit[3]);
    const guess = make(now.getFullYear());
    // Without a year, a date more than two months ago means next year.
    return guess && daysBetween(guess, localIso(now)) > 60 ? make(now.getFullYear() + 1) : guess;
  }
  /** "Ubud (5 May 2027)" and "20 Feb 2027: Fukuoka" leave only the topic. */
  function withoutDate(title) {
    const M = "(?:jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)[a-z]*\\.?", W = "(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?";
    return title.replace(new RegExp("\\(?\\b" + W + "(?:20\\d{2}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?\\s+" + M + "|" + M + "\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+20\\d{2})?\\b\\)?", "i"), " ")
      .replace(/^[\s:\-–—|,(]+|[\s:\-–—|,(]+$/g, "").replace(/\s+/g, " ").replace(/^([^()]*)\)$/, "$1").trim();
  }
  function parseItinerary(text, fallbackTitle, now = new Date()) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const dayRe = /^(?:day|hari)\s*(\d{1,2})\b\s*[:\-–—.|(,]*\s*(.*)$/i;
    let title = str(fallbackTitle, "Imported trip").replace(/\.(pdf|txt|md)$/i, "").replace(/[_-]+/g, " ").trim();
    const headline = lines[0] && lines[0].length >= 4 && lines[0].length <= 70 && !dayRe.test(lines[0]) && parseTime(lines[0]) === null;
    if (headline) title = lines[0].replace(/^#+\s*/, "");
    const days = [];
    const timeRe = /^(\d{1,2}[:.]\d{2}(?:\s*[ap]\.?m\.?)?(?:\s*[-–]\s*\d{1,2}[:.]\d{2}(?:\s*[ap]\.?m\.?)?)?|\d{1,2}\s*[ap]m|morning|afternoon|evening|night)\s*[:\-–—|]?\s+(.+)$/i;
    lines.forEach((line, i) => {
      if (headline && i === 0) return;
      const d = line.replace(/^#+\s*/, "").match(dayRe);
      if (d) { days.push({ title: (withoutDate(d[2]) || "Day " + d[1]).slice(0, 80), editorialNote: "", stops: [] }); return; }
      const clean = line.replace(/^(?:[•\-*▪▸–]\s+|\d+[.)]\s+)/, "").trim();
      if (clean.length < 3 || /^page\s+\d+/i.test(clean)) return;
      const t = clean.match(timeRe);
      if (!days.length) {
        // Introductory text before the first day is not a place unless it has a time.
        if (!t && lines.some(l => dayRe.test(l))) return;
        days.push({ title: "Day 1", editorialNote: "", stops: [] });
      }
      const stops = days[days.length - 1].stops;
      const rest = t ? t[2].trim() : clean;
      const parts = rest.split(/\s+[–—-]\s+|:\s+/);
      const name = parts[0].trim().slice(0, 90);
      if (name.length < 2) return;
      const prev = stops[stops.length - 1];
      const time = t ? t[1] : prev ? formatTime(Math.min(1380, (parseTime(prev.time) ?? 540) + 90)) : "09:00";
      stops.push({ name, time, category: inferCategory(rest), cost: 0, notes: parts.slice(1).join(" – ").trim() });
    });
    return { title, startDate: findStartDate(text, now), days };
  }

  // ---------------------------------------------------------------- the log: what really happened, next to the plan
  // Times are kept as the local clock where the traveller was ("2027-02-10T09:15"), so they never shift with the time zone.
  const DAY_STARTS = 240; // Before 04:00 still belongs to the night before.
  const cleanStamp = v => { const m = str(v).match(/^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)/); return m && isIsoDate(m[1]) ? m[0] : ""; };
  const stampAt = (iso, minutes) => addDays(iso, Math.floor(minutes / 1440)) + "T" + formatTime(minutes);
  const stampMinutes = (iso, stamp) => daysBetween(iso, stamp.slice(0, 10)) * 1440 + parseTime(stamp.slice(11));
  const minutesInto = (iso, now) => daysBetween(iso, localIso(now)) * 1440 + now.getHours() * 60 + now.getMinutes();
  /** The day of the trip whose page is being written now, or -1 outside the trip. */
  function logDayIndex(trip, now = new Date()) {
    const start = tripStart(trip, now);
    if (!start) return -1;
    const minute = minutesInto(start, now), i = Math.floor((minute - DAY_STARTS) / 1440);
    return minute < 0 || i >= trip.days.length ? -1 : Math.max(0, i);
  }
  const expenseMinutes = e => { const t = parseTime(e.time); return t === null ? null : t < DAY_STARTS ? t + 1440 : t; };
  /** One page of the log: every stop with planned, real and expected times, mixed with notes, photos and expenses in order. */
  function dayRecord(trip, dayIndex, now = new Date()) {
    const day = trip.days[dayIndex], iso = dayIso(trip, dayIndex, now), minute = iso ? minutesInto(iso, now) : 0;
    const isToday = Boolean(iso) && logDayIndex(trip, now) === dayIndex;
    const rows = daySchedule(day.stops).map((r, index) => ({
      ...r, index, kind: "stop", est: null, skipped: false,
      arrived: iso && r.stop.arrived ? stampMinutes(iso, r.stop.arrived) : null, left: iso && r.stop.left ? stampMinutes(iso, r.stop.left) : null
    }));
    const last = rows.filter(r => r.arrived !== null).sort((a, b) => b.arrived - a.arrived)[0] || null;
    const ahead = rows.filter(r => r.arrived === null && (!last || r.index > last.index));
    if (last) rows.forEach(r => { r.skipped = r.arrived === null && r.index < last.index; });
    let current = null, next = null, behind = 0;
    if (isToday) {
      current = last && last.left === null ? last : null;
      next = last ? ahead[0] || null : ahead.find(r => r.end > minute) || null;
      if (last && next) {
        const free = last.left ?? last.arrived + last.stop.durationMin;
        // Someone who stopped logging hours ago is not hours late, so the plan is shown as it was.
        if (minute - free <= 180) {
          let clock = last.left ?? Math.max(free, minute), from = last.stop;
          ahead.forEach((r, n) => {
            const leg = estimateLeg(from, r.stop);
            r.est = Math.max(r.start, clock + (leg ? leg.minutes : 0), n ? 0 : minute);
            clock = r.est + r.stop.durationMin; from = r.stop;
          });
          behind = next.est - next.start;
        } else current = null;
      }
    }
    const notes = trip.log.map(e => ({ kind: "note", entry: e, at: iso ? stampMinutes(iso, e.at) : -1 })).filter(n => n.at >= (dayIndex ? DAY_STARTS : 0) && n.at < 1440 + DAY_STARTS);
    const costs = trip.expenses.filter(e => iso && e.date === iso).reverse().map(e => ({ kind: "expense", expense: e, at: expenseMinutes(e) }));
    const timeline = [...rows.map(r => ({ ...r, at: r.arrived ?? r.est ?? r.start })), ...notes, ...costs.filter(c => c.at !== null)].sort((a, b) => a.at - b.at).concat(costs.filter(c => c.at === null));
    // Costs without a date, such as a hotel paid in advance, count from the start.
    const soFar = roundMoney(trip.expenses.filter(e => !e.date || !iso || e.date <= iso).reduce((n, e) => n + e.amount, 0), trip.currency);
    return { soFar, iso, minute, isToday, isPast: Boolean(iso) && !isToday && minute >= 1440, rows, timeline, current, next, behind, last,
      reached: rows.filter(r => r.arrived !== null || r.stop.visited).length, spent: roundMoney(costs.reduce((n, c) => n + c.expense.amount, 0), trip.currency) };
  }
  /** New planned times for the stops still ahead, from the expected ones. */
  const catchUpTimes = record => record.rows.filter(r => r.est !== null && r.est - r.start >= 5).map(r => ({ id: r.stop.id, time: formatTime(Math.ceil(r.est / 5) * 5) }));

  const MONEY_WORDS = { yen: "JPY", euro: "EUR", euros: "EUR", dollar: "USD", dollars: "USD", won: "KRW", baht: "THB", ringgit: "MYR", rupiah: "IDR", pound: "GBP", pounds: "GBP", dong: "VND" };
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function readNumber(text, suffix) {
    let s = text.replace(/[.,]+$/, "");
    if (suffix) s = s.replace(",", ".");
    else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
    else if (s.includes(".") && s.includes(",")) s = s.lastIndexOf(".") > s.lastIndexOf(",") ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(",", ".");
    return Number(s) * (!suffix ? 1 : /^j/i.test(suffix) ? 1e6 : 1000);
  }
  function findMoney(text, trip, anywhere) {
    const marks = {};
    for (const [code, [symbol]] of Object.entries(CURRENCIES)) { marks[symbol.trim().toLowerCase()] = code; marks[code.toLowerCase()] = code; }
    Object.assign(marks, MONEY_WORDS);
    const own = trip.currencySymbol.trim().toLowerCase();
    // "$5" in Singapore means the dollars used there.
    if (own.endsWith("$")) { marks.$ = trip.currency; marks.dollar = marks.dollars = trip.currency; }
    if (own) marks[own] = trip.currency;
    const M = "(" + Object.keys(marks).sort((a, b) => b.length - a.length).map(escapeRe).join("|") + ")", N = "(\\d[\\d.,]*)", S = "(k|rb|ribu|jt|juta)?", END = "(?=[\\s,;!?]|$)";
    const hit = (re, n, s, m) => { const x = text.match(new RegExp(re, "i")); if (!x) return null; const amount = readNumber(x[n], x[s]); return amount > 0 && Number.isFinite(amount) ? { amount, currency: m ? marks[x[m].toLowerCase()] : trip.currency, index: x.index, length: x[0].length } : null; };
    const marked = hit("(^|\\s)" + M + "\\s?" + N + S + END, 3, 4, 2) || hit("(^|\\s)" + N + S + "\\s?" + M + END, 2, 3, 4) || hit("(^|\\s)" + N + S.slice(0, -1) + END, 2, 3);
    if (marked) return marked;
    if (anywhere) return hit("(^|\\s)" + N + S + END, 2, 3);
    if (/(?:^|\s)(?:platform|gate|room|line|bus|train|day|no\.?|number|terminal|exit|floor|level|track|seat|route|car|page|step|since|in|until|age|kamar|lantai|jalur|peron|nomor|hari|bis|kereta)\s+\d+$/i.test(text)) return null;
    return hit("(\\S\\s)" + N + S + "$", 2, 3);
  }
  function inferExpenseCategory(text) {
    const t = str(text).toLowerCase(), has = words => new RegExp("(^|[^a-z])(" + words + ")([^a-z]|$)").test(t);
    if (has("beer|snacks?|water|tea|juice|onigiri|noodles?|udon|soba|nasi|mie|bakso|sate|soto|drinks?|ice cream|gelato|burger|pizza|curry|yakitori|jajan|minum|konbini|lawson|familymart|7-eleven|meal|brunch|supper|wine|cake")) return "Food & Drink";
    if (has("grab|gojek|uber|fuel|petrol|bensin|parking|parkir|toll|tol|tram|suica|pasmo|icoca|kereta|ojek|taksi|boat")) return "Transit";
    if (has("souvenirs?|oleh-oleh|gifts?|shirt|uniqlo|clothes|baju")) return "Shopping";
    if (has("tickets?|tiket|entry|entrance|museum|tour|onsen|spa|massage|pijat|show|concert")) return "Activity";
    const c = inferCategory(t);
    return c === "Sightseeing" ? "Other" : c;
  }
  const plain = s => str(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function matchStop(text, rows) {
    const q = plain(text);
    if (!q) return null;
    const fits = r => { const n = plain(r.stop.name), words = n.split(" "); return n === q || q.split(" ").every(w => words.some(x => x.startsWith(w))); };
    return rows.find(r => r.arrived === null && fits(r)) || rows.find(fits) || null;
  }
  /** Reads one typed or spoken line: money makes an expense, "arrived" and "left" stamp a stop, everything else is a note. */
  function parseLogLine(line, trip, record) {
    let text = str(line).replace(/\s+/g, " ").trim(), minutes = null;
    const CLOCK = "(\\d{1,2}:\\d{2}(?:\\s?[ap]m)?|\\d{1,2}(?:\\.\\d{2})?\\s?[ap]m)";
    const time = text.match(new RegExp("^(?:at |jam )?" + CLOCK + "(?=[\\s,]|$)[\\s,]*", "i")) || text.match(/^jam (\d{1,2}\.\d{2})(?=\s|$)\s*/i) || text.match(new RegExp("\\s(?:at |jam |@ ?)?" + CLOCK + "$", "i"));
    if (time && parseTime(time[1]) !== null) { minutes = parseTime(time[1]); text = (text.slice(0, time.index) + text.slice(time.index + time[0].length)).trim(); }
    const note = { kind: "note", text, minutes };
    const near = row => minutes === null ? null : Math.abs(minutes + 1440 - row.start) < Math.abs(minutes - row.start) ? minutes + 1440 : minutes;
    const arrive = text.match(/^(?:arrived?|reached|got to|made it to|i'?m here|here|sampai|tiba|nyampe)(?:\s+(?:at|in|di|ke))?(?:\s+(.+))?$/i);
    if (arrive) {
      const row = arrive[1] ? matchStop(arrive[1], record.rows) : record.next || record.rows.find(r => r.arrived === null);
      if (row) return { kind: "arrive", row, minutes: near(row), text };
    }
    const leave = text.match(/^(?:left|leaving|departed|checked out(?: of)?|berangkat|cabut)(?:\s+(?:from|dari))?(?:\s+(.+))?$/i);
    if (leave) {
      const row = leave[1] ? matchStop(leave[1], record.rows.filter(r => r.arrived !== null)) : record.current || record.last;
      if (row && row.arrived !== null) return { kind: "leave", row, minutes: near(row), text };
    }
    if (minutes !== null && minutes < DAY_STARTS) note.minutes = minutes = minutes + 1440;
    let rest = text, paidBy = trip.collaborators[0], spent = false;
    const who = trip.collaborators.map(escapeRe).sort((a, b) => b.length - a.length).join("|"), named = n => trip.collaborators.find(p => p.toLowerCase() === n.toLowerCase());
    for (const re of ["\\s(?:paid by|by|dibayar(?: oleh)?)\\s+(" + who + ")$", "^(" + who + ")\\s+(?:paid|bayar)(?: for)?\\s", "\\d\\S*(?:\\s\\S{1,7})?\\s(" + who + ")$"]) {
      const m = rest.match(new RegExp(re, "i"));
      if (!m) continue;
      paidBy = named(m[1]);
      spent = re[0] === "^";
      rest = re.startsWith("\\d") ? rest.slice(0, rest.length - m[1].length).trim() : (rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length)).trim();
      break;
    }
    const verb = rest.match(/^(?:i )?(?:spent|paid|bought|bayar|beli)\s+/i);
    if (verb) rest = rest.slice(verb[0].length);
    const money = findMoney(rest, trip, spent || Boolean(verb));
    if (!money) return note;
    const title = (rest.slice(0, money.index) + (money.index ? rest.slice(money.index, money.index + 1).replace(/\s/, "") : "") + " " + rest.slice(money.index + money.length)).replace(/\s+/g, " ").replace(/^\s*(?:for|on|at|untuk|buat|di)\s|\s(?:for|on|at|untuk|buat|di|cost|costs|was)\s*$/gi, "").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "");
    return { kind: "expense", title: title ? title[0].toUpperCase() + title.slice(1) : "Expense", amount: money.amount, currency: money.currency, category: inferExpenseCategory(title), paidBy, minutes, text };
  }

  return {
    logDayIndex, dayRecord, catchUpTimes, parseLogLine, stampAt, CATEGORIES, EXPENSE_CATEGORIES, CURRENCIES, isIsoDate, addDays, daysBetween, localIso, formatDate, dateRangeLabel, tripStart, dayIso,
    parseTime, formatTime, formatDuration, normalizeTrip, normalizeTrips, normalizeStop, shareableTrip, hasCoords, haversineKm, travelMinutes,
    directionsUrl, dayRouteUrl, estimateLeg, daySchedule, dayTotals, retimeDay, optimizeOrder, clearLiveTransit, tripMoments, formatMoney, roundMoney,
    searchTrips, budgetSummary, settleUp, toCsv, toIcs, slim, canon, same, merge3, mergeTrips, firstMerge, inferCategory, findStartDate, parseItinerary
  };
});
