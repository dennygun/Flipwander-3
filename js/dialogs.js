/* Forms and menus: places, days, journeys, expenses. */
"use strict";

const menuItem = (act, ic, label, extra = "", danger = false) => h`<button type="button" class="menu-item ${danger ? "danger" : ""}" data-act="${act}" ${raw(extra)}>${icon(ic)}<span>${label}</span></button>`;
/** Menu entries close their menu before running. */
document.addEventListener("click", e => { const item = e.target.closest(".menu-item, .menu-close"); if (item && topDialog() && topDialog().el.contains(item)) closeDialog(); }, true);

// ------------------------------------------------------------------ place details
function creditLine(stop) {
  if (!stop.wallpaperImageSource || !stop.wallpaperImage) return "";
  const text = [stop.wallpaperImageCreator, stop.wallpaperImageLicense, stop.wallpaperImageSource.replace(" selected manually", "")].filter(Boolean).join(" · ");
  return stop.wallpaperImagePage ? h`<a href="${stop.wallpaperImagePage}" target="_blank" rel="noopener">${text}</a>` : text;
}
function openStop(stopId) {
  const tripId = state.activeTripId, at = findStop(tripId, stopId);
  if (!at) return;
  const { trip, stop, dayIndex } = at, row = FW.daySchedule(at.day.stops)[at.index], iso = FW.dayIso(trip, dayIndex), q = encodeURIComponent(stop.name);
  const tickets = trip.travelWallet.filter(w => w.stopId === stop.id);
  const d = openDialog({
    title: stop.name, eyebrow: "Day " + (dayIndex + 1) + (iso ? " · " + FW.formatDate(iso, { weekday: "short", day: "numeric", month: "short" }) : "") + " · " + FW.formatTime(row.start) + "–" + FW.formatTime(row.end), size: "lg", cls: "stop-dialog",
    body: h`<figure class="hero" id="stopHero">${photo(stopPhoto(stop), stop.category, { eager: true })}<figcaption>${creditLine(stop)}</figcaption></figure>
      <div class="btn-row">${mapsLink(stop, "Directions", "btn primary")}<button type="button" class="btn" data-act="edit-stop" data-stop="${stop.id}">${icon("pencil")} Edit</button><button type="button" class="btn" data-act="stop-menu" data-stop="${stop.id}">${icon("ellipsis")} More</button></div>
      ${stop.notes && h`<section class="quote"><p class="eyebrow">Your note</p><p>${stop.notes}</p></section>`}
      ${tickets.map(w => h`<button type="button" class="ticket" data-act="wallet" data-item="${w.id}"><span class="eyebrow">${w.type}</span><b>${w.title}</b>${w.reference && h`<code>${w.reference}</code>`}</button>`)}
      <div id="stopWeather"></div>
      <section><h3>About this place</h3><p id="stopAbout" class="muted">${stop.summary || "Looking it up…"}</p><p id="stopAddress" class="small muted"></p></section>
      <section><h3>Photos</h3><p class="small muted">Tap a photo to use it for this place.</p><div class="photo-pick" id="stopPhotos"></div><label class="btn small">${icon("image-plus")} Upload your own<input type="file" accept="image/*" hidden data-change="stop-upload" data-stop="${stop.id}"></label></section>
      <section><h3>Reviews and opening hours</h3><div class="btn-row"><a class="btn small" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${q}${FW.hasCoords(stop) ? "%20" + stop.lat + "," + stop.lng : ""}">${icon("external-link")} Google Maps</a><a class="btn small" target="_blank" rel="noopener" href="https://www.tripadvisor.com/Search?q=${q}">${icon("external-link")} Tripadvisor</a></div></section>
      <form data-submit="save-review" data-stop="${stop.id}">${field("My review or tip", h`<textarea name="review" rows="2" placeholder="What would you tell a friend?">${stop.userReview || ""}</textarea>`)}<button class="btn small">Save review</button></form>`
  });
  weatherFor(FW.hasCoords(stop) ? stop : at.day.stops.find(FW.hasCoords), iso).then(w => {
    const el = $("#stopWeather", d.el);
    if (!w || !el) return;
    const k = weatherKind(w.code);
    el.innerHTML = h`<section class="wx-card">${icon(k.icon)}<div><b>${k.label}, ${w.min}–${w.max}°C</b><p>${weatherTip(w)}</p><small>${w.typical ? "Weather on this date in " + w.year : "Forecast"}${w.rain !== null && ` · ${w.rain}% chance of rain`}${w.mm > 0 && ` · ${w.mm} mm`} · wind ${w.wind} km/h</small></div></section>`.s;
  });
  placeDetails(stop).then(info => {
    if (!d.el.isConnected) return;
    if (info.summary) $("#stopAbout", d.el).innerHTML = h`${info.summary} ${info.link && h`<a href="${info.link}" target="_blank" rel="noopener">Wikipedia</a>`}`.s;
    else if (!stop.summary) $("#stopAbout", d.el).textContent = "No description found.";
    $("#stopAddress", d.el).textContent = info.address;
    const current = stopPhoto(stop), list = [...(current ? [{ url: current }] : []), ...info.photos.filter(p => p.url !== current)];
    d.photos = list;
    $("#stopPhotos", d.el).innerHTML = (list.length ? h`${list.map((p, i) => h`<button type="button" data-act="use-photo" data-i="${i}" data-stop="${stop.id}" aria-pressed="${String(p.url === current)}" aria-label="Use photo ${i + 1}">${photo(p.url, stop.category)}</button>`)}` : h`<p class="muted small">No matching photos found.</p>`).s;
  });
}
function applyPhoto(stopId, p) {
  const at = findStop(state.activeTripId, stopId);
  if (!at) return;
  setStopPhoto(at.stop, p); delete photoLog.bad[p.url]; saveState(); render();
  const hero = $("#stopHero"); if (hero) hero.innerHTML = h`${photo(p.url, at.stop.category, { eager: true })}<figcaption>${creditLine(at.stop)}</figcaption>`.s;
  toast("Photo updated");
}
on({
  "use-photo": el => { const p = topDialog().photos[el.dataset.i]; if (!p.source) return; $$("[data-act=use-photo]").forEach(b => b.setAttribute("aria-pressed", String(b === el))); applyPhoto(el.dataset.stop, p); },
  "stop-upload": async el => { const f = el.files[0]; if (f) applyPhoto(el.dataset.stop, { url: await readImageFile(f), source: "Your photo" }); },
  "save-review": form => { const at = findStop(state.activeTripId, form.dataset.stop); if (!at) return; at.stop.userReview = formData(form).review.trim(); saveState(); toast("Review saved"); }
});

