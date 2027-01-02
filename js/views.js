/* The app frame and every screen except Book Mode. */
"use strict";

const NAV = [
  { view: "home", icon: "compass", label: "Journeys" }, { view: "today", icon: "notebook-pen", label: "Log" }, { view: "edit", icon: "calendar-days", label: "Plan" },
  { view: "map", icon: "map", label: "Map" }, { view: "flip", icon: "book-open", label: "Book" }, { view: "grid", icon: "layout-grid", label: "Places" },
  { view: "checklist", icon: "list-checks", label: "Checklist" }, { view: "budget", icon: "wallet", label: "Budget" }
];
const SYNC_TEXT = {
  local: ["Saved on this device", "hard-drive"], syncing: ["Saving…", "refresh-cw"], synced: ["Saved to cloud", "cloud-check"],
  offline: ["Offline, will sync later", "cloud-off"], signedout: ["Sign in again to sync", "cloud-alert"], error: ["Sync problem", "cloud-alert"]
};
const selectedDay = () => Math.max(0, state.activeDayIndex);

// ------------------------------------------------------------------ frame
function render() {
  // A day still turning does not follow someone to another screen.
  if (liveFold && liveFold.to !== undefined && state.activeView !== drawnView) liveFold.remove();
  const trip = activeTrip(), view = $("#view");
  if (!trip) state.activeView = "home";
  const theme = prefs.theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : prefs.theme;
  document.documentElement.dataset.theme = theme;
  document.body.dataset.view = state.activeView;
  wearPalette(paletteOf(state.activeView === "home" ? state.trips.find(t => liveDay(t) >= 0) : trip));
  if (trip) { const live = liveDay(trip), shown = state.activeView === "map" ? state.mapScope : state.activeDayIndex; if (clockTrip !== trip.id || shown === live || shown !== clockDay) { clockDay = live; clockTrip = trip.id; } }
  document.title = trip && state.activeView !== "home" ? trip.title + " · FlipWander" : "FlipWander";
  $("#top").hidden = false; $("#bottom").hidden = !trip;
  fill($("#tabs"), trip ? h`${NAV.map(n => h`<button type="button" data-act="go" data-view="${n.view}" ${n.view === state.activeView ? raw('aria-current="page"') : ""}>${n.label}</button>`)}`.s : "");
  const inMore = ["grid", "checklist", "budget"].includes(state.activeView);
  fill($("#bottom"), h`${NAV.slice(0, 5).map(n => h`<button type="button" data-act="go" data-view="${n.view}" ${n.view === state.activeView ? raw('aria-current="page"') : ""}>${icon(n.icon)}<span>${n.label}</span></button>`)}
    <button type="button" data-act="menu" ${inMore ? raw('aria-current="page"') : ""}>${icon("ellipsis")}<span>More</span></button>`.s);
  const pick = $("#tripSelect");
  pick.hidden = !trip || state.activeView === "home";
  fill(pick, h`${options(state.trips.map(t => [t.id, t.title]), state.activeTripId)}`.s);
  if (trip && pick.value !== state.activeTripId) pick.value = state.activeTripId;
  $$(".needs-trip").forEach(b => { b.hidden = !trip; });
  fill($("#account"), state.user ? h`<b>${state.user.initials || "?"}</b>`.s : h`${icon("user")}<span>Sign in</span>`.s);
  $("#account").setAttribute("aria-label", state.user ? "Account: " + state.user.name : "Sign in");
  renderSyncStatus();
  if (theMap) { theMap.remove(); theMap = null; }
  try {
    ({ home: renderHome, today: renderToday, flip: renderBook, edit: renderPlan, grid: renderPlaces, map: renderMap, checklist: renderChecklist, budget: renderBudget }[state.activeView])(view, trip);
  } catch (e) {
    console.error(e);
    view.innerHTML = h`<section class="empty"><h2>This screen could not be shown</h2><p>Your journeys are safe on this device. ${e.message}</p><button class="btn primary" data-act="go" data-view="home">Back to Journeys</button></section>`.s;
  }
  $$(".tabs-scroll, .strip", view).forEach(fadeEdges);
  if (drawnView !== state.activeView) { drawnView = state.activeView; const now = $("#bottom [aria-current]"); if (now) now.classList.add("is-new"); }
  // The phone's own bar at the top takes the colour of the page below it. It is told once, and only of a real change.
  const bar = $('meta[name="theme-color"]'), ink = $(".page-hero", view) ? heroInk(theme + (trip.palette || "")) : theme === "dark" ? "#161b18" : "#f8fbf5";
  if (bar.content !== ink) bar.content = ink;
  pageTitle();
  setAmbient(trip); fillWeather(view); fillLogPhotos(view);
  findMissingPhotos();
}
let drawnView = "";
const filled = new WeakMap();
/** Write into a part of the frame only when it says something new, so the bars stand still while the page below them changes. */
function fill(el, html) { if (filled.get(el) !== html) { filled.set(el, html); el.innerHTML = html; } }
/** Put a day on the screen. The row of days above it stays the same row, in the same place: only what differs is changed. */
function drawDay(view, html) {
  const box = document.createElement("template"); box.innerHTML = html;
  const old = $(":scope > .tabs-scroll", view), row = $(".tabs-scroll", box.content), was = old ? $$(".day-tab", old) : [], now = $$(".day-tab", row);
  if (!old || was.length !== now.length || was[0].dataset.act !== now[0].dataset.act) { view.replaceChildren(box.content); return revealTab(view); }
  now.forEach((t, n) => {
    const on = t.getAttribute("aria-selected");
    if (was[n].innerHTML !== t.innerHTML) was[n].innerHTML = t.innerHTML;
    if (was[n].getAttribute("aria-selected") !== on) was[n].setAttribute("aria-selected", on);
  });
  row.replaceWith();
  // The row itself is never taken out, not even for a moment: that would stop its glide and send it back to the start.
  [...view.childNodes].filter(x => x !== old).forEach(x => x.replaceWith());
  view.append(box.content);
  const t = was.find(x => x.getAttribute("aria-selected") === "true"); if (t) showTab(t);
}
/** Glide the row until this day is in the middle. Already on its way there, it is left alone. */
function showTab(tab) {
  const row = tab.parentElement, x = Math.round(Math.max(0, Math.min(row.scrollWidth - row.clientWidth, tab.offsetLeft - row.clientWidth / 2 + tab.offsetWidth / 2)));
  if (Math.abs(row.scrollLeft - x) < 2 || (row.goal === x && performance.now() - row.since < 1000)) return;
  row.goal = x; row.since = performance.now();
  row.scrollTo({ left: x, behavior: calmMotion() ? "instant" : "smooth" });
}
const heroInks = {};
function heroInk(key) {
  if (!heroInks[key]) {
    const ink = document.createElement("canvas").getContext("2d");
    ink.fillStyle = getComputedStyle($("#top"), "::before").backgroundColor; ink.fillRect(0, 0, 1, 1);
    heroInks[key] = "rgb(" + [...ink.getImageData(0, 0, 1, 1).data].slice(0, 3).join(" ") + ")";
  }
  return heroInks[key];
}
function renderSyncStatus() {
  const [text, ic] = SYNC_TEXT[sync.status], el = $("#syncStatus");
  if (!el || (el.dataset.says === sync.status && el.childElementCount)) return;
  el.dataset.says = sync.status;
  el.className = "sync is-" + sync.status;
  swapIcon(el, ic, () => { el.innerHTML = h`${icon(ic)}<span>${text}</span>`.s; });
  el.title = text; el.setAttribute("aria-label", text);
}
const heading = (eyebrow, title, extra = "", aside = "") => h`<header class="page-head"><div>${eyebrow && h`<p class="eyebrow">${eyebrow}</p>`}<h1>${title}</h1>${extra && h`<p class="muted">${extra}</p>`}</div>${aside && h`<div class="page-tools">${aside}</div>`}</header>`;
const dayTabs = (trip, active, act, all = false) => h`<div class="tabs-scroll" role="tablist" aria-label="Days">
  ${all && h`<button type="button" role="tab" class="day-tab" data-act="${act}" data-day="all" aria-selected="${String(active === "all")}"><b>All days</b><span>${trip.days.length} days</span></button>`}
  ${trip.days.map((d, i) => h`<button type="button" role="tab" class="day-tab" data-act="${act}" data-day="${i}" aria-selected="${String(i === active)}"><b>Day ${i + 1}</b><span>${i === liveDay(trip) ? "Today" : FW.formatDate(FW.dayIso(trip, i), { weekday: "short", day: "numeric", month: "short" }) || d.title}</span></button>`)}</div>`;
