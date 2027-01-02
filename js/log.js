/* The Log: each day's plan with what really happened written next to it, by tap, typing, voice or camera. */
"use strict";

const logPhotoDb = idb("flipwander-log-photos", 1, ["photos"]);
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
let logDraft = "", logAsNote = false, freshInk = "", listening = null;

const mapsLink = (stop, text = "Directions", cls = "btn") => h`<a class="${cls}" href="${FW.directionsUrl(null, stop, "transit")}" target="_blank" rel="noopener">${icon("navigation")} ${text}</a>`;
const logDay = trip => Math.max(0, state.activeDayIndex);
const howLate = min => FW.formatDuration(min) + " behind plan";

// ------------------------------------------------------------------ screen
function renderToday(view, trip) {
  const now = new Date(), m = { ...FW.tripMoments(trip, now), trip };
  if (m.status === "unscheduled") {
    view.innerHTML = h`${heading("Log", trip.title)}<section class="empty">${icon("calendar-days")}<h2>When do you leave?</h2><p>Set a start date. The log then counts down, and on the road it shows what comes next.</p><button type="button" class="btn primary" data-act="edit-trip">Set the dates</button></section>`.s;
    return;
  }
  if (m.status === "upcoming") return renderCountdown(view, trip, m);
  view.innerHTML = logPage(trip, Math.min(logDay(trip), trip.days.length - 1)).s;
  revealTab(view);
  freshInk = "";
  showLogHint();
}
/** One day of the log, as it would look when opened. */
function logPage(trip, i) {
  const now = new Date(), day = trip.days[i], r = FW.dayRecord(trip, i, now), writable = r.isToday || r.isPast, over = FW.logDayIndex(trip, now) < 0;
  const tickets = trip.travelWallet.filter(w => w.dayId === day.id || (!w.dayId && w.date === r.iso));
  return h`${dayTabs(trip, i, "log-day")}
    ${logHero(trip, r, i, over)}
    <div class="page-sheet">${over && i === 0 ? tripTotals(trip) : ""}
      <header class="log-head">${r.isToday ? h`<h1>${day.title}</h1>` : h`<h2>${r.isPast ? "What happened" : "The plan"}</h2>`}<p>${r.isToday ? "Day " + (i + 1) + " of " + trip.days.length : plural(r.rows.length, "place")}</p></header>
      <div class="cols wide-left"><div>
        <section class="thread" aria-label="Log of day ${i + 1}">
          ${r.isToday && !r.timeline.some(x => x.kind !== "stop" || x.arrived !== null) && h`<p class="thread-tip">Type anything below: <b class="ink">ramen 1200</b> adds an expense, <b class="ink">arrived</b> ticks off the place, the rest is a note.</p>`}${r.timeline.length ? h`<ol>${logRows(trip, r, writable)}${r.isToday && h`<li class="row add-line"><span></span><i class="tick"><i>${icon("plus")}</i></i><button type="button" class="row-main" data-act="add-stop" data-day="${i}">Add a place</button></li>`}</ol>` : h`<p class="thread-tip">Nothing planned${writable ? ". Write the first line below." : " yet."}</p>`}
          <div class="thread-foot"><p><b>${r.reached} of ${plural(r.rows.length, "place")}</b> <span>${money(trip, r.spent)} spent</span></p>${writable && h`<button type="button" class="icon-btn" data-act="log-share" aria-label="Share this page">${icon("share-2")}</button>`}</div></section>
        ${writable && composer(trip, r)}</div>
      <aside>${tickets.length > 0 && h`<section class="card"><h2>Tickets for this day</h2>${tickets.map(ticketButton)}</section>`}
</aside></div></div>`;
}
const ticketButton = w => h`<button type="button" class="ticket" data-act="wallet" data-item="${w.id}"><small>${w.type}</small><b>${w.title}</b>${w.reference && h`<code>${w.reference}</code>`}</button>`;
function tripTotals(trip) {
  const stops = trip.days.flatMap(d => d.stops), reached = stops.filter(s => s.arrived || s.visited).length, km = Math.round(trip.days.reduce((n, d) => n + FW.dayTotals(d.stops).km, 0));
  const photos = trip.log.filter(e => e.photoId).length, notes = trip.log.length - photos;
  return h`<section class="recap"><h1>${trip.title}</h1><div class="stats"><div><b>${reached ? reached + " of " + stops.length : stops.length}</b><span>${reached ? "places reached" : "places"}</span></div><div><b>${km.toLocaleString("en-US")}</b><span>km on day routes</span></div><div><b>${money(trip, FW.budgetSummary(trip).spent)}</b><span>spent</span></div><div><b>${notes + photos}</b><span>notes and photos</span></div></div>
    <div class="btn-row"><button type="button" class="btn primary" data-act="go" data-view="flip">${icon("book-open")} Read it as a book</button><button type="button" class="btn" data-act="duplicate-trip">${icon("copy")} Reuse this plan</button></div></section>`;
}
/** How to get to the next place, in a few words. */
function nextWords(r) {
  const { current, next } = r, from = current || (r.last && r.last.left !== null ? r.last : r.rows[r.rows.indexOf(next) - 1]), leg = from ? FW.estimateLeg(from.stop, next.stop) : null;
  const leaveAt = leg ? next.start - leg.minutes : null, eta = next.est !== null && next.est - next.start >= 5 ? next.est : null;
  const way = leg && FW.formatDuration(leg.minutes) + ({ walk: " on foot", drive: " by car" }[leg.mode] || " by transit");
  return h`${eta !== null && h`<strong>About ${FW.formatTime(eta)} at this pace.</strong> `}${eta === null && leaveAt !== null && leaveAt > r.minute && "Leave by " + FW.formatTime(leaveAt) + ", "}${way}`;
}
/** The top of the page says one thing: where you are, where you go next, or which day this is. Below it one solid button, always the right one, and three quiet ones. */
function logHero(trip, r, i, over) {
  const { current, next } = r, at = r.isToday && (current || next), day = trip.days[i], date = FW.formatDate(r.iso, { weekday: "long", day: "numeric", month: "long" });
  const stop = s => 'data-stop="' + escapeHtml(s.id) + '"', way = s => h`<a class="tile" href="${FW.directionsUrl(null, s, "transit")}" target="_blank" rel="noopener" aria-label="Directions to ${s.name}"><i>${icon("navigation")}</i><span>Directions</span></a>`;
  const shot = h`<label class="tile"><i>${icon("camera")}</i><span>Photo</span><input type="file" accept="image/*" multiple data-change="log-photo" aria-label="Add photos"></label>`, cost = tile("add-expense", "wallet", "Expense", "", "Add expense"), share = tile("log-share", "share-2", "Share", "", "Share this page"), wallet = tile("wallet", "ticket", "Wallet"), add = tile("add-stop", "plus", "Add place", 'data-day="' + i + '"');
  const settle = over && FW.settleUp(trip).transfers.length > 0 && tile("go", "scale", "Settle", 'data-view="budget"', "Settle the costs"), more = tile("log-more", "ellipsis", "More", "", "More for this day");
  const tiles = at && current ? [tile("log-left", "log-out", "Leaving", stop(current.stop), "Leaving now"), next ? way(next.stop) : shot, cost, more]
    : at ? [tile("log-arrive", "check", "Arrived", stop(next.stop)), way(next.stop), cost, more]
      : r.isToday ? [shot, cost, share, wallet] : r.isPast ? [share, shot, settle || wallet, add] : [add, wallet, share];
  const tomorrow = trip.days[i + 1], first = tomorrow && FW.daySchedule(tomorrow.stops)[0];
  const big = at ? h`<h2><button type="button" data-act="open-stop" ${raw(stop(at.stop))}>${at.stop.name}</button></h2>` : r.isToday ? h`<h2>${r.rows.length ? "That was the plan for today" : "A free day"}</h2>` : h`<h1>${day.title}</h1>`;
  const words = at ? current ? next && h`Then <b>${next.stop.name}</b>, ${FW.formatTime(next.start)}. ${nextWords(r)}` : nextWords(r) : r.isToday ? first ? h`Tomorrow starts at ${FW.formatTime(first.start)}: ${first.stop.name}` : "Write down how it went while you still remember." : date;
  const late = r.isToday && r.behind >= 10, move = late && FW.catchUpTimes(r).length > 0;
  const code = at ? trip.travelWallet.filter(w => w.stopId === at.stop.id).map(ticketButton) : "";
  return h`<section class="page-hero"><div><p class="kick">${at ? current ? "Here since " + FW.formatTime(current.arrived) : "Next, planned at " + FW.formatTime(next.start) : r.isToday ? date : "Day " + (i + 1) + " of " + trip.days.length}</p>${big}<p class="words">${words}</p>
    <p class="pills">${move ? h`<button type="button" class="pill" data-act="log-catch-up">${icon("clock")} ${howLate(r.behind)}. Move the rest</button>` : late ? h`<span class="pill">${howLate(r.behind)}</span>` : r.isToday && r.last && next && next.est !== null && h`<span class="pill">On time</span>`}${weatherChip(trip, i)}</p>
    <div class="tiles">${tiles}</div>${code}</div></section>`;
}
/** "Maya" for Maya Putri, unless another traveller is called Maya too. */
const shortName = (trip, name) => { const first = name.trim().split(/\s+/)[0]; return trip.collaborators.filter(c => c.trim().split(/\s+/)[0] === first).length === 1 ? first : name; };
function logRows(trip, r, writable) {
  const live = r.isToday && (r.current || r.next);
  let nowShown = !r.isToday;
  return r.timeline.flatMap(x => {
    const line = [], t = x.at === null ? "" : FW.formatTime(x.at);
    if (!nowShown && x.at !== null && x.at > r.minute) { nowShown = true; line.push(h`<li class="row now-line"><time>${FW.formatTime(r.minute)}</time><i class="bead"></i><span></span></li>`); }
    if (x.kind === "note") {
      const e = x.entry;
      line.push(h`<li class="row is-note ${freshInk === e.id ? "is-fresh" : ""}"><time class="ink">${t}</time><i class="bead"></i><button type="button" class="row-main" data-act="log-edit" data-id="${e.id}">${e.photoId && h`<span class="log-photo"><img data-log-photo="${e.photoId}" alt="${e.text || "Photo taken at " + t}"></span>`}${e.text && h`<span class="ink">${e.text}</span>`}</button></li>`);
    } else if (x.kind === "expense") {
      const e = x.expense;
      line.push(h`<li class="row is-cost ${freshInk === e.id ? "is-fresh" : ""}"><time class="ink">${t}</time><i class="bead"></i><button type="button" class="row-main" data-act="edit-expense" data-id="${e.id}"><span class="ink">${e.title}</span>${trip.collaborators.length > 1 && h`<small>${shortName(trip, e.paidBy)} paid</small>`}<b class="ink cost">${money(trip, e.amount)}</b></button></li>`);
    } else {
      const s = x.stop, logged = x.arrived !== null, been = logged || Boolean(s.visited), now = live && live.stop === s;
      const time = logged && writable ? h`<button type="button" class="ink stamped" data-act="log-times" data-stop="${s.id}" aria-label="Arrived ${FW.formatTime(x.arrived)}${x.left !== null && ", left " + FW.formatTime(x.left)}. Change the times of ${s.name}">${FW.formatTime(x.arrived)}${x.left !== null && h`<small>to ${FW.formatTime(x.left)}</small>`}</button>`
        : h`<time class="pencil">${FW.formatTime(x.start)}${!been && x.est !== null && x.est - x.start >= 5 && h`<small class="due">~${FW.formatTime(x.est)}</small>`}</time>`;
      const words = h`${x.skipped && !s.visited ? h`<small>Not logged</small>` : logged && Math.abs(x.arrived - x.start) >= 5 ? h`<small class="planned">Planned ${FW.formatTime(x.start)}</small>` : ""}${s.notes && !been && h`<small class="clip">${s.notes}</small>`}`;
      line.push(h`<li class="row is-stop ${been ? "is-logged" : x.skipped ? "is-skipped" : "is-ahead"} ${now ? "is-live" : ""} ${freshInk === s.id ? "is-fresh" : ""}">${time}
        ${writable ? h`<button type="button" class="tick" role="checkbox" aria-checked="${String(been)}" data-act="${been ? "log-untick" : "log-arrive"}" data-stop="${s.id}" aria-label="Arrived at ${s.name}"><i>${icon("check")}</i></button>` : h`<i class="tick" aria-checked="false"><i></i></i>`}
        <button type="button" class="row-main" data-act="open-stop" data-stop="${s.id}"><b>${s.name}</b>${words}${stopPhoto(s) && photo(stopPhoto(s), s.category)}</button></li>`);
    }
    return line;
  });
}
function composer(trip, r) {
  return h`<form class="writer" data-submit="log-line"><div id="logHint" class="log-hint" aria-live="polite"></div>
    <div class="writer-row"><label class="icon-btn" title="Add photos">${icon("camera")}<input type="file" accept="image/*" multiple data-change="log-photo" aria-label="Add photos"></label>
      <input id="logLine" name="line" autocomplete="off" enterkeyhint="done" maxlength="600" data-input="log-type" value="${logDraft}" placeholder="${r.isToday ? "ramen 1200" : "14:30 ramen 1200"}" aria-label="Write in the log">
      ${Speech && h`<button type="button" class="icon-btn mic" data-act="log-voice" aria-label="Speak instead of typing" title="Speak">${icon("mic")}</button>`}<button class="icon-btn send" aria-label="Write it in the log">${icon("arrow-up")}</button></div></form>`;
}
function renderCountdown(view, trip, m) {
  const places = trip.days.flatMap(d => d.stops), todo = trip.checklist.filter(c => !c.done), unpinned = places.filter(s => !FW.hasCoords(s)), blank = trip.days.map((d, i) => d.stops.length ? 0 : i + 1).filter(Boolean);
  const clash = trip.days.map((d, i) => FW.daySchedule(d.stops).some(r => r.issue) ? i + 1 : 0).filter(Boolean), pack = offlineMeta(trip.id);
  const task = (ok, title, text, act, extra = "") => h`<li class="${ok ? "is-ok" : ""}">${icon(ok ? "circle-check" : "circle")}<div><b>${title}</b><small>${text}</small></div>${!ok && h`<button type="button" class="btn small" data-act="${act}" ${raw(extra)}>Open</button>`}</li>`;
  view.innerHTML = h`${heading(trip.dates, trip.title)}
    <div class="cols"><section class="count-card"><div class="count"><b>${m.daysUntil}</b><span>${m.daysUntil === 1 ? "day" : "days"} to go</span></div>${m.next && h`<div class="moments">${momentRows({ ...m, current: null })}</div>`}${weatherChip(trip, 0)}<p>Your log opens on the first day. Tap Arrived at each place, and write down what you spend and see.</p></section>
    <section class="card"><h2>Ready to go?</h2><ul class="tasks">
      ${task(!todo.length, "Checklist", todo.length ? plural(todo.length, "thing") + " left: " + todo.slice(0, 2).map(c => c.text).join(", ") : "Everything is ticked off", "go", 'data-view="checklist"')}
      ${task(!blank.length, "Every day has a plan", blank.length ? "Nothing planned for day " + blank.slice(0, 5).join(", ") : plural(places.length, "place") + " planned", "go-day", 'data-day="' + (blank[0] - 1) + '"')}
      ${task(!clash.length, "Timing works", clash.length ? "Clashes on day " + clash.slice(0, 5).join(", ") : "No clashes found", "go-day", 'data-day="' + (clash[0] - 1) + '"')}
      ${task(!unpinned.length, "Places are on the map", unpinned.length ? unpinned.slice(0, 2).map(s => s.name).join(", ") + (unpinned.length > 2 ? " and " + (unpinned.length - 2) + " more" : "") + " not located" : "All located", "go", 'data-view="map"')}
      ${task(trip.travelWallet.length > 0, "Tickets and bookings", trip.travelWallet.length ? plural(trip.travelWallet.length, "item") + " in your wallet" : "Keep booking codes and tickets in your wallet", "wallet")}
      ${task(Boolean(pack), "Saved for offline", pack ? "Saved " + new Date(pack.savedAt).toLocaleDateString() : "Save the photos before you lose signal", "offline-pack")}</ul></section></div>`.s;
}