// ------------------------------------------------------------------ add or edit a place
function openStopForm({ dayIndex = selectedDay(), stopId = "" } = {}) {
  const trip = activeTrip(), at = stopId ? findStop(trip.id, stopId) : null, day = at ? at.day : trip.days[Math.max(0, Math.min(dayIndex, trip.days.length - 1))], s = at ? at.stop : null;
  let when = "09:00";
  if (!s && day.stops.length) { const r = FW.daySchedule(day.stops).pop(); when = FW.formatTime(Math.min(1410, Math.ceil((r.end + 20) / 15) * 15)); }
  const d = openDialog({
    title: s ? "Edit place" : "Add a place", eyebrow: s ? "" : "Day " + (trip.days.indexOf(day) + 1) + " · " + day.title, guard: true,
    body: h`<form data-submit="save-stop" class="form">
      <div class="field"><label for="stopName">Place</label><div class="search">${icon("search")}<input id="stopName" name="name" required maxlength="200" autocomplete="off" data-autofocus data-input="stop-search" value="${s ? s.name : ""}" placeholder="Name, address or Google Maps link" role="combobox" aria-expanded="false" aria-controls="stopResults"></div>
        <div id="stopResults" class="results" hidden></div><p id="stopPin" class="pin-note"></p></div>
      <div class="grid2">${field("Arrive", h`<input type="time" name="time" required value="${s ? s.time : when}">`)}${field("Stay", h`<select name="durationMin">${options([...new Set([15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720, ...(s ? [s.durationMin] : [])])].sort((a, b) => a - b).map(n => [String(n), FW.formatDuration(n)]), String(s ? s.durationMin : 60))}</select>`)}
        ${field("Type", h`<select name="category">${options(FW.CATEGORIES, s ? s.category : "Sightseeing")}</select>`)}${field("Cost (" + trip.currency + ")", h`<input type="number" name="cost" min="0" step="any" inputmode="decimal" value="${s && s.cost ? s.cost : ""}" placeholder="0">`)}</div>
      ${field("Notes", h`<textarea name="notes" rows="3" placeholder="Tips, reservations, what to order…">${s ? s.notes : ""}</textarea>`)}
      ${s && field("Short description", h`<input name="summary" value="${s.summary}">`)}
      <div class="btn-row end sticky">${s && h`<button type="button" class="btn danger-text" data-act="delete-stop" data-stop="${s.id}">Delete</button>`}<button class="btn primary">${s ? "Save" : "Add to day"}</button></div></form>`
  });
  Object.assign(d, { tripId: trip.id, dayId: day.id, stopId, pin: s && FW.hasCoords(s) ? { lat: s.lat, lng: s.lng, name: s.name } : null, near: tripCenter(trip, day), run: 0 });
  showPin(d);
}
function showPin(d, busy = false) {
  const el = $("#stopPin", d.el);
  el.classList.toggle("is-ok", Boolean(d.pin));
  el.innerHTML = (busy ? h`Searching…` : d.pin ? h`${icon("map-pin")} On the map${d.pin.detail && ": " + d.pin.detail}` : h`${icon("map-pin-off")} No location yet. Pick a result to put it on the map. ${d.stopId && d.oldPin && h`<button type="button" class="link" data-act="keep-pin">Keep the old location</button>`}`).s;
}
let searchTimer = 0;
on({
  "add-stop": el => openStopForm({ dayIndex: el.dataset.day === undefined ? selectedDay() : Number(el.dataset.day) }),
  "edit-stop": el => { closeAllDialogs(); openStopForm({ stopId: el.dataset.stop }); },
  "stop-search": el => {
    const d = topDialog(), run = ++d.run, box = $("#stopResults", d.el);
    if (d.pin && el.value.trim() !== d.pin.name) { d.oldPin = d.oldPin || d.pin; d.pin = null; showPin(d); }
    clearTimeout(searchTimer);
    if (el.value.trim().length < 2) { box.hidden = true; return; }
    searchTimer = setTimeout(async () => {
      showPin(d, true);
      const found = await searchPlaces(el.value, { near: d.near });
      if (run !== d.run || !d.el.isConnected) return; // a newer search is on its way
      showPin(d); d.found = found; box.hidden = !found.length; el.setAttribute("aria-expanded", String(found.length > 0));
      box.innerHTML = h`${found.map((r, i) => h`<button type="button" data-act="pick-place" data-i="${i}">${icon("map-pin")}<span><b>${r.name}</b><small>${r.detail}${r.km !== null && r.km < 400 && ` · ${r.km < 1 ? "nearby" : Math.round(r.km) + " km away"}`}</small></span></button>`)}`.s;
      if (!found.length) $("#stopPin", d.el).textContent = navigator.onLine ? "Nothing found yet. You can still add it by name." : "You are offline. It will be added without a map location.";
    }, 350);
  },
  "pick-place": el => {
    const d = topDialog(), r = d.found[el.dataset.i], name = $("#stopName", d.el);
    if (r.name !== "Pinned location") name.value = r.name;
    d.pin = { lat: r.lat, lng: r.lng, name: name.value.trim(), detail: r.detail }; d.run++;
    $("#stopResults", d.el).hidden = true; showPin(d);
    const cat = $("[name=category]", d.el); if (!d.stopId && cat.value === "Sightseeing") cat.value = FW.inferCategory(r.name + " " + r.detail.split(",")[0]);
  },
  "keep-pin": () => { const d = topDialog(); d.pin = { ...d.oldPin, name: $("#stopName", d.el).value.trim() }; d.run++; $("#stopResults", d.el).hidden = true; showPin(d); },
  "save-stop": async form => {
    const d = topDialog(), v = formData(form), name = v.name.trim(), button = $("button.primary", form);
    if (!name || button.disabled) return;
    let trip = findTrip(d.tripId);
    if (!d.pin && navigator.onLine) {
      button.disabled = true; button.textContent = "Finding it on the map…";
      const hit = await Promise.race([locate(name, trip, trip && trip.days.find(x => x.id === d.dayId)), new Promise(r => setTimeout(r, 8000, null))]).catch(() => null);
      if (hit) d.pin = hit;
      if (!d.el.isConnected) return;
    }
    // Sync may have replaced the trip while the form was open.
    trip = findTrip(d.tripId);
    const at = d.stopId ? findStop(d.tripId, d.stopId) : null, day = at ? at.day : trip && (trip.days.find(x => x.id === d.dayId) || trip.days[0]);
    if (!day) { button.disabled = false; return toast("This journey is no longer on this device"); }
    const next = { name, time: v.time, durationMin: Number(v.durationMin), category: v.category, cost: Number(v.cost) || 0, notes: v.notes.trim(), lat: d.pin ? d.pin.lat : null, lng: d.pin ? d.pin.lng : null };
    if (at) {
      const renamed = at.stop.name !== name, moved = at.stop.lat !== next.lat || at.stop.lng !== next.lng;
      Object.assign(at.stop, next, { summary: (v.summary || "").trim() });
      if (renamed && !stopPhotoIsOwn(at.stop)) { at.stop.image = ""; setStopPhoto(at.stop, { url: "" }); }
      if (moved) { FW.clearLiveTransit(at.stop); if (at.index) FW.clearLiveTransit(at.day.stops[at.index - 1]); }
    } else {
      const stop = FW.normalizeStop({ id: newId("s"), ...next, summary: "", image: "", transitModeToNext: "transit" }), t = FW.parseTime(stop.time);
      const prev = day.stops[day.stops.length - 1];
      let i = day.stops.findIndex(s => FW.parseTime(s.time) > t);
      if (i < 0) i = day.stops.length;
      const before = day.stops[i - 1] || null;
      if (before) { FW.clearLiveTransit(before); const direct = FW.estimateLeg(before, stop, "walk"); if (direct && direct.km <= 1.3 && before.transitModeToNext === "transit") before.transitModeToNext = "walk"; }
      if (prev && prev !== before && day.stops[i]) { const on2 = FW.estimateLeg(stop, day.stops[i], "walk"); if (on2 && on2.km <= 1.3) stop.transitModeToNext = "walk"; }
      day.stops.splice(i, 0, stop);
    }
    d.close(); saveState(); render();
    toast(at ? "Place saved" : d.pin ? "Added to day " + (trip.days.indexOf(day) + 1) : "Added, but not on the map yet");
  },
  "delete-stop": el => { const id = el.dataset.stop, at = findStop(state.activeTripId, id); closeAllDialogs(); if (at) undoable("“" + at.stop.name + "” removed", () => { if (at.index) FW.clearLiveTransit(at.day.stops[at.index - 1]); at.day.stops = at.day.stops.filter(s => s.id !== id); }); },
  "stop-menu": el => {
    const at = findStop(state.activeTripId, el.dataset.stop); if (!at) return;
    const x = 'data-stop="' + at.stop.id + '"';
    openDialog({ title: at.stop.name, size: "sm", cls: "menu", body: h`${menuItem("edit-stop", "pencil", "Edit", x)}${at.trip.days.length > 1 && menuItem("move-stop", "calendar-arrow-up", "Move to another day", x)}${menuItem("copy-stop", "copy", "Duplicate", x)}${menuItem("ticket-for", "ticket", "Add a ticket or booking", x)}${menuItem("delete-stop", "trash-2", "Delete", x, true)}` });
  },
  "copy-stop": el => { const at = findStop(state.activeTripId, el.dataset.stop); undoable("Place duplicated", () => { at.day.stops.splice(at.index + 1, 0, { ...cleanCopy(at.stop), id: newId("s"), visited: undefined, arrived: undefined, left: undefined }); }); },
  "move-stop": el => {
    const at = findStop(state.activeTripId, el.dataset.stop); closeAllDialogs();
    openDialog({ title: "Move to", eyebrow: at.stop.name, size: "sm", cls: "menu", body: at.trip.days.map((day, i) => i === at.dayIndex ? "" : menuItem("move-to", "calendar-days", "Day " + (i + 1) + " · " + day.title, 'data-stop="' + at.stop.id + '" data-day="' + i + '"')) });
  },
  "move-to": el => {
    const at = findStop(state.activeTripId, el.dataset.stop), to = Number(el.dataset.day), target = at.trip.days[to];
    undoable("Moved to day " + (to + 1), () => {
      if (at.index) FW.clearLiveTransit(at.day.stops[at.index - 1]);
      at.day.stops = at.day.stops.filter(s => s !== at.stop);
      const t = FW.parseTime(at.stop.time); let i = target.stops.findIndex(s => FW.parseTime(s.time) > t); if (i < 0) i = target.stops.length;
      target.stops.splice(i, 0, FW.clearLiveTransit(at.stop));
    });
  }
});
const stopPhotoIsOwn = s => s.wallpaperImage.startsWith("data:") || s.image.startsWith("data:");