function revealTab(view) { const t = $('.day-tab[aria-selected="true"]', view); if (t) t.parentElement.scrollLeft = t.offsetLeft - t.parentElement.clientWidth / 2 + t.offsetWidth / 2; }

// ------------------------------------------------------------------ journeys
const mosaic = (trip, n) => {
  const pics = tripPhotos(trip).slice(0, n), cover = tripCover(trip);
  const list = pics.length >= 3 ? pics : [{ url: cover, category: "Sightseeing" }];
  return h`<span class="mosaic m${list.length}">${list.map(p => photo(p.url, p.category))}</span>`;
};
const STATUS = { active: "Travelling now", upcoming: "Coming up", unscheduled: "No dates yet", complete: "Completed" };
const countdown = m => m.daysUntil === 1 ? "Tomorrow" : "In " + m.daysUntil + " days";
function momentRows(m) {
  const row = (label, e) => h`<button type="button" class="moment" data-act="open-stop" data-stop="${e.stop.id}" data-trip="${m.trip.id}"><span class="eyebrow">${label}</span><b>${e.stop.name}</b><small>${e.time}${e.dayIndex !== m.dayIndex && h` · ${FW.formatDate(e.date, { weekday: "short", day: "numeric", month: "short" })}`}</small></button>`;
  return h`${m.current && row("Now", m.current)}${m.next && row("Next", m.next)}`;
}
/** The day being travelled now, the same one the Log shows, or -1. */
const liveDay = trip => { const i = FW.logDayIndex(trip), m = i < 0 && FW.tripMoments(trip); return m && m.status === "active" ? m.dayIndex : i; };
/** The one rule for which day a screen opens on: today while travelling, otherwise the first day. The book opens on its cover. */
function startingDay(trip, view) {
  const live = liveDay(trip);
  return { activeDayIndex: view === "flip" ? -1 : Math.max(0, live), mapScope: live >= 0 ? live : "all", bookPageIndex: 0 };
}
/** Screens left open or saved on an earlier day start on today. */
function returnToToday() {
  const trip = activeTrip();
  if (trip && liveDay(trip) >= 0 && ["today", "edit", "map"].includes(state.activeView)) Object.assign(state, startingDay(trip, state.activeView));
}
/** Where you are, or where you go next, or where the day ended. */
const inFocus = r => r.current || r.next || r.rows[r.rows.length - 1] || null;
/** The photo in front of you: only ever from the day it is shown for. */
function dayPhoto(r) {
  const at = inFocus(r), shown = at && stopPhoto(at.stop) ? at : r.rows.find(x => stopPhoto(x.stop)) || at;
  return shown ? { url: stopPhoto(shown.stop), category: shown.stop.category } : null;
}
function dayTiles(trip, r) {
  const at = inFocus(r);
  return r.rows.length > 0 && h`<section class="block"><h2>Today, ${plural(r.rows.length, "place")}</h2><div class="strip">${r.rows.map(x => h`<button type="button" class="today-tile ${x === at && (r.current || r.next) ? "is-now" : ""}" data-act="open-stop" data-trip="${trip.id}" data-stop="${x.stop.id}">${photo(stopPhoto(x.stop), x.stop.category, { eager: true })}<span><small>${x.arrived !== null ? h`${icon("check")} ${FW.formatTime(x.arrived)}` : FW.formatTime(x.est ?? x.start)}</small><b>${x.stop.name}</b></span></button>`)}</div></section>`;
}
/** The light on the page: the hour where you are, and the colours of the photo of the moment. */
function setLight() {
  const hour = new Date().getHours();
  document.documentElement.dataset.light = hour < 5 || hour >= 20 ? "night" : hour < 9 ? "dawn" : hour < 17 ? "day" : "dusk";
}
function setAmbient(trip) {
  setLight();
  const box = $("#ambient"), home = state.activeView === "home" && state.trips.find(t => liveDay(t) >= 0), t = home || trip, live = t ? liveDay(t) : -1;
  const day = t && t.days[home ? live : state.activeDayIndex >= 0 ? state.activeDayIndex : Math.max(0, live)];
  const own = day && (live >= 0 && day === t.days[live] ? dayPhoto(FW.dayRecord(t, live)) : { url: day.stops.map(stopPhoto).find(Boolean) }), url = own && own.url || (t ? tripCover(t) : "");
  if (box.dataset.url === url) return;
  box.dataset.url = url; box.replaceChildren();
  if (!url) return;
  const img = new Image();
  img.alt = ""; img.decoding = "async"; img.onerror = () => img.remove(); img.src = url; box.append(img);
}
function dayMoments(trip, r, i) {
  const row = (label, s, text, view = "") => h`<button type="button" class="moment" data-act="${view ? "open-trip" : "open-stop"}" data-trip="${trip.id}" data-stop="${s.id}" ${view ? raw('data-view="' + view + '"') : ""}><span class="eyebrow">${label}</span><b>${s.name}</b><small>${text}</small></button>`;
  const tomorrow = !r.next && trip.days[i + 1] && FW.daySchedule(trip.days[i + 1].stops)[0];
  return h`${!r.rows.length && h`<p class="muted">Nothing is planned today.</p>`}${r.current && row("You are at", r.current.stop, "since " + FW.formatTime(r.current.arrived))}${r.next && row("Next", r.next.stop, FW.formatTime(r.next.start) + (r.behind >= 5 ? ", about " + FW.formatTime(r.next.est) + " at this pace" : ""))}${tomorrow && row("Tomorrow", tomorrow.stop, FW.formatTime(tomorrow.start))}`;
}
function renderHome(view) {
  if (!state.trips.length) return renderWelcome(view);
  const rank = { active: 0, upcoming: 1, unscheduled: 2, complete: 3 };
  const all = state.trips.map(trip => { const live = liveDay(trip), m = { ...FW.tripMoments(trip), trip }; return { trip, live, m: live >= 0 ? { ...m, status: "active", dayIndex: live } : m, start: FW.tripStart(trip) }; })
    .sort((a, b) => rank[a.m.status] - rank[b.m.status] || (a.m.status === "complete" ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start)));
  const lead = ["active", "upcoming"].includes(all[0].m.status) ? all[0] : null, rest = all.filter(x => x !== lead);
  const card = ({ trip, m, live }) => h`<article class="trip-card"><button type="button" class="trip-open" data-act="open-trip" data-trip="${trip.id}">${live >= 0 && trip.days[live].stops.length ? dayMosaic(trip.days[live]) : mosaic(trip, 3)}
    <span class="trip-text"><span class="chip is-${m.status}">${m.status === "upcoming" ? countdown(m) : live >= 0 ? "Day " + (live + 1) + " of " + trip.days.length : STATUS[m.status]}</span><b class="trip-title">${trip.title}</b>${paletteOf(trip) && swatch(paletteOf(trip))}<small>${trip.dates || plural(trip.days.length, "day")} · ${plural(trip.days.reduce((n, d) => n + d.stops.length, 0), "place")}</small></span></button>
    <button type="button" class="icon-btn trip-menu" data-act="menu" data-trip="${trip.id}" aria-label="Options for ${trip.title}">${icon("ellipsis")}</button></article>`;
  const group = (title, list) => list.length ? h`<section class="block"><h2>${title}</h2><div class="trip-grid">${list.map(card)}</div></section>` : "";
  const on = lead && lead.live >= 0, today = on && FW.dayRecord(lead.trip, lead.live);
  homeSign = todaySign();
  const left = lead ? lead.trip.checklist.filter(c => !c.done).length : 0;
  const tools = h`<button type="button" class="btn" data-act="import">${icon("file-up")} Import</button><button type="button" class="btn ${lead ? "" : "primary"}" data-act="new-trip">${icon("plus")} New journey</button>`;
  const pic = on && dayPhoto(today) || { url: lead ? tripCover(lead.trip) : "", category: "Sightseeing" }, at = on && inFocus(today);
  view.innerHTML = h`${!lead && heading("", "Journeys", "", tools)}
    ${lead && h`<section class="lead"><button type="button" class="lead-photo" ${at ? h`data-act="open-stop" data-trip="${lead.trip.id}" data-stop="${at.stop.id}" aria-label="${at.stop.name}"` : h`data-act="open-trip" data-trip="${lead.trip.id}" aria-label="Open ${lead.trip.title}"`}>${photo(pic.url, pic.category, { eager: true })}</button>
      <div class="lead-body"><span class="chip">${on ? "Day " + (lead.live + 1) + " of " + lead.trip.days.length : countdown(lead.m)}</span>
        ${on ? h`<h1>${lead.trip.days[lead.live].title}</h1><p>${lead.trip.title}, ${FW.formatDate(today.iso, { weekday: "long", day: "numeric", month: "long" })}</p>` : h`<h1>${lead.trip.title}</h1><p>${lead.trip.dates}</p>`}</div>
      <div class="lead-panel"><div class="moments">${on ? dayMoments(lead.trip, today, lead.live) : h`${lead.m.next && momentRows({ ...lead.m, dayIndex: -1 })}${left > 0 && h`<button type="button" class="moment" data-act="open-trip" data-trip="${lead.trip.id}" data-view="checklist"><span class="eyebrow">Before you go</span><b>${plural(left, "thing")} left on your checklist</b></button>`}`}</div>
        <div class="btn-row"><button type="button" class="btn primary" data-act="open-trip" data-trip="${lead.trip.id}" data-view="${on ? "today" : "edit"}">${on ? h`${icon("notebook-pen")} Open the log` : h`${icon("calendar-days")} Open plan`}</button><button type="button" class="btn" data-act="open-trip" data-trip="${lead.trip.id}" data-view="flip" aria-label="Read the book">${icon("book-open")} Read book</button></div></div></section>
      ${on && dayTiles(lead.trip, today)}`}
    ${group(lead ? "Also planned" : "Planned", rest.filter(x => x.m.status !== "complete"))}
    ${group("Past journeys", rest.filter(x => x.m.status === "complete"))}
    ${lead && h`<section class="block journeys-more"><h2>Start another journey</h2><div class="btn-row">${tools}</div></section>`}`.s;
  const strip = $(".strip", view), now = strip && $(".is-now", strip);
  if (now) strip.scrollLeft = now.offsetLeft - strip.offsetLeft - parseFloat(getComputedStyle(strip).paddingLeft);
}
/** Follows the clock: a new day, or the next stop, shows up without reopening the app. */
let homeSign = "", clockDay = -1, clockTrip = "";
const todaySign = () => state.trips.map(t => { const i = liveDay(t), r = i >= 0 && FW.dayRecord(t, i); return r ? [t.id, i, r.current && r.current.stop.id, r.next && r.next.stop.id, r.next && r.next.est] : [t.id, FW.tripMoments(t).daysUntil]; }).join("|");
function followClock() {
  const trip = activeTrip();
  setLight();
  if (document.hidden || !trip) return;
  if (state.activeView === "home" && todaySign() !== homeSign) return renderWhenIdle();
  if (!["today", "edit", "map"].includes(state.activeView)) return;
  const live = liveDay(trip), shown = state.activeView === "map" ? state.mapScope : state.activeDayIndex;
  // Someone looking at another day stays there. Someone on today's page moves on with the day.
  const moved = live >= 0 && live !== clockDay && shown === clockDay && !typing() && !openDialogs.length;
  if (moved) { returnToToday(); syncHistory(); savePosition(); }
  if (moved || state.activeView === "today") renderWhenIdle();
}
setInterval(followClock, 60000);
document.addEventListener("visibilitychange", followClock);
function renderWelcome(view) {
  view.innerHTML = h`<section class="welcome"><div><p class="eyebrow">The travel logbook</p><h1>Plan in pencil.<br><em>Live in ink.</em></h1>
    <p class="muted">Plan each day, then write down what really happened next to it. You come home with the whole trip in one logbook, and it works without a signal.</p>
    <div class="btn-row"><button type="button" class="btn primary" data-act="new-trip">${icon("plus")} Plan a journey</button><button type="button" class="btn" data-act="import">${icon("file-up")} Import an itinerary</button></div>
    <p class="small muted">${state.user ? h`Signed in as ${state.user.email}. ${sync.status === "syncing" ? "Looking for your saved journeys…" : "No saved journeys in this account yet."}` : h`Already have journeys? <button type="button" class="link" data-act="account">Sign in</button> to load them.`} Or <button type="button" class="link" data-act="sample">open a sample trip</button>.</p></div>
    <div class="thread welcome-thread" aria-hidden="true">${[["09:20", "Senso-ji", "Planned 09:00"], ["09:45", "", "Rain stopped just as we got there"], ["11:35", "Tsukiji market", "Planned 11:00"], ["12:10", "", "Tamagoyaki", "¥1,200"], ["14:30", "teamLab Planets", "", "", true]].map(([t, place, words, cost, later]) => h`<div class="row ${later ? "is-stop is-ahead" : place ? "is-stop is-logged" : cost ? "is-cost" : "is-note"}"><span class="${later ? "pencil" : "ink stamped"}">${t}</span>${place ? h`<i class="tick" aria-checked="${String(!later)}"><i>${icon("check")}</i></i>` : h`<i class="bead"></i>`}<span class="row-main">${place ? h`<b>${place}</b>${words && h`<small>${words}</small>`}` : h`<span class="ink">${words}</span>`}${cost && h`<b class="ink cost">${cost}</b>`}</span></div>`)}</div></section>`.s;
}
on({
  go: el => {
    const v = el.dataset.view, from = state.activeView, trip = activeTrip();
    // Going back and forth between Plan and Map keeps the day you are working on. Tapping the same tab again returns to today.
    const keep = ["edit", "map"].includes(v) && ["edit", "map"].includes(from) && v !== from && state.activeDayIndex >= 0;
    const carry = { mapScope: trip && liveDay(trip) >= 0 ? state.activeDayIndex : "all" };
    go({ activeView: v, flipDirection: "none", ...(!trip ? {} : keep ? carry : startingDay(trip, v)) });
  },
  "open-trip": el => { const v = el.dataset.view || "flip"; go({ activeTripId: el.dataset.trip, activeView: v, ...startingDay(findTrip(el.dataset.trip), v) }); },
  "pick-trip": el => go({ activeTripId: el.value, ...startingDay(findTrip(el.value), state.activeView) }),
  "open-stop": el => { if (el.dataset.trip) { state.activeTripId = el.dataset.trip; } openStop(el.dataset.stop); },
  sample: () => { const t = sampleTrip(); t.palette = nextPalette(); state.trips.unshift(t); saveState(); go({ activeTripId: t.id, activeView: "today", activeDayIndex: 0, bookPageIndex: 0 }); }
});