// ------------------------------------------------------------------ writing
const currentRecord = () => { const trip = activeTrip(), i = Math.min(logDay(trip), trip.days.length - 1); return { trip, i, r: FW.dayRecord(trip, i) }; };
/** The time for a new line: now, or just after the last thing written when an earlier day is filled in. */
function lineMinute(r) {
  if (r.isToday) return r.minute;
  const at = r.timeline.filter(x => x.at !== null && (x.kind !== "stop" || x.arrived !== null)).map(x => x.left ?? x.at);
  return Math.min(1679, at.length ? Math.max(...at) : r.rows.length ? r.rows[0].start : 720);
}
function readDraft() {
  const { trip, i, r } = currentRecord(), p = FW.parseLogLine(logDraft, trip, r);
  return { trip, i, r, p: logAsNote && p.kind !== "note" ? { kind: "note", text: logDraft.trim(), minutes: null } : p };
}
function showLogHint() {
  const el = $("#logHint");
  if (!el) return;
  if (!logDraft.trim()) { el.innerHTML = ""; el.dataset.icon = ""; return; }
  const { trip, r, p } = readDraft(), t = FW.formatTime(p.minutes ?? (p.kind === "arrive" && r.isPast ? p.row.start : lineMinute(r)));
  const text = p.kind === "expense" ? h`<b>${FW.formatMoney(p.amount, p.currency, p.currency === trip.currency ? trip.currencySymbol : "")}</b> ${p.title}, ${p.category}${trip.collaborators.length > 1 && ", " + p.paidBy + " paid"}`
    : p.kind === "arrive" ? h`<b>Arrived</b> at ${p.row.stop.name}` : p.kind === "leave" ? h`<b>Left</b> ${p.row.stop.name}` : h`<b>Note</b>`;
  const ic = { expense: "wallet", arrive: "circle-check", leave: "log-out", note: "pencil" }[p.kind];
  swapIcon(el, ic, () => { el.innerHTML = h`<span>${icon(ic)}<span>${text}, ${t}</span></span>${p.kind !== "note" ? h`<button type="button" class="link" data-act="log-as-note">Keep as a note</button>` : ""}`.s; });
}
const finishLine = () => { logDraft = ""; logAsNote = false; if (listening) listening.stop(); if (document.activeElement) document.activeElement.blur(); };
function stamp(stopId, field, minutes, message) {
  const { r } = currentRecord();
  finishLine(); freshInk = stopId;
  undoable(message, () => {
    const s = findStop(state.activeTripId, stopId).stop;
    s[field] = FW.stampAt(r.iso, minutes);
    if (field === "arrived") {
      s.visited = true; delete s.left;
      // Arriving somewhere means you have left the place before.
      if (r.current && r.current.stop.id !== stopId && minutes >= r.current.arrived) {
        const leg = FW.estimateLeg(r.current.stop, s), guess = Math.max(r.current.arrived, minutes - (leg ? leg.minutes : 0));
        findStop(state.activeTripId, r.current.stop.id).stop.left = FW.stampAt(r.iso, guess);
      }
    }
  });
}
on({
  "log-day": el => turnDay(Number(el.dataset.day)),
  "log-type": el => { logDraft = el.value; if (!logDraft.trim()) logAsNote = false; showLogHint(); },
  "log-as-note": () => { logAsNote = true; showLogHint(); $("#logLine").focus(); },
  "log-arrive": el => {
    const { r } = currentRecord(), row = r.rows.find(x => x.stop.id === el.dataset.stop), at = r.isToday ? r.minute : row.start;
    thud(); stamp(row.stop.id, "arrived", at, r.isToday ? "Arrived at " + FW.formatTime(at) : "Logged as planned. Tap the time to change it.");
  },
  "log-left": el => { const { r } = currentRecord(); stamp(el.dataset.stop, "left", r.minute, "Left at " + FW.formatTime(r.minute)); },
  "log-catch-up": () => {
    const { r } = currentRecord(), moves = FW.catchUpTimes(r);
    undoable("Moved " + plural(moves.length, "place") + " to later", () => moves.forEach(x => { findStop(state.activeTripId, x.id).stop.time = x.time; }));
  },
  "log-line": async () => {
    if (!logDraft.trim()) return $("#logLine").focus();
    const { trip, i, r, p } = readDraft(), minutes = p.minutes ?? (p.kind === "arrive" && r.isPast ? p.row.start : lineMinute(r));
    if (p.kind === "arrive") return stamp(p.row.stop.id, "arrived", minutes, "Arrived at " + FW.formatTime(minutes));
    if (p.kind === "leave") return stamp(p.row.stop.id, "left", Math.max(minutes, p.row.arrived), "Left at " + FW.formatTime(minutes));
    const line = logDraft.trim(); let expense = null;
    if (p.kind === "expense") {
      finishLine();
      expense = { id: newId("e"), title: p.title.slice(0, 120), category: p.category, date: r.iso, time: FW.formatTime(minutes), paidBy: p.paidBy, amount: FW.roundMoney(p.amount, trip.currency) };
      if (p.currency !== trip.currency) {
        const rate = await exchangeRate(p.currency, trip.currency);
        if (rate) Object.assign(expense, { amount: FW.roundMoney(p.amount * rate.rate, trip.currency), originalAmount: p.amount, originalCurrency: p.currency });
        else expense = null;
      }
    }
    finishLine();
    const id = expense ? expense.id : newId("log");
    freshInk = id;
    undoable(expense ? "Added " + money(trip, expense.amount) : p.kind === "expense" ? "No exchange rate offline, so this was kept as a note" : "Written down", () => {
      const t = findTrip(trip.id); if (!t) return false;
      if (expense) t.expenses.unshift(expense); else t.log.push({ id, at: FW.stampAt(r.iso, minutes), text: p.kind === "note" ? p.text : line });
    });
  },
  "log-more": () => {
    const trip = activeTrip(), i = Math.min(logDay(trip), trip.days.length - 1), findable = navigator.geolocation && trip.days[i].stops.filter(FW.hasCoords).length > 1;
    openDialog({ title: "Day " + (i + 1), eyebrow: trip.days[i].title, size: "sm", cls: "menu", body: h`${menuItem("log-share", "share-2", "Share this page")}${menuItem("wallet", "ticket", "Wallet")}${findable && menuItem("log-locate", "locate-fixed", "Find where I am")}${menuItem("add-stop", "plus", "Add a place", 'data-day="' + i + '"')}` });
  },
  "log-locate": el => {
    closeAllDialogs();
    el.disabled = true;
    navigator.geolocation.getCurrentPosition(pos => {
      el.disabled = false;
      const { r } = currentRecord(), here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const near = r.rows.filter(x => FW.hasCoords(x.stop)).map(row => ({ row, km: FW.haversineKm(here, row.stop) })).sort((a, b) => a.km - b.km)[0];
      if (!near) return;
      if (near.km > .5) return toast("The closest stop is " + near.row.stop.name + ", " + near.km.toFixed(1) + " km away");
      if (near.row.arrived !== null) return toast("You are at " + near.row.stop.name + ", already logged at " + FW.formatTime(near.row.arrived));
      stamp(near.row.stop.id, "arrived", r.minute, "Arrived at " + near.row.stop.name);
    }, e => { el.disabled = false; toast(e.code === 1 ? "Allow location access in your browser to use this" : "Your position could not be found"); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  },
  "log-voice": el => {
    if (listening) return listening.stop();
    const rec = listening = new Speech(), before = logDraft.trim();
    rec.lang = navigator.language || "en-US"; rec.interimResults = true;
    rec.onresult = e => { const input = $("#logLine"); logDraft = (before + " " + [...e.results].map(x => x[0].transcript).join("")).trim(); if (input) input.value = logDraft; showLogHint(); };
    rec.onerror = e => { if (!["aborted", "no-speech"].includes(e.error)) toast(e.error === "not-allowed" ? "Allow the microphone in your browser to speak" : "Voice needs a connection. You can type instead."); };
    rec.onend = () => { listening = null; $$(".mic").forEach(b => { b.classList.remove("is-on"); b.setAttribute("aria-label", "Speak instead of typing"); }); };
    el.classList.add("is-on"); el.setAttribute("aria-label", "Stop listening");
    rec.start();
  },
  "log-times": el => {
    const at = findStop(state.activeTripId, el.dataset.stop), s = at.stop;
    openDialog({ title: s.name, size: "sm", guard: true, body: h`<form class="form" data-submit="save-times" data-stop="${s.id}"><div class="grid2">${field("Arrived", h`<input type="time" name="arrived" required value="${s.arrived.slice(11)}">`)}${field("Left", h`<input type="time" name="left" value="${s.left ? s.left.slice(11) : ""}">`)}</div>
      <div class="btn-row end"><button type="button" class="btn danger-text" data-act="clear-times" data-stop="${s.id}">Remove from log</button><button class="btn primary">Save</button></div></form>` });
  },
  "save-times": form => {
    const v = formData(form), at = findStop(state.activeTripId, form.dataset.stop), iso = FW.dayIso(at.trip, at.dayIndex), planned = FW.daySchedule(at.day.stops)[at.index].start;
    let a = FW.parseTime(v.arrived), l = v.left ? FW.parseTime(v.left) : null;
    if (a < 240 && planned >= 720) a += 1440;
    if (l !== null && l < a) l += 1440;
    closeDialog();
    undoable("Times saved", () => { const s = findStop(state.activeTripId, form.dataset.stop).stop; s.arrived = FW.stampAt(iso, a); if (l === null) delete s.left; else s.left = FW.stampAt(iso, l); });
  },
  "clear-times": el => { closeDialog(); actions["log-untick"](el); },
  "log-untick": el => { iconOut($("svg", el)); undoable("Removed from the log", () => { const s = findStop(state.activeTripId, el.dataset.stop).stop; delete s.arrived; delete s.left; delete s.visited; }); },
  "log-edit": el => {
    const e = activeTrip().log.find(x => x.id === el.dataset.id);
    const d = openDialog({ title: e.photoId ? "Photo" : "Note", size: e.photoId ? "md" : "sm", guard: true, body: h`<form class="form" data-submit="save-log" data-id="${e.id}">${e.photoId && h`<span class="log-photo is-large"><img data-log-photo="${e.photoId}" alt="${e.text}"></span><p class="small muted">Log photos are kept on this device. Save the ones you love to your photo library too.</p>`}
      ${field(e.photoId ? "Caption" : "Text", h`<textarea name="text" rows="3" ${raw(e.photoId ? "" : "required")}>${e.text}</textarea>`)}${field("Time", h`<input type="time" name="time" required value="${e.at.slice(11)}">`)}
      <div class="btn-row end"><button type="button" class="btn danger-text" data-act="delete-log" data-id="${e.id}">Delete</button><button class="btn primary">Save</button></div></form>` });
    fillLogPhotos(d.el);
  },
  "save-log": form => {
    const v = formData(form), id = form.dataset.id, { r } = currentRecord(), m = FW.parseTime(v.time);
    closeDialog();
    undoable("Saved", () => { const e = activeTrip().log.find(x => x.id === id); e.text = v.text.trim(); e.at = FW.stampAt(r.iso, m < 240 ? m + 1440 : m); });
  },
  "delete-log": el => { closeDialog(); undoable("Deleted from the log", () => { const t = activeTrip(); t.log = t.log.filter(e => e.id !== el.dataset.id); }); }
});
// Keep the keyboard open while the buttons next to the line are used, so they do not move away from under the finger.
document.addEventListener("pointerdown", e => { if (e.target.closest(".writer .send, .writer .mic, .log-hint")) e.preventDefault(); });

// ------------------------------------------------------------------ photos: full pictures stay on this device
const logPhotoUrls = new Map();
async function shrinkFile(file, max = 1600) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("This photo could not be read")), "image/jpeg", .82));
}
async function logPhotoUrl(id) {
  if (!logPhotoUrls.has(id)) { const p = await logPhotoDb.get(id).catch(() => null); if (!p) return ""; if (!logPhotoUrls.has(id)) logPhotoUrls.set(id, URL.createObjectURL(p.blob)); }
  return logPhotoUrls.get(id);
}
function fillLogPhotos(root) {
  $$("img[data-log-photo]", root).forEach(async img => {
    const ready = logPhotoUrls.get(img.dataset.logPhoto);
    if (ready) { if (img.getAttribute("src") !== ready) img.src = ready; return; }
    const url = await logPhotoUrl(img.dataset.logPhoto);
    if (url) img.src = url; else img.parentElement.innerHTML = h`<small>This photo is on the device that took it</small>`.s;
  });
}
on({
  "log-photo": async el => {
    const files = [...el.files].slice(0, 20), { trip, r } = currentRecord(), caption = logDraft.trim(), entries = [];
    if (!files.length) return;
    toast(files.length > 1 ? "Adding " + files.length + " photos…" : "Adding the photo…");
    let failed = 0;
    for (const file of files) {
      try {
        const id = newId("photo"), taken = new Date(file.lastModified || 0), iso = FW.stampAt(r.iso, lineMinute(r));
        await logPhotoDb.put({ id, tripId: trip.id, blob: await shrinkFile(file), savedAt: new Date().toISOString() });
        const own = FW.localIso(taken) === r.iso ? FW.stampAt(r.iso, Math.max(240, taken.getHours() * 60 + taken.getMinutes())) : iso;
        entries.push({ id: newId("log"), at: own, text: entries.length ? "" : caption, photoId: id });
      } catch (e) { console.warn(e); failed++; }
    }
    if (!entries.length) return toast("These photos could not be added. The device may be out of space.");
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    finishLine(); freshInk = entries[0].id;
    undoable(plural(entries.length, "photo") + " added" + (failed ? ", " + failed + " could not be read" : ""), () => { const t = findTrip(trip.id); if (!t) return false; t.log.push(...entries); });
  }
});