// ------------------------------------------------------------------ travel between places
on({
  leg: el => {
    const at = findStop(state.activeTripId, el.dataset.stop), a = at.stop, b = at.day.stops[at.index + 1];
    openDialog({
      title: "Getting there", eyebrow: a.name + " → " + b.name, body: h`<form data-submit="save-leg" data-stop="${a.id}" class="form"><div class="modes">${Object.entries(MODES).map(([m, x]) => { const e = FW.estimateLeg(m === "transit" ? a : { ...a, liveTransitMinutes: 0 }, b, m); return h`<label><input type="radio" name="mode" value="${m}" ${checked(m === a.transitModeToNext)}><span>${icon(x.icon)}<b>${x.label}</b><small>${e ? FW.formatDuration(e.minutes) : "?"}</small></span></label>`; })}</div>
      <p class="small muted">Times are estimates from the distance. If you looked it up, enter the real transit details here.</p>
      <div class="grid2">${field("Line or route", h`<input name="line" value="${a.liveTransitRoute || a.transitVehicle || ""}" placeholder="e.g. Kuko Line" maxlength="120">`)}${field("Minutes", h`<input name="minutes" type="number" min="1" max="2000" inputmode="numeric" value="${a.liveTransitMinutes || ""}">`)}</div>
      <div class="btn-row"><a class="btn small" href="${FW.directionsUrl(a, b, a.transitModeToNext)}" target="_blank" rel="noopener">${icon("external-link")} Check in Google Maps</a>${prefs.googleMapsApiKey && h`<button type="button" class="btn small" data-act="live-leg" data-stop="${a.id}">${icon("refresh-cw")} Fetch live times</button>`}</div>
      <div class="btn-row end"><button class="btn primary">Save</button></div></form>`
    });
  },
  "save-leg": form => {
    const at = findStop(state.activeTripId, form.dataset.stop), v = formData(form), s = at.stop;
    s.transitModeToNext = v.mode || "transit"; FW.clearLiveTransit(s);
    if (v.line.trim()) s.liveTransitRoute = v.line.trim();
    if (Number(v.minutes) > 0) s.liveTransitMinutes = Number(v.minutes);
    closeDialog(); saveState(); render();
  },
  "live-leg": async el => {
    const at = findStop(state.activeTripId, el.dataset.stop), a = at.stop, b = at.day.stops[at.index + 1], spot = s => FW.hasCoords(s) ? { location: { latLng: { latitude: s.lat, longitude: s.lng } } } : { address: s.name };
    el.disabled = true;
    try {
      const j = await getJson("https://routes.googleapis.com/directions/v2:computeRoutes", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": prefs.googleMapsApiKey, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.legs.steps.transitDetails" }, body: JSON.stringify({ origin: spot(a), destination: spot(b), travelMode: "TRANSIT" }) });
      const r = j.routes && j.routes[0];
      if (!r) return toast("Google Maps has no transit route here");
      const lines = (r.legs?.[0]?.steps || []).map(s => s.transitDetails?.transitLine).filter(Boolean).map(l => l.nameShort || l.name).filter(Boolean);
      const f = el.closest("form"); f.line.value = lines.join(" → ") || "Walk"; f.minutes.value = Math.max(1, Math.round(parseInt(r.duration, 10) / 60)); f.mode.value = "transit";
    } catch (e) { toast("Google Maps did not answer. Check your API key in Settings."); } finally { el.disabled = false; }
  }
});