on({ "go-day": el => go({ activeView: "edit", activeDayIndex: Number(el.dataset.day) }) });

// ------------------------------------------------------------------ plan
const ISSUES = { order: "The next stop starts earlier than this one", late: "Too tight for the next stop" };
/** One of the buttons at the top of the Log and the Plan: a picture on a tile with one word under it. */
const tile = (act, ic, label, extra = "", title = label) => h`<button type="button" class="tile" data-act="${act}" ${raw(extra)} aria-label="${title}"><i>${icon(ic)}</i><span>${label}</span></button>`;
function planPage(trip, i) {
  const day = trip.days[i], rows = FW.daySchedule(day.stops), total = FW.dayTotals(day.stops), issues = rows.filter(r => r.issue).length, iso = FW.dayIso(trip, i);
  const cost = day.stops.reduce((n, s) => n + s.cost, 0), been = s => Boolean(s.arrived || s.visited);
  const leg = (r, next) => next && h`<button type="button" class="leg ${r.issue ? "is-bad" : ""}" data-act="leg" data-stop="${r.stop.id}">${icon(MODES[r.stop.transitModeToNext].icon)}<span>${r.leg ? h`${FW.formatDuration(r.leg.minutes)}${r.leg.km > 0 && h` · ${r.leg.km} km`} · ${r.leg.label}` : "Travel time unknown"}</span>${r.issue ? h`<em>${icon("triangle-alert")} ${r.issue === "late" ? "Arrive " + FW.formatDuration(-r.slack) + " late" : ISSUES[r.issue]}</em>` : r.slack >= 45 ? h`<small>${FW.formatDuration(r.slack)} free</small>` : ""}</button>`;
  const add = tile("add-stop", "plus", "Add", 'data-day="' + i + '"', "Add a place"), fix = tile("retime", "clock", "Fix times"), more = tile("day-menu", "ellipsis", "More", "", "Day options");
  const shorten = tile("optimize", "route", "Shorten", "", "Shorten the route"), way = h`<a class="tile" href="${FW.dayRouteUrl(day.stops)}" target="_blank" rel="noopener" aria-label="Day route in Google Maps"><i>${icon("navigation")}</i><span>Directions</span></a>`;
  const tiles = issues ? [fix, add, way, more] : rows.length > 1 ? [add, shorten, way, more] : [add, more];
  return h`${dayTabs(trip, i, "plan-day")}
    <section class="page-hero"><div><p class="kick">Day ${i + 1} of ${trip.days.length}${iso && ", " + FW.formatDate(iso, { weekday: "long", day: "numeric", month: "long" })}</p><h1>${day.title}</h1>${day.editorialNote && h`<p class="words">${day.editorialNote}</p>`}
      <p class="pills">${issues > 0 && h`<span class="pill">${icon("triangle-alert")} ${plural(issues, "place")} too tight</span>`}${weatherChip(trip, i)}${total.minutes > 0 && h`<span class="pill">${FW.formatDuration(total.minutes)} travelling</span>`}</p>
      <div class="tiles">${tiles}</div></div></section>
    <div class="page-sheet"><div class="plan"><section>
      <header class="log-head"><h2>${rows.length ? FW.formatTime(rows[0].start) + " to " + FW.formatTime(rows[rows.length - 1].end) : "A blank page"}</h2><p>${rows.length ? h`${plural(rows.length, "place")}${cost > 0 && ", " + money(trip, cost)}` : "No places yet"}</p></header>
      ${rows.length > 0 && h`<ol class="stops" id="stops">${rows.map((r, n) => h`<li data-id="${r.stop.id}"><article class="stop ${been(r.stop) ? "is-been" : ""}"><time><b>${FW.formatTime(r.start)}</b><span>${FW.formatDuration(r.stop.durationMin).replace(/(\d) /g, "$1\u00a0")}</span></time>
          <button type="button" class="stop-main" data-act="open-stop" data-stop="${r.stop.id}"><span class="stop-pic">${photo(stopPhoto(r.stop), r.stop.category)}<i class="nth">${been(r.stop) ? icon("check") : n + 1}</i></span><span><b>${r.stop.name}</b><small>${r.stop.category}${r.stop.cost > 0 && " · " + money(trip, r.stop.cost)}${!FW.hasCoords(r.stop) && h` · <i>not on the map</i>`}</small>${r.stop.notes && h`<span class="note">${r.stop.notes}</span>`}</span></button>
          <button type="button" class="icon-btn grip" data-grip data-act="stop-menu" data-stop="${r.stop.id}" aria-label="Options for ${r.stop.name}. Drag, or use the arrow keys, to move it">${icon("grip-vertical")}</button></article>${leg(r, rows[n + 1])}</li>`)}</ol>`}
      <button type="button" class="add-row ${rows.length ? "" : "is-first"}" data-act="add-stop" data-day="${i}"><i>${icon("plus")}</i><span>${rows.length ? "Add a place" : "Add the first place"}</span></button>
    </section><aside class="plan-map"><div id="map" class="map"></div></aside></div></div>`;
}
function renderPlan(view, trip) {
  const i = selectedDay();
  drawDay(view, planPage(trip, i).s);
  makeSortable($("#stops"), ids => {
    const d = activeTrip().days[i], old = d.stops, next = ids.map(id => old.find(s => s.id === id));
    if (next.every((s, n) => s === old[n])) return;
    undoable("Order changed", () => { next.forEach((s, n) => { if (old[old.indexOf(s) + 1] !== next[n + 1]) FW.clearLiveTransit(s); }); d.stops = next; });
  });
  if (matchMedia("(min-width: 1024px)").matches) mountMap($("#map"), trip, i);
}
/** Drag by the handle with mouse, touch or pen, or move with the arrow keys. */
function makeSortable(list, onDone) {
  if (!list) return;
  const ids = () => $$(":scope > li", list).map(li => li.dataset.id);
  list.addEventListener("keydown", e => {
    const grip = e.target.closest("[data-grip]");
    if (!grip || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const order = ids(), id = grip.closest("li").dataset.id, a = order.indexOf(id), b = a + (e.key === "ArrowUp" ? -1 : 1);
    if (b < 0 || b >= order.length) return;
    order.splice(b, 0, order.splice(a, 1)[0]);
    onDone(order);
    const again = $('#stops > li[data-id="' + CSS.escape(id) + '"] [data-grip]'); if (again) again.focus();
  });
  // One handle does both: a tap opens the options, a drag moves the place.
  list.addEventListener("pointerdown", e => {
    const grip = e.target.closest("[data-grip]");
    if (!grip || e.button) return;
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    const stop = () => { grip.removeEventListener("pointermove", wait); grip.removeEventListener("pointerup", stop); grip.removeEventListener("pointercancel", stop); };
    const wait = ev => { if (Math.abs(ev.clientY - e.clientY) > 5) { stop(); addEventListener("click", swallow, { capture: true, once: true }); lift(grip, e, ev); } };
    grip.addEventListener("pointermove", wait); grip.addEventListener("pointerup", stop); grip.addEventListener("pointercancel", stop);
  });
  const swallow = ev => { ev.preventDefault(); ev.stopPropagation(); };
  const lift = (grip, e, first) => {
    const li = grip.closest("li");
    let y = e.clientY, scroll = 0;
    const top = () => li.getBoundingClientRect().top - (Number(li.dataset.dy) || 0);
    let grab = y - top();
    list.classList.add("is-dragging"); li.classList.add("is-lifted");
    const slides = new Map(), slide = (el, change) => {
      const was = el.getBoundingClientRect().top;
      change();
      if (calmMotion()) return;
      const old = slides.get(el), now = el.getBoundingClientRect().top - (old ? old.x : 0);
      const s = old || Motion.spring(0, y => { el.style.transform = y ? "translateY(" + y.toFixed(1) + "px)" : ""; });
      const v = s.v; s.set(was - now); s.to(0, { velocity: v, response: .3 }); slides.set(el, s);
    };
    const place = () => {
      const center = y - grab + li.offsetHeight / 2;
      const prev = li.previousElementSibling, next = li.nextElementSibling;
      // Measured without the slide the others are making, so they do not swap back and forth.
      const mid = el => list.getBoundingClientRect().top + el.offsetTop - list.offsetTop + el.offsetHeight / 2;
      if (prev && center < mid(prev)) slide(prev, () => list.insertBefore(li, prev));
      else if (next && center > mid(next)) slide(next, () => list.insertBefore(next, li));
      const dy = y - grab - top();
      li.dataset.dy = dy; li.style.transform = "translateY(" + dy + "px)";
    };
    const tick = setInterval(() => { scroll = y < 130 ? -9 : y > innerHeight - 110 ? 9 : 0; if (scroll) { scrollBy({ top: scroll, behavior: "instant" }); place(); } }, 16);
    const speed = Motion.speedometer(), move = ev => { y = ev.clientY; speed.add(0, y, ev.timeStamp); place(); };
    const end = ev => {
      const dy = Number(li.dataset.dy) || 0, id = li.dataset.id, v = speed.read(ev.timeStamp).y;
      slides.forEach(s => s.stop());
      clearInterval(tick);
      grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", end); grip.removeEventListener("pointercancel", end);
      list.classList.remove("is-dragging"); li.classList.remove("is-lifted"); li.style.transform = ""; delete li.dataset.dy;
      setTimeout(() => removeEventListener("click", swallow, true)); // No click follows when the finger lets go elsewhere.
      onDone(ids()); thud();
      // The order is saved at once. The card then settles from where the finger left it.
      const landed = $('#stops > li[data-id="' + CSS.escape(id) + '"]');
      if (landed && dy && !calmMotion()) { const s = Motion.spring(dy, d => { landed.style.transform = d ? "translateY(" + d.toFixed(1) + "px)" : ""; }); s.set(dy); s.to(0, { velocity: v, damping: Math.abs(v) > 100 ? .8 : 1, response: .3 }); }
    };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", end); grip.addEventListener("pointercancel", end);
    move(first);
  };
}
on({
  "plan-day": el => turnDay(Number(el.dataset.day)),
  retime: () => { closeAllDialogs(); const d = activeTrip().days[selectedDay()]; undoable("Times updated from travel and stay lengths", () => { d.stops = FW.retimeDay(d.stops); }); },
  optimize: () => {
    closeAllDialogs();
    const d = activeTrip().days[selectedDay()], r = FW.optimizeOrder(d.stops);
    if (r.reason) return toast({ few: "Add at least four places first", location: "Every place needs a map location first. Edit the ones marked “not on the map”.", best: "This is already the shortest order" }[r.reason]);
    undoable("Saved about " + r.savedKm + " km. Check opening hours.", () => { d.stops = FW.retimeDay(r.order); });
  }
});

// ------------------------------------------------------------------ places
let placeFilter = { q: "", cat: "" };
function renderPlaces(view, trip) {
  const all = trip.days.flatMap((day, d) => day.stops.map(stop => ({ stop, day, d }))), cats = FW.CATEGORIES.filter(c => all.some(x => x.stop.category === c));
  if (!cats.includes(placeFilter.cat)) placeFilter.cat = "";
  view.innerHTML = h`${heading(plural(trip.days.flatMap(d => d.stops).length, "place"), "Places", "", h`<button type="button" class="btn primary" data-act="add-stop">${icon("plus")} Add a place</button>`)}
    <div class="filters"><label class="search">${icon("search")}<input type="search" data-input="filter-places" value="${placeFilter.q}" placeholder="Search places and notes" aria-label="Search places and notes"></label>
      ${cats.length > 1 && h`<div class="chips">${["", ...cats].map(c => h`<button type="button" class="chip-btn" data-act="filter-cat" data-cat="${c}" aria-pressed="${String(c === placeFilter.cat)}">${c || "All"}</button>`)}</div>`}</div>
    <div id="placeGrid"></div>`.s;
  drawPlaces();
}
function drawPlaces() {
  const trip = activeTrip(), q = placeFilter.q.trim().toLowerCase();
  const list = trip.days.flatMap((day, d) => day.stops.map(stop => ({ stop, day, d }))).filter(({ stop, day }) => (!placeFilter.cat || stop.category === placeFilter.cat) && (!q || [stop.name, stop.notes, stop.summary, day.title].join(" ").toLowerCase().includes(q)));
  $("#placeGrid").innerHTML = (list.length ? h`<div class="place-grid">${list.map(({ stop, d }) => h`<button type="button" class="place" data-act="open-stop" data-stop="${stop.id}">${photo(stopPhoto(stop), stop.category)}<span class="eyebrow">Day ${d + 1} · ${stop.time}</span><b>${stop.name}</b><small>${stop.notes || stop.summary}</small></button>`)}</div>`
    : h`<div class="empty">${icon("search")}<h2>${q ? "No results for “" + placeFilter.q.trim() + "”" : placeFilter.cat ? "No places match" : "No places yet"}</h2>${q && h`<p>Check the spelling, or search for a word from your notes.</p>`}</div>`).s;
}
on({
  "filter-places": el => { placeFilter.q = el.value; drawPlaces(); },
  "filter-cat": el => { placeFilter.cat = el.dataset.cat; renderPlaces($("#view"), activeTrip()); }
});

// ------------------------------------------------------------------ map
// One OKLCH lightness (.53) for all, so no day looks heavier than another. Written as hex because the maps read them too.
const DAY_COLORS = ["#ba3900", "#2c5fdd", "#008053", "#955e02", "#7549d2", "#c01a5e"];
let theMap = null, leafletLoading = null;
const loadLeaflet = () => typeof L !== "undefined" ? Promise.resolve() : leafletLoading || (leafletLoading = loadScript("vendor/leaflet.js").catch(e => { leafletLoading = null; throw e; }));
/** The places and lines to draw, the same for both maps. */
function mapData(trip, scope) {
  const stops = [], lines = [];
  let last = null;
  trip.days.forEach((day, d) => {
    if (scope !== "all" && d !== scope) return;
    const color = DAY_COLORS[d % DAY_COLORS.length], line = [];
    day.stops.forEach((stop, n) => {
      if (!FW.hasCoords(stop)) return;
      line.push([stop.lat, stop.lng]);
      stops.push({ stop, color, label: (scope === "all" ? d + 1 + "·" : "") + (n + 1), html: h`<b>${stop.name}</b><br>Day ${d + 1}, ${stop.time}<br><button type="button" class="link" data-act="open-stop" data-stop="${stop.id}">Details</button> · <a href="${FW.directionsUrl(null, stop, "transit")}" target="_blank" rel="noopener">Directions</a>`.s });
    });
    if (last && line.length) lines.push({ at: [last, line[0]], between: true });
    if (line.length > 1) lines.push({ at: line, color });
    if (line.length) last = line[line.length - 1];
  });
  return { stops, lines };
}
let newMapOff = false;
window.addEventListener("online", () => { newMapOff = false; });
async function mountMap(el, trip, scope) {
  const { stops, lines } = mapData(trip, scope);
  if (prefs.newMap && !newMapOff) {
    const giveUp = () => { newMapOff = true; if (theMap) theMap.remove(); theMap = null; dropGl(); el.innerHTML = ""; toast(navigator.onLine ? "The new map could not load, so this is the old one" : "The new map is not saved for offline, so this is the old one"); mountMap(el, trip, scope); };
    try {
      const routes = { type: "FeatureCollection", features: lines.map(l => ({ type: "Feature", properties: { between: !!l.between, color: l.color || "" }, geometry: { type: "LineString", coordinates: l.at.map(([lat, lng]) => [lng, lat]) } })) };
      const map = await glowWhile("map", mountGl(el, stops, routes, giveUp));
      if (map) theMap = map;
    } catch (e) { console.info("New map unavailable:", e && e.message); if (el.isConnected) giveUp(); }
    return;
  }
  try { await glowWhile("map", loadLeaflet()); } catch (e) { el.innerHTML = h`<p class="muted map-off">The map could not be loaded.</p>`.s; return; }
  if (!el.isConnected || el._leaflet_id) return;
  if (theMap) theMap.remove();
  const map = L.map(el, { zoomAnimation: !matchMedia("(prefers-reduced-motion: reduce)").matches }), pins = new Map();
  let dot = null;
  theMap = {
    remove: () => map.remove(),
    focus: stop => { map.setView([stop.lat, stop.lng], 16); if (pins.has(stop.id)) pins.get(stop.id).openPopup(); },
    here: (lat, lng) => { if (dot) dot.remove(); dot = L.circleMarker([lat, lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }).bindPopup("You are here").addTo(map); map.setView([lat, lng], 15); }
  };
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { attribution: "Tiles &copy; Esri", maxZoom: 19 }).addTo(map);
  for (const { stop: s, color, label, html } of stops) pins.set(s.id, L.marker([s.lat, s.lng], { title: s.name, alt: s.name, icon: L.divIcon({ className: "pin", iconSize: [30, 30], iconAnchor: [15, 15], html: '<i style="background:' + color + '">' + label + "</i>" }) }).bindPopup(html).on("popupopen popupclose", e => { const pin = e.target.getElement(); if (pin) pin.classList.toggle("is-open", e.type === "popupopen"); }).addTo(map));
  for (const l of lines) L.polyline(l.at, l.between ? { color: "#7b8379", weight: 2, dashArray: "4 6" } : { color: l.color, weight: 4, opacity: .85 }).addTo(map);
  if (stops.length > 1) map.fitBounds(stops.map(x => [x.stop.lat, x.stop.lng]), { paddingTopLeft: [56, 40], paddingBottomRight: [40, 40], maxZoom: 16 });
  else map.setView(stops.length ? [stops[0].stop.lat, stops[0].stop.lng] : [15, 115], stops.length ? 14 : 3);
}
function renderMap(view, trip) {
  const scope = state.mapScope === "all" || !trip.days[state.mapScope] ? "all" : Number(state.mapScope);
  const shown = trip.days.map((day, d) => ({ day, d })).filter(x => scope === "all" || x.d === scope), missing = shown.flatMap(x => x.day.stops).filter(s => !FW.hasCoords(s));
  view.innerHTML = h`${dayTabs(trip, scope, "map-day", true)}
    <div class="map-layout"><div class="map-wrap"><div id="map" class="map"></div><button type="button" class="btn small locate" data-act="locate-me">${icon("locate-fixed")} Where am I?</button><button type="button" class="btn small map-swap" data-act="map-swap">${icon("map")} ${prefs.newMap ? "Old map" : "Try the new map"}</button></div>
    <aside class="map-list">${missing.length > 0 && h`<div class="notice">${icon("map-pin-off")}<p><b>${plural(missing.length, "place")} not on the map.</b></p><button type="button" class="btn small" data-act="locate-missing">Find ${missing.length === 1 ? "it" : "them"}</button></div>`}
      ${shown.map(({ day, d }) => { const t = FW.dayTotals(day.stops); return h`<section><h2><i class="dot" style="background:${DAY_COLORS[d % DAY_COLORS.length]}"></i>Day ${d + 1}: ${day.title}</h2><p class="small muted">${plural(day.stops.length, "place")}${t.minutes > 0 && ` · ${FW.formatDuration(t.minutes)} travelling · ${t.km} km`}</p>
        <ol>${day.stops.map((s, n) => h`<li><button type="button" data-act="focus-pin" data-stop="${s.id}"><i class="num" style="background:${DAY_COLORS[d % DAY_COLORS.length]}">${n + 1}</i><span><b>${s.name}</b><small>${s.time}${!FW.hasCoords(s) && " · not on the map"}</small></span></button></li>`)}</ol>
        ${day.stops.length > 1 && h`<a class="btn small" href="${FW.dayRouteUrl(day.stops)}" target="_blank" rel="noopener">${icon("external-link")} Open in Google Maps</a>`}</section>`; })}</aside></div>`.s;
  revealTab(view);
  mountMap($("#map"), trip, scope);
}
/** Look up every place without coordinates. Trips can change meanwhile, so each stop is found again by id. */
async function locateMissing(tripId, progress = () => {}) {
  const todo = findTrip(tripId).days.flatMap(d => d.stops).filter(s => !FW.hasCoords(s)).map(s => ({ id: s.id, name: s.name }));
  let found = 0;
  for (const [i, x] of todo.entries()) {
    progress(i + 1, todo.length);
    const at = findStop(tripId, x.id), hit = at && await locate(x.name, at.trip, at.day), now = hit && findStop(tripId, x.id);
    if (now && now.stop.name === x.name) { now.stop.lat = hit.lat; now.stop.lng = hit.lng; found++; }
  }
  if (found) saveState();
  renderWhenIdle();
  return [found, todo.length];
}
on({
  "map-day": el => { const v = el.dataset.day; go({ mapScope: v === "all" ? "all" : Number(v), ...(v === "all" ? {} : { activeDayIndex: Number(v) }) }, { scroll: false, replace: true }); },
  "focus-pin": el => {
    const at = findStop(state.activeTripId, el.dataset.stop);
    if (!at || !theMap || !FW.hasCoords(at.stop)) return openStop(el.dataset.stop);
    theMap.focus(at.stop);
    if (innerWidth < 900) $("#map").scrollIntoView({ block: "center" });
  },
  "map-swap": () => { prefs.newMap = !prefs.newMap; newMapOff = false; savePrefs(); render(); if (!prefs.newMap) dropGl(); },
  "locate-me": () => {
    if (!navigator.geolocation) return toast("This device cannot share its location");
    navigator.geolocation.getCurrentPosition(p => {
      if (theMap) theMap.here(p.coords.latitude, p.coords.longitude);
    }, () => toast("Location is off. Allow it in your browser settings."), { enableHighAccuracy: true, timeout: 12000 });
  },
  "locate-missing": async el => {
    el.disabled = true;
    const [found, total] = await locateMissing(activeTrip().id, (i, n) => { el.textContent = i + " of " + n; });
    toast(found ? "Located " + found + " of " + total + ". Check the pins look right." : "None could be found. Edit a place to pin it yourself.");
  }
});