// ------------------------------------------------------------------ share a day as a picture
async function showLogPage(d, costs) {
  const run = d.run = (d.run || 0) + 1, trip = findTrip(d.tripId), send = $("[data-act=log-send]", d.el), img = $("#pageShot", d.el);
  send.disabled = true;
  const blob = await drawLogPage(trip, d.day, costs);
  if (!d.el.isConnected || run !== d.run) return;
  d.file = new File([blob], fileSlug(trip) + "-day-" + (d.day + 1) + ".png", { type: "image/png" });
  const url = URL.createObjectURL(blob);
  img.onload = () => URL.revokeObjectURL(url);
  img.src = url; img.hidden = false; $("#pageWait", d.el).hidden = true; send.disabled = false;
}
async function drawLogPage(trip, i, costs = true) {
  const r = FW.dayRecord(trip, i), W = 1080, M = 72, css = getComputedStyle(document.documentElement), sans = "Archivo, sans-serif", hand = '"Shantell Sans", cursive';
  await Promise.all(["700 60px Archivo", "500 34px Archivo", '500 36px "Shantell Sans"'].map(f => document.fonts.load(f)));
  const c = document.createElement("canvas"), x = c.getContext("2d"), INK = "#17211c", PEN = "#1d3fa6", GREY = "#5b675f", LINE = "#c3d1c2", RED = "#b3341f";
  const wrap = (text, width, max) => {
    const out = [""];
    for (const w of text.split(/\s+/)) { const t = (out[out.length - 1] + " " + w).trim(); if (x.measureText(t).width <= width || !out[out.length - 1]) out[out.length - 1] = t; else out.push(w); }
    if (out.length > max) { out.length = max; out[max - 1] += "…"; }
    return out;
  };
  const shot = r.timeline.find(e => e.kind === "note" && e.entry.photoId), url = shot && await logPhotoUrl(shot.entry.photoId), img = url ? await new Promise(ok => { const p = new Image(); p.onload = () => ok(p); p.onerror = () => ok(null); p.src = url; }) : null;
  const X = 320, rows = [];
  for (const e of r.timeline) {
    if (e.kind === "note" && !e.entry.text || e.kind === "expense" && !costs) continue;
    x.font = e.kind === "stop" ? "700 36px " + sans : "500 34px " + hand;
    const text = e.kind === "stop" ? e.stop.name : e.kind === "expense" ? e.expense.title : e.entry.text;
    rows.push({ e, lines: wrap(text, W - X - M - (e.kind === "expense" ? x.measureText(money(trip, e.expense.amount)).width + 30 : 0), 3) });
  }
  const totals = costs && r.soFar > 0 ? [["Total this day", r.spent], ["Trip so far", r.soFar]] : [], foot = 120 + (totals.length ? 150 : 0);
  const shown = rows.slice(0, 16), photoH = img ? 520 : 0;
  x.font = "700 64px " + sans;
  const title = wrap(trip.days[i].title, W - M * 2, 2), top = photoH + 130 + title.length * 72 + 40;
  c.width = W; c.height = Math.max(1350, top + shown.reduce((n, l) => n + 38 + l.lines.length * 46, 0) + (rows.length > shown.length ? 60 : 0) + 30 + foot);
  x.fillStyle = "#f8fbf5"; x.fillRect(0, 0, W, c.height); x.textBaseline = "alphabetic";
  if (img) { const k = Math.max(W / img.width, photoH / img.height); x.save(); x.beginPath(); x.rect(0, 0, W, photoH); x.clip(); x.drawImage(img, (W - img.width * k) / 2, (photoH - img.height * k) / 2, img.width * k, img.height * k); x.restore(); }
  let y = photoH + 90;
  x.fillStyle = GREY; x.font = "500 32px " + sans; x.fillText(FW.formatDate(r.iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), M, y);
  x.fillStyle = INK; x.font = "700 64px " + sans; title.forEach(l => { y += 72; x.fillText(l, M, y); });
  y = top; x.strokeStyle = LINE; x.lineWidth = 2;
  x.fillStyle = RED; x.fillRect(X - 30, y, 2, c.height - y - foot); x.fillRect(X - 24, y, 2, c.height - y - foot);
  for (const { e, lines } of shown) {
    const hgt = 38 + lines.length * 46, base = y + 54, logged = e.kind !== "stop" || e.arrived !== null;
    x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke();
    if (e.kind === "stop") { x.fillStyle = GREY; x.font = "500 28px " + sans; x.fillText(FW.formatTime(e.start), M, base); }
    if (logged && e.at !== null) { x.fillStyle = PEN; x.font = "500 34px " + hand; x.fillText(FW.formatTime(e.at), M + 100, base); }
    x.fillStyle = e.kind === "stop" ? logged ? INK : GREY : PEN; x.font = e.kind === "stop" ? "700 36px " + sans : "500 34px " + hand;
    lines.forEach((l, n) => x.fillText(l, X, base + n * 46));
    if (e.kind === "expense") { x.textAlign = "right"; x.fillText(money(trip, e.expense.amount), W - M, base); x.textAlign = "left"; }
    y += hgt;
  }
  if (rows.length > shown.length) { x.fillStyle = GREY; x.font = "500 30px " + sans; x.fillText("and " + (rows.length - shown.length) + " more", X, y + 44); }
  if (totals.length) {
    x.strokeStyle = INK; for (const d of [0, 6]) { x.beginPath(); x.moveTo(M, c.height - foot + d); x.lineTo(W - M, c.height - foot + d); x.stroke(); }
    totals.forEach(([label, sum], n) => {
      const base = c.height - foot + (n ? 122 : 68);
      x.fillStyle = n ? GREY : INK; x.font = (n ? "500 30px " : "700 40px ") + sans; x.fillText(label, M, base);
      x.textAlign = "right"; x.fillText(money(trip, sum), W - M, base); x.textAlign = "left";
    });
    x.strokeStyle = LINE;
  }
  x.beginPath(); x.moveTo(M, c.height - 120); x.lineTo(W - M, c.height - 120); x.stroke();
  x.fillStyle = INK; x.font = "700 30px " + sans; x.fillText(trip.title, M, c.height - 62, W - M * 2 - 220);
  x.fillStyle = GREY; x.font = "500 28px " + sans; x.textAlign = "right"; x.fillText("FlipWander", W - M, c.height - 62);
  return new Promise(ok => c.toBlob(ok, "image/png"));
}
on({
  "log-share": () => {
    closeAllDialogs();
    const { trip, i, r } = currentRecord();
    const d = openDialog({ title: "Share this page", body: h`${r.soFar > 0 && h`<label class="check-line"><input type="checkbox" data-change="log-page-costs" checked> Show expenses and totals</label>`}<p class="muted" id="pageWait">Drawing the page…</p><img id="pageShot" class="page-shot" alt="Picture of the log of day ${i + 1}" hidden><div class="btn-row end sticky"><button type="button" class="btn primary" data-act="log-send" disabled>${icon("share-2")} Share picture</button></div>` });
    Object.assign(d, { tripId: trip.id, day: i });
    return showLogPage(d, true);
  },
  "log-page-costs": el => showLogPage(topDialog(), el.checked),
  "log-send": async () => {
    const file = topDialog().file;
    if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ files: [file] }); return closeDialog(); } catch (e) { if (e.name === "AbortError") return; } }
    download(file.name, file, "image/png"); toast("Picture saved");
  }
});