// ------------------------------------------------------------------ days
on({
  "day-menu": () => {
    const trip = activeTrip(), i = selectedDay();
    openDialog({ title: "Day " + (i + 1), eyebrow: trip.days[i].title, size: "sm", cls: "menu", body: h`${menuItem("edit-day", "pencil", "Edit title and note")}${trip.days[i].stops.length > 1 && h`${menuItem("retime", "clock", "Fix times")}${menuItem("optimize", "route", "Shorten the route")}`}${menuItem("add-day", "plus", "Add a day after this")}${menuItem("copy-day", "copy", "Duplicate this day")}${i > 0 && menuItem("shift-day", "arrow-left", "Move earlier", 'data-step="-1"')}${i < trip.days.length - 1 && menuItem("shift-day", "arrow-right", "Move later", 'data-step="1"')}${trip.days.length > 1 && menuItem("delete-day", "trash-2", "Delete day", "", true)}` });
  },
  "edit-day": () => { const day = activeTrip().days[selectedDay()]; openDialog({ title: "Edit day", guard: true, body: h`<form data-submit="save-day" data-day="${day.id}" class="form">${field("Title", h`<input name="title" required maxlength="120" value="${day.title}" data-autofocus>`)}${field("Note", h`<textarea name="note" rows="3" placeholder="What is this day about?">${day.editorialNote}</textarea>`)}<div class="btn-row end"><button class="btn primary">Save</button></div></form>` }); },
  "save-day": form => { const day = activeTrip().days.find(d => d.id === form.dataset.day), v = formData(form); if (day) { day.title = v.title.trim() || day.title; day.editorialNote = v.note.trim(); } closeDialog(); saveState(); render(); },
  "add-day": () => { const t = activeTrip(), i = selectedDay(); undoable("Day added", () => { t.days.splice(i + 1, 0, { id: newId("day"), title: "New day", editorialNote: "", stops: [] }); state.activeDayIndex = i + 1; }); },
  "copy-day": () => { const t = activeTrip(), i = selectedDay(); undoable("Day duplicated", () => { const c = cleanCopy(t.days[i]); c.id = newId("day"); c.title += " (copy)"; c.stops.forEach((s, n) => { s.id = newId("s" + n); delete s.visited; delete s.arrived; delete s.left; }); t.days.splice(i + 1, 0, c); state.activeDayIndex = i + 1; }); },
  "shift-day": el => { const t = activeTrip(), i = selectedDay(), j = i + Number(el.dataset.step); undoable("Now day " + (j + 1), () => { t.days.splice(j, 0, t.days.splice(i, 1)[0]); state.activeDayIndex = j; }); },
  "delete-day": () => { const t = activeTrip(), i = selectedDay(); undoable("Day " + (i + 1) + " deleted", () => { t.days.splice(i, 1); }); }
});