// ------------------------------------------------------------------ checklist
const PACKS = {
  "Documents": ["Passport valid for 6 more months", "Visa or entry form", "Travel insurance", "Copies of bookings", "Driving permit"],
  "Money & phone": ["eSIM or roaming plan", "Tell the bank you are travelling", "Some local cash", "Offline maps downloaded"],
  "Electronics": ["Phone charger", "Plug adapter", "Power bank (cabin bag)", "Headphones"],
  "Health": ["Prescription medicine", "Plasters and painkillers", "Toothbrush and toiletries", "Sunscreen"],
  "Clothes": ["Comfortable walking shoes", "Underwear and socks", "Sleepwear", "Day bag"],
  "Cold weather": ["Warm jacket", "Thermal layers", "Gloves, hat and scarf", "Lip balm and moisturiser"],
  "Hot weather": ["Light clothes", "Hat and sunglasses", "Swimwear", "Refillable bottle"],
  "Rain": ["Compact umbrella", "Light rain jacket"],
  "Before leaving": ["Check in online", "Empty the fridge", "Lock windows and doors", "Unplug appliances"]
};
function renderChecklist(view, trip) {
  const done = trip.checklist.filter(c => c.done).length, total = trip.checklist.length, cats = [...new Set(trip.checklist.map(c => c.category))];
  const last = store.get("last_check_cat") || cats[0] || "Packing";
  view.innerHTML = h`${heading("Before you go", "Checklist", total ? done + " of " + total + " done" : "", h`<button type="button" class="btn" data-act="packs">${icon("sparkles")} Suggestions</button>`)}
    ${total > 0 && h`<div class="bar" role="progressbar" aria-label="Checklist progress" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${total}"><i style="width:${total ? done / total * 100 : 0}%"></i></div>`}
    <form class="inline-form" data-submit="add-check"><input name="text" required maxlength="200" placeholder="Add something to pack, book or do" aria-label="New checklist item" autocomplete="off"><input name="category" list="checkCats" value="${last}" maxlength="40" aria-label="Group" required><datalist id="checkCats">${[...new Set([...cats, "Packing", "Bookings", "Transit", "Apps", ...Object.keys(PACKS)])].map(c => h`<option value="${c}">`)}</datalist><button class="btn primary">Add</button></form>
    ${total ? h`<div class="check-groups">${cats.map(cat => { const items = trip.checklist.filter(c => c.category === cat); return h`<section class="card"><h2>${cat} <small>${items.filter(c => c.done).length}/${items.length}</small></h2><ul class="checks">${items.map(c => h`<li><label><input type="checkbox" data-change="check" data-id="${c.id}" ${checked(c.done)}><span>${c.text}</span></label><button type="button" class="icon-btn" data-act="del-check" data-id="${c.id}" aria-label="Remove ${c.text}">${icon("x")}</button></li>`)}</ul></section>`; })}</div>`
      : h`<div class="empty">${icon("list-checks")}<h2>Nothing on the list yet</h2><p>Start with suggestions for documents, clothes and the weather at your destination.</p><button type="button" class="btn primary" data-act="packs">Show suggestions</button></div>`}`.s;
}
on({
  "add-check": form => {
    const d = formData(form), cat = d.category.trim() || "Packing";
    if (!d.text.trim()) return;
    activeTrip().checklist.push({ id: newId("c"), text: d.text.trim(), category: cat, done: false });
    store.set("last_check_cat", cat); saveState(); render(); $('.inline-form [name="text"]').focus();
  },
  check: el => { const c = activeTrip().checklist.find(x => x.id === el.dataset.id); if (c) { c.done = el.checked; saveState(); render(); const again = $('[data-change="check"][data-id="' + CSS.escape(c.id) + '"]'); if (again) again.focus({ preventScroll: true }); } },
  "del-check": el => { const t = activeTrip(); undoable("Item removed", () => { t.checklist = t.checklist.filter(c => c.id !== el.dataset.id); }); },
  packs: async () => {
    const trip = activeTrip(), have = new Set(trip.checklist.map(c => c.text.toLowerCase()));
    const spots = trip.days.map((d, i) => [d.stops.find(FW.hasCoords), FW.dayIso(trip, i)]).filter(x => x[0] && x[1]).slice(0, 14);
    const wx = (await Promise.race([Promise.all(spots.map(x => weatherFor(...x))), new Promise(r => setTimeout(r, 2500, []))])).filter(Boolean);
    const cold = wx.some(w => w.min <= 8), hot = wx.some(w => w.max >= 28), rain = wx.some(w => w.rain >= 45 || w.mm >= 4);
    const skip = c => wx.length && ((c === "Cold weather" && !cold) || (c === "Hot weather" && !hot) || (c === "Rain" && !rain));
    const why = wx.length ? "Expect " + Math.min(...wx.map(w => w.min)) + "° to " + Math.max(...wx.map(w => w.max)) + "°C" + (rain ? " with some rain" : "") + ", so weather items are ticked to match." : "";
    openDialog({ title: "Suggestions", eyebrow: "Checklist", body: h`${why && h`<p class="muted">${why}</p>`}<form data-submit="add-packs">${Object.entries(PACKS).map(([cat, items]) => { const fresh = items.filter(i => !have.has(i.toLowerCase())); return fresh.length ? h`<fieldset class="pack"><legend>${cat}</legend>${fresh.map(i => h`<label><input type="checkbox" name="item" value="${cat + "|" + i}" ${checked(!skip(cat))}> ${i}</label>`)}</fieldset>` : ""; })}<div class="btn-row end sticky"><button class="btn primary">Add ticked items</button></div></form>` });
  },
  "add-packs": form => {
    const items = new FormData(form).getAll("item"); closeDialog();
    if (items.length) undoable("Added " + plural(items.length, "item"), () => { items.forEach((v, i) => { const [category, text] = v.split("|"); activeTrip().checklist.push({ id: newId("c" + i), text, category, done: false }); }); });
  }
});

// ------------------------------------------------------------------ budget
function renderBudget(view, trip) {
  const b = FW.budgetSummary(trip), { balances, transfers } = FW.settleUp(trip), people = trip.collaborators.length, over = b.target && b.spent > b.target;
  const byDate = [...trip.expenses].sort((a, c) => (c.date || "").localeCompare(a.date || "")), dates = [...new Set(byDate.map(e => e.date || ""))];
  view.innerHTML = h`${heading(plural(trip.expenses.length, "expense"), "Budget", "", h`<button type="button" class="btn" data-act="csv">${icon("download")} Export</button><button type="button" class="btn primary" data-act="add-expense">${icon("plus")} Add expense</button>`)}
    <div class="cols"><div>
      <section class="card spend"><p class="eyebrow">Spent so far</p><p class="huge">${money(trip, b.spent)}</p><p class="muted" id="homeTotal"></p>
        ${b.target ? h`<div class="bar ${over ? "is-over" : ""}" role="img" aria-label="${Math.round(b.spent / b.target * 100)}% of budget used"><i style="width:${Math.min(100, b.spent / b.target * 100)}%"></i></div><p class="small">${over ? h`<strong>${money(trip, b.spent - b.target)} over</strong> your ${money(trip, b.target)} budget` : h`${money(trip, b.target - b.spent)} left of ${money(trip, b.target)}`} <button type="button" class="link" data-act="edit-trip">Change</button></p>` : h`<p class="small"><button type="button" class="link" data-act="edit-trip">Set a budget</button> to see what is left.</p>`}
        ${b.planned > 0 && h`<p class="small muted">Costs noted on places in your plan: ${money(trip, b.planned)}</p>`}</section>
      ${b.categories.length > 0 && h`<section class="card"><h2>Where it went</h2><ul class="cats">${b.categories.map(c => h`<li><span>${categoryIcon(c.name)} ${c.name}</span><b>${money(trip, c.amount)}</b><i style="--w:${Math.max(1, c.share * 100)}%" title="${c.name}: ${Math.round(c.share * 100)}%"></i></li>`)}</ul></section>`}
      ${people > 1 && trip.expenses.length > 0 && h`<section class="card"><h2>Settle up</h2>${transfers.length ? h`<ul class="settle">${transfers.map(t => h`<li><span><b>${t.from}</b> pays <b>${t.to}</b></span><b>${money(trip, t.amount)}</b></li>`)}</ul><button type="button" class="btn small" data-act="copy-settle">${icon("copy")} Copy as text</button>` : h`<p class="muted">Everyone is even.</p>`}
        <details><summary>Balances</summary><ul class="settle">${balances.map(x => h`<li><span>${x.name}</span><span>${x.amount > 0 ? "gets back " : x.amount < 0 ? "owes " : ""}${money(trip, Math.abs(x.amount))}</span></li>`)}</ul></details></section>`}</div>
    <section class="card"><h2>Expenses</h2>${dates.length ? dates.map(d => h`<h3 class="date-head">${d ? FW.formatDate(d, { weekday: "short", day: "numeric", month: "short" }) : "No date"}</h3><ul class="expenses">${byDate.filter(e => (e.date || "") === d).map(e => h`<li><button type="button" data-act="edit-expense" data-id="${e.id}"><span class="ex-icon">${categoryIcon(e.category)}</span><span class="grow"><b>${e.title}</b><small>${e.paidBy} paid${e.splitWith && e.splitWith.length ? " for " + e.splitWith.join(", ") : people > 1 ? " for everyone" : ""}${e.originalCurrency ? " · " + FW.formatMoney(e.originalAmount, e.originalCurrency) : ""}</small></span><b>${money(trip, e.amount)}</b></button></li>`)}</ul>`)
      : h`<div class="empty flat">${icon("receipt")}<h2>No expenses yet</h2><p>Log what you spend in any currency, and split it between travellers.</p></div>`}</section></div>`.s;
  if (b.spent && prefs.homeCurrency !== trip.currency) exchangeRate(trip.currency, prefs.homeCurrency).then(r => { const el = $("#homeTotal"); if (r && el) el.textContent = "About " + FW.formatMoney(b.spent * r.rate, prefs.homeCurrency); });
}
on({
  csv: () => { const t = activeTrip(); if (!t.expenses.length) return toast("There are no expenses to export yet"); download(fileSlug(t) + "-expenses.csv", FW.toCsv(t), "text/csv"); },
  "copy-settle": async () => { const t = activeTrip(); const ok = await copyText(t.title + "\n" + FW.settleUp(t).transfers.map(x => x.from + " pays " + x.to + " " + money(t, x.amount)).join("\n")); toast(ok ? "Copied" : "Copying is blocked in this browser"); }
});