// ------------------------------------------------------------------ journeys: create, edit, copy, delete
const currencyOptions = sel => options([...new Set([sel, ...Object.keys(FW.CURRENCIES)])].map(c => [c, c + " · " + (FW.CURRENCIES[c] || [c])[0].trim()]), sel);
function openTripForm(trip = null) {
  const today = FW.localIso(new Date()), start = trip ? FW.tripStart(trip) : FW.addDays(today, 14), days = trip ? trip.days.length : 4;
  const d = openDialog({
    title: trip ? "Edit journey" : "Plan a journey", guard: true, body: h`${!trip && h`<button type="button" class="banner" data-act="import">${icon("file-up")}<span><b>Already have an itinerary?</b><small>Import a PDF, text or FlipWander file.</small></span></button>`}
      <form data-submit="save-trip" class="form">${field("Title", h`<input name="title" required maxlength="120" value="${trip ? trip.title : ""}" placeholder="e.g. Kyushu: Onsen and volcanoes" data-autofocus>`)}
      <div class="grid2">${field("First day", h`<input type="date" name="start" ${trip ? "" : raw("required")} value="${start}" data-was="${start}" data-change="trip-dates">`)}${field("Last day", h`<input type="date" name="end" ${trip ? "" : raw("required")} value="${start && FW.addDays(start, days - 1)}" data-change="trip-dates">`)}</div><p class="small muted" id="tripDays">${plural(days, "day")}</p>
      ${field("Travellers", h`<input name="people" value="${trip ? trip.collaborators.join(", ") : state.user ? state.user.name : "You"}" placeholder="Names, separated by commas">`, "Used to split costs.")}
      <div class="grid2">${field("Currency", h`<select name="currency">${currencyOptions(trip ? trip.currency : prefs.homeCurrency)}</select>`)}${field("Budget", h`<input name="budget" type="number" min="0" step="any" inputmode="decimal" value="${trip && trip.budgetTarget || ""}" placeholder="Optional">`)}</div>
      ${field("Subtitle", h`<input name="subtitle" maxlength="200" value="${trip ? trip.subtitle : ""}" placeholder="A line for the cover of your book">`)}
      ${trip && h`<div class="field"><span>Cover photo</span><div class="photo-pick">${[...new Set([tripCover(trip), ...tripPhotos(trip).map(p => p.url)])].filter(Boolean).slice(0, 8).map((u, i) => h`<label><input type="radio" name="cover" value="${i}" ${checked(u === tripCover(trip))}>${photo(u)}</label>`)}<label class="upload">${icon("image-plus")}<span class="small">Upload</span><input type="file" accept="image/*" hidden data-change="cover-upload"></label></div></div>`}
      <div class="btn-row end sticky"><button class="btn primary">${trip ? "Save" : "Create journey"}</button></div></form>`
  });
  d.tripId = trip ? trip.id : ""; d.covers = trip ? [...new Set([tripCover(trip), ...tripPhotos(trip).map(p => p.url)])].filter(Boolean) : [];
}
on({
  "new-trip": () => { closeAllDialogs(); openTripForm(); },
  "edit-trip": el => { if (el.dataset.trip) state.activeTripId = el.dataset.trip; openTripForm(activeTrip()); },
  "trip-dates": el => {
    const f = el.form;
    if (!FW.isIsoDate(f.start.value)) return;
    f.end.min = f.start.value;
    if (el === f.start && el.dataset.was && f.end.value) f.end.value = FW.addDays(f.start.value, Math.max(0, FW.daysBetween(el.dataset.was, f.end.value)));
    if (!f.end.value || f.end.value < f.start.value) f.end.value = f.start.value;
    f.start.dataset.was = f.start.value;
    $("#tripDays").textContent = plural(FW.daysBetween(f.start.value, f.end.value) + 1, "day");
  },
  "cover-upload": async el => { const file = el.files[0]; if (!file) return; const d = topDialog(); d.upload = await readImageFile(file); el.closest("label").classList.add("is-set"); $("span", el.closest("label")).textContent = "Ready"; $$("[name=cover]", d.el).forEach(r => { r.checked = false; }); },
  "save-trip": async form => {
    const d = topDialog(), v = formData(form), start = FW.isIsoDate(v.start) ? v.start : "", count = start && FW.isIsoDate(v.end) ? Math.max(1, FW.daysBetween(start, v.end) + 1) : 0;
    if (count > 90) return toast("A journey can be up to 90 days long");
    const people = [...new Set(v.people.split(",").map(x => x.trim()).filter(Boolean))];
    const base = { title: v.title.trim(), subtitle: v.subtitle.trim(), startDate: start, collaborators: people.length ? people : ["You"], currency: v.currency, currencySymbol: (FW.CURRENCIES[v.currency] || [v.currency + " "])[0], budgetTarget: Number(v.budget) || 0 };
    const blank = i => ({ id: newId("day" + i), title: i ? "Day " + (i + 1) : "Arrival", editorialNote: "", stops: [] });
    if (!d.tripId) {
      const trip = FW.normalizeTrip({ id: "trip_" + Date.now(), ...base, palette: nextPalette(), coverImage: "", days: Array.from({ length: count || 1 }, (_, i) => blank(i)), checklist: [{ id: "ck1", text: "Confirm flights and hotel", category: "Bookings", done: false }], expenses: [] });
      d.close(); closeAllDialogs(); state.trips.unshift(trip); saveState();
      go({ activeTripId: trip.id, activeView: "edit", activeDayIndex: 0, mapScope: "all" });
      return findCover(trip.id);
    }
    const trip = findTrip(d.tripId);
    const cut = count ? trip.days.slice(count) : [], lost = cut.reduce((n, x) => n + x.stops.length, 0);
    if (lost && !(await confirmDialog("Shorten the journey?", "The last " + plural(cut.length, "day") + " with " + plural(lost, "place") + " will be removed.", "Shorten"))) return;
    const gone = trip.collaborators.filter(p => !base.collaborators.includes(p) && trip.expenses.some(e => e.paidBy === p || (e.splitWith || []).includes(p)));
    const added = base.collaborators.filter(p => !trip.collaborators.includes(p)), rename = gone.length === 1 && added.length === 1;
    if (gone.length && !rename) return toast(gone.join(", ") + " still appears in expenses. Change those first.");
    const cover = d.upload || (v.cover !== undefined ? d.covers[v.cover] : ""), oldCurrency = trip.currency;
    d.close();
    undoable("Journey saved" + (oldCurrency !== base.currency && trip.expenses.length ? ". Amounts were not converted to " + base.currency + "." : ""), () => {
      const t = findTrip(d.tripId);
      if (rename) t.expenses.forEach(e => { if (e.paidBy === gone[0]) e.paidBy = added[0]; if (e.splitWith) e.splitWith = e.splitWith.map(p => p === gone[0] ? added[0] : p); });
      if (!base.startDate) t.dates = "";
      Object.assign(t, base);
      if (cover) t.coverImage = cover;
      if (count) { t.days = t.days.slice(0, count); while (t.days.length < count) t.days.push(blank(t.days.length)); }
      if (!start) t.dates = FW.dateRangeLabel("", t.days.length);
    });
  },
  "duplicate-trip": el => {
    const src = findTrip(el.dataset.trip) || activeTrip(), c = cleanCopy(src);
    Object.assign(c, { id: "trip_" + Date.now(), title: c.title + " (copy)", palette: nextPalette(), startDate: "", dates: FW.dateRangeLabel("", c.days.length), expenses: [], travelWallet: [], log: [] });
    c.checklist.forEach(x => { x.done = false; }); c.days.forEach(d => d.stops.forEach(s => { delete s.visited; delete s.arrived; delete s.left; }));
    state.trips.unshift(FW.normalizeTrip(c)); saveState(); go({ activeTripId: c.id, activeView: "edit", activeDayIndex: 0 }); toast("Copied. Set new dates when you are ready.");
  },
  "delete-trip": async el => {
    const t = findTrip(el.dataset.trip) || activeTrip();
    if (!(await confirmDialog("Delete this journey?", "“" + t.title + "” will be removed from all your devices.", "Delete"))) return;
    await takeBackup("before deleting " + t.title);
    undoable("Journey deleted", () => { state.trips = state.trips.filter(x => x.id !== t.id); state.activeView = "home"; });
  },
  palettes: () => openPalettes(),
  "set-palette": el => {
    const no = Number(el.dataset.no), id = state.activeTripId;
    $$(".wada", el.parentElement).forEach(b => b.setAttribute("aria-pressed", String(b === el)));
    if ((findTrip(id).palette || 0) !== no) undoable(no ? "Now in " + PALETTES.find(p => p.no === no).name.toLowerCase() : "Back to FlipWander green", () => { const t = findTrip(id); if (no) t.palette = no; else delete t.palette; });
  },
  menu: el => {
    const trip = findTrip(el.dataset.trip) || activeTrip(); if (!trip) return;
    const x = 'data-trip="' + trip.id + '"';
    if (el.dataset.trip && el.dataset.trip !== state.activeTripId) { state.activeTripId = trip.id; savePosition(); }
    const d = openDialog({ title: trip.title, eyebrow: "Journey", size: "sm", cls: "menu", body: h`<div class="menu-grid">${NAV.slice(5).map(n => h`<button type="button" class="menu-close" data-act="open-trip" data-view="${n.view}" ${raw(x)}>${icon(n.icon)}<span>${n.label}</span></button>`)}<button type="button" class="menu-close" data-act="wallet">${icon("ticket")}<span>Wallet</span></button></div>
      ${menuItem("edit-trip", "pencil", "Edit journey", x)}${menuItem("palettes", "palette", "Colours")}${menuItem("share", "share-2", "Share")}${menuItem("offline-pack", "download", "Save for offline")}${menuItem("ics", "calendar-plus", "Add to calendar")}${menuItem("print", "printer", "Print or save as PDF")}${menuItem("duplicate-trip", "copy", "Duplicate", x)}${menuItem("delete-trip", "trash-2", "Delete journey", x, true)}<hr>${menuItem("new-trip", "plus", "New journey")}${menuItem("settings", "settings", "Settings")}<button type="button" class="menu-search" data-act="search">${icon("search")}<span>Search all journeys</span></button>` });
    // Below the list instead of in it, so it stays put while the list scrolls.
    $(".dlg-box", d.el).append($(".menu-search", d.el));
  }
});
/** A first cover picture for a new trip, from its destination. */
async function findCover(tripId) {
  const t = findTrip(tripId), p = t && await findPhoto(destination(t), "").catch(() => null), now = findTrip(tripId);
  if (p && now && !now.coverImage) { now.coverImage = p.url; saveState(); renderWhenIdle(); }
}

// ------------------------------------------------------------------ expenses
function openExpenseForm(e = null) {
  const trip = activeTrip(), people = trip.collaborators, cur = e && e.originalCurrency || store.get("last_currency") || trip.currency, split = e && e.splitWith && e.splitWith.length ? e.splitWith : people;
  const m = FW.tripMoments(trip), date = e ? e.date || "" : liveDay(trip) >= 0 ? FW.dayIso(trip, liveDay(trip)) : m.status === "complete" ? FW.dayIso(trip, trip.days.length - 1) : FW.localIso(new Date());
  const d = openDialog({
    title: e ? "Edit expense" : "Add expense", guard: true, body: h`<form data-submit="save-expense" class="form"><div class="amount-row"><select name="currency" aria-label="Currency" data-change="convert">${currencyOptions(e ? cur : FW.CURRENCIES[cur] ? cur : trip.currency)}</select><input name="amount" type="number" step="any" min="0" inputmode="decimal" required placeholder="0" aria-label="Amount" data-input="convert" data-autofocus value="${e ? e.originalAmount || e.amount : ""}"></div><p class="small muted" id="converted"></p>
      ${field("What for", h`<input name="title" required maxlength="120" value="${e ? e.title : ""}" placeholder="e.g. Ramen at Canal City">`)}
      <div class="chips" role="radiogroup" aria-label="Category">${[...new Set([...FW.EXPENSE_CATEGORIES, ...(e ? [e.category] : [])])].map((c, i) => h`<label class="chip-btn"><input type="radio" name="category" value="${c}" ${checked(e ? e.category === c : !i)}>${c}</label>`)}</div>
      <div class="grid2">${field("Date", h`<input type="date" name="date" value="${date}">`)}${field("Paid by", h`<select name="paidBy">${options([...new Set([...people, ...(e ? [e.paidBy] : [])])], e ? e.paidBy : people[0])}</select>`)}</div>
      ${people.length > 1 && h`<fieldset class="field"><legend>Split between</legend><div class="chips">${people.map(p => h`<label class="chip-btn"><input type="checkbox" name="split" value="${p}" ${checked(split.includes(p))}>${p}</label>`)}</div></fieldset>`}
      <div class="btn-row end sticky">${e && h`<button type="button" class="btn danger-text" data-act="delete-expense" data-id="${e.id}">Delete</button>`}<button class="btn primary">${e ? "Save" : "Add"}</button></div></form>`
  });
  d.expenseId = e ? e.id : ""; d.tripId = trip.id;
  if (cur !== trip.currency) actions.convert($("[name=amount]", d.el));
}
on({
  "add-expense": () => openExpenseForm(),
  "edit-expense": el => openExpenseForm(activeTrip().expenses.find(e => e.id === el.dataset.id)),
  "delete-expense": el => { const t = activeTrip(); closeAllDialogs(); undoable("Expense deleted", () => { t.expenses = t.expenses.filter(e => e.id !== el.dataset.id); }); },
  convert: async el => {
    const f = el.form, d = topDialog(), trip = findTrip(d.tripId), from = f.currency.value, out = $("#converted", f), run = d.run = (d.run || 0) + 1;
    d.rate = null;
    if (from === trip.currency) { out.textContent = ""; return; }
    const r = await exchangeRate(from, trip.currency);
    if (run !== d.run) return;
    d.rate = r;
    out.innerHTML = (r ? h`= ${money(trip, FW.roundMoney((Number(f.amount.value) || 0) * r.rate, trip.currency))} at the rate of ${r.date} (<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Exchange Rate API</a>)` : h`No exchange rate available offline. Enter the amount in ${trip.currency}.`).s;
  },
  "save-expense": async form => {
    const d = topDialog(), trip = findTrip(d.tripId), v = formData(form), amount = Number(v.amount), split = new FormData(form).getAll("split");
    if (!(amount > 0)) return toast("Enter an amount");
    if (trip.collaborators.length > 1 && !split.length) return toast("Choose who shares this");
    const old = trip.expenses.find(e => e.id === d.expenseId), next = { title: v.title.trim(), category: v.category, date: v.date, paidBy: v.paidBy, amount };
    if (v.currency !== trip.currency) {
      const unchanged = old && old.originalCurrency === v.currency && old.originalAmount === amount;
      const r = d.rate || await exchangeRate(v.currency, trip.currency);
      if (!unchanged && !r) return toast("No exchange rate available offline. Enter the amount in " + trip.currency + ".");
      Object.assign(next, { amount: unchanged ? old.amount : FW.roundMoney(amount * r.rate, trip.currency), originalAmount: amount, originalCurrency: v.currency });
    }
    if (split.length && split.length < trip.collaborators.length) next.splitWith = split;
    if (old) { delete old.splitWith; delete old.originalAmount; delete old.originalCurrency; Object.assign(old, next); } else trip.expenses.unshift({ id: newId("e"), ...next });
    store.set("last_currency", v.currency); d.close(); saveState(); render(); toast(old ? "Expense saved" : "Added " + money(trip, next.amount));
  }
});
