/* The bar at the bottom: it steps aside while you read, follows a sliding finger, and offers shortcuts when held.
   Also here: swiping between days, the page title in the top bar, and search through everything. */
"use strict";

// ------------------------------------------------------------------ smaller while reading, and the title moves up once it has left the page
(() => {
  const root = document.documentElement;
  let last = 0, turn = 0;
  const update = () => {
    const y = Math.max(0, scrollY), end = root.scrollHeight - innerHeight - y < 24;
    // Counted from where the direction changed, so a trembling thumb does not make it flicker.
    if ((y > last) !== (last > turn)) turn = last;
    if (y < 48 || end || y < turn - 12) root.classList.remove("is-compact");
    else if (y > turn + 24) root.classList.add("is-compact");
    last = y; pageTitle();
  };
  addEventListener("scroll", update, { passive: true });
  document.addEventListener("focusin", e => { if (e.target.closest("#bottom") && e.target.matches(":focus-visible")) root.classList.remove("is-compact"); });
})();
/** Shows the heading of the page under the journey's name once the heading itself is out of sight. */
function pageTitle() {
  const el = $("#pageTitle"), h1 = ["home", "flip"].includes(state.activeView) ? null : $("#view h1"), trip = activeTrip();
  const on = Boolean(h1 && trip && h1.textContent !== trip.title && h1.getBoundingClientRect().bottom < $("#top").offsetHeight + 4);
  if (on) el.textContent = h1.textContent;
  $("#top").classList.toggle("has-title", on);
}

// ------------------------------------------------------------------ hold a tab for shortcuts, or slide along the bar
/** Everything here can also be reached in the ordinary way: a shortcut saves steps, it never hides anything. */
const SHORTCUTS = {
  home: () => [...state.trips.filter(t => t.id !== state.activeTripId).slice(0, 4).map(t => ({ icon: "book-open", label: t.title, run: () => go({ activeTripId: t.id, activeView: "edit", ...startingDay(t, "edit") }) })), { icon: "plus", label: "New journey", run: () => openTripForm() }],
  today: () => [{ icon: "pencil", label: "Write in the log", run: writeNow }, { icon: "wallet", label: "Add expense", run: () => openExpenseForm() }],
  edit: () => [{ icon: "plus", label: "Add a place", run: () => openStopForm({ dayIndex: selectedDay() }) }, { icon: "calendar-days", label: "Change the dates", run: () => openTripForm(activeTrip()) }],
  map: () => [{ icon: "locate-fixed", label: "Where am I?", run: () => { if (state.activeView !== "map") go({ activeView: "map", ...startingDay(activeTrip(), "map") }); actions["locate-me"](); } }, { icon: "map", label: "All days", run: () => go({ activeView: "map", mapScope: "all" }) }],
  flip: () => [{ icon: "book-open", label: "Cover", run: () => go({ activeView: "flip", activeDayIndex: -1, bookPageIndex: 0, flipDirection: "none" }) }, ...(liveDay(activeTrip()) >= 0 ? [{ icon: "calendar-days", label: "Today's page", run: () => go({ activeView: "flip", activeDayIndex: liveDay(activeTrip()), flipDirection: "none" }) }] : [])],
  more: () => [{ icon: "search", label: "Search", run: () => openSearch() }, { icon: "list-checks", label: "Checklist", run: () => go({ activeView: "checklist" }) }, { icon: "wallet", label: "Budget", run: () => go({ activeView: "budget" }) }]
};
function writeNow() {
  const t = activeTrip();
  if (state.activeView !== "today" || state.activeDayIndex !== liveDay(t)) go({ activeView: "today", ...startingDay(t, "today") });
  const line = $("#logLine");
  if (line) line.focus();
}
let quick = null;
function closeQuick() {
  if (!quick) return;
  const { el, tab } = quick; quick = null;
  el.remove(); tab.classList.remove("is-held"); tab.removeAttribute("aria-expanded");
}
function openQuick(tab, keyboard = false) {
  const list = (SHORTCUTS[tab.dataset.view || "more"] || (() => []))();
  if (!list.length || !activeTrip()) return;
  closeQuick(); thud();
  const el = document.createElement("div"), r = tab.getBoundingClientRect(), side = r.left < 20 && $("#bottom").offsetHeight > $("#bottom").offsetWidth;
  el.className = "quick"; el.setAttribute("role", "menu"); el.setAttribute("aria-label", "Shortcuts");
  el.innerHTML = list.map((x, i) => h`<button type="button" role="menuitem" data-i="${i}">${icon(x.icon)}<span>${x.label}</span></button>`.s).join("");
  document.body.append(el);
  const mid = r.left + r.width / 2, left = side ? r.right + 8 : Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, mid - el.offsetWidth / 2));
  const top = side ? Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, r.top)) : r.top - el.offsetHeight - 12;
  Object.assign(el.style, { left: left + "px", top: top + "px", transformOrigin: side ? "0 50%" : mid - left + "px 100%" });
  quick = { el, tab, list }; tab.classList.add("is-held"); tab.setAttribute("aria-expanded", "true");
  if (keyboard) $("button", el).focus();
}
function pickQuick(button) { const x = quick && quick.list[button.dataset.i]; closeQuick(); if (x) x.run(); }
document.addEventListener("pointerdown", e => { if (quick && !quick.el.contains(e.target)) closeQuick(); }, true);
document.addEventListener("click", e => { const b = e.target.closest(".quick button"); if (b) pickQuick(b); });
document.addEventListener("keydown", e => {
  if (!quick) return;
  const tab = quick.tab, items = $$("button", quick.el), i = items.indexOf(document.activeElement);
  if (e.key === "Escape" || e.key === "Tab") { closeQuick(); tab.focus(); e.preventDefault(); }
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
});
addEventListener("popstate", closeQuick);
(() => {
  const bar = $("#bottom");
  let press = null, swallow = false, pressed = "";
  const under = (e, sel) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.closest(sel); };
  const mark = (el, root, cls) => $$("button", root).forEach(b => b.classList.toggle(cls, b === el));
  bar.addEventListener("pointerdown", e => {
    const tab = e.target.closest("button");
    swallow = false; pressed = e.pointerType;
    if (!tab || e.button) return;
    press = { tab, x: e.clientX, y: e.clientY, id: e.pointerId, sliding: false, over: null, timer: setTimeout(() => { if (press && !press.sliding) { swallow = true; press.held = true; openQuick(tab); } }, 420) };
  });
  addEventListener("pointermove", e => {
    if (!press || e.pointerId !== press.id) return;
    // The finger that opened the shortcuts can go straight on to one of them.
    if (press.held) { if (quick) mark(under(e, ".quick button"), quick.el, "is-under"); return; }
    if (!press.sliding && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12) return;
    clearTimeout(press.timer);
    if (e.pointerType === "mouse") return;
    press.sliding = swallow = true;
    const over = under(e, "#bottom button");
    if (over !== press.over) { press.over = over; mark(over, bar, "is-under"); }
  });
  const up = e => {
    if (!press || e.pointerId !== press.id) return;
    const p = press; press = null; clearTimeout(p.timer); mark(null, bar, "is-under");
    if (e.type === "pointercancel") return;
    if (p.held) { const b = quick && under(e, ".quick button"); if (b) pickQuick(b); }
    else if (p.sliding && p.over) p.over.click();
  };
  addEventListener("pointerup", up); addEventListener("pointercancel", up);
  // The tap that ends a hold or a slide is not a tap on the tab it started from.
  bar.addEventListener("click", e => { if (swallow && e.isTrusted) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  bar.addEventListener("contextmenu", e => {
    const tab = e.target.closest("button"); if (!tab) return;
    e.preventDefault();
    if (pressed === "touch" && press) return;
    if (!quick) openQuick(tab, !e.clientX || e.button !== 2);
  });
  // Said once, after the bar has become familiar.
  let taps = 0;
  bar.addEventListener("click", () => { if (!prefs.knowsHold && ++taps === 5) { prefs.knowsHold = true; savePrefs(); setTimeout(() => { if (!topDialog()) toast("Tip: hold a tab for shortcuts"); }, 700); } });
})();

// ------------------------------------------------------------------ the days of the Log and the Plan turn like the pages of the Book
/** The day on screen and the day after the turn, without the bars, which stay where they are. Null where there is no such day. */
function dayLeaf(to) {
  const view = $("#view"), trip = activeTrip(), shown = state.activeView, page = { today: logPage, edit: planPage }[shown], hero = $(":scope > .page-hero", view);
  if (!page || !hero || to < 0 || to >= trip.days.length) return null;
  const roof = $(".tabs-scroll", view).getBoundingClientRect(), top = Math.max(0, Math.round(Math.max($("#top").getBoundingClientRect().bottom, roof.bottom))), r = view.getBoundingClientRect();
  const sheet = (html, y) => {
    const box = document.createElement("template"); box.innerHTML = html;
    $$("img", box.content).forEach(x => { x.removeAttribute("loading"); x.decoding = "sync"; });
    $$(".tabs-scroll, .writer", box.content).forEach(x => x.remove()); $$("[id]", box.content).forEach(x => x.removeAttribute("id"));
    return `<div class="leaf"><div class="leaf-page" style="top:${y}px">${box.innerHTML}</div></div>`;
  };
  return {
    cur: sheet($$(":scope > :not(.fold)", view).map(x => x.outerHTML).join(""), hero.getBoundingClientRect().top - top), tgt: sheet(page(trip, to).s, -top),
    box: { position: "fixed", zIndex: 17, top: top + "px", bottom: 0, left: r.left + "px", right: "auto", width: r.width + "px" },
    commit: () => {
      if (state.activeView !== shown || activeTrip() !== trip) return;
      photosNow = true;
      try { go({ activeDayIndex: to }, { scroll: false, replace: true }); } finally { photosNow = false; }
      scrollTo({ top: 0, behavior: "instant" });
    }
  };
}
/** The tabs and the bars move while the page is still falling, so nothing is left to change when it lands. */
function pointAt(day, turning) {
  const view = $("#view"), tabs = $$(".day-tab", view), tab = tabs[day], box = tab && tab.parentElement;
  tabs.forEach((t, n) => t.setAttribute("aria-selected", String(n === day)));
  if (tab) box.scrollTo({ left: tab.offsetLeft - box.clientWidth / 2 + tab.offsetWidth / 2, behavior: "smooth" });
  if (turning) { document.documentElement.classList.remove("is-compact"); $("#top").classList.remove("has-title"); } else pageTitle();
}
/** Turn to a day: forward lifts the right half, back lifts the left. */
function turnDay(to) {
  if (liveFold) liveFold.finish();
  const from = selectedDay(), leaf = to !== from && dayLeaf(to);
  if (!leaf || calmMotion()) return go({ activeDayIndex: to }, { scroll: false, replace: true });
  const fold = createFold(document.body, leaf, to > from ? 1 : -1, true);
  pointAt(to, true);
  fold.to = to; fold.release(1, 0, leaf.commit);
}
(() => {
  const view = $("#view");
  let s = null, move = null, quietUntil = 0;
  const rest = () => { view.classList.remove("is-sliding"); view.style.removeProperty("--dx"); };
  const draw = x => view.style.setProperty("--dx", x.toFixed(1) + "px");
  const scrolls = el => { for (let x = el; x && x !== view; x = x.parentElement) if (x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true; return false; };
  view.addEventListener("touchstart", e => {
    s = null;
    const t = e.touches[0];
    // The edges belong to the phone's own way back.
    if (!["today", "edit"].includes(state.activeView) || e.touches.length !== 1 || t.clientX < 28 || t.clientX > innerWidth - 28 || !$(".day-tab", view) || e.target.closest("input, textarea, select, [data-grip], .map, .writer, .tabs-scroll") || scrolls(e.target)) return;
    s = { x: t.clientX, y: t.clientY, dx: 0, on: false, speed: Motion.speedometer(), reach: Math.max(180, Math.min(420, view.clientWidth * .6)), from: 0 };
    s.speed.add(t.clientX, t.clientY, e.timeStamp);
    // A page still turning can be caught under the finger.
    if (liveFold && liveFold.progress > .97) { s = null; liveFold.finish(); return; }
    if (liveFold) { s.fold = liveFold; s.commit = liveFold.onDone; s.to = liveFold.to; liveFold.hold(); s.from = s.fold.progress; s.on = true; }
  }, { passive: true });
  view.addEventListener("touchmove", e => {
    if (!s) return;
    const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    s.speed.add(t.clientX, t.clientY, e.timeStamp);
    if (!s.on) {
      if (Math.hypot(dx, dy) < 12) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5 || e.touches.length !== 1) { s = null; return; }
      s.on = true; s.x = t.clientX; if (move) { move.stop(); rest(); } return;
    }
    s.dx = dx;
    if (calmMotion()) return;
    if (s.from) return s.fold.set(Math.max(0, Math.min(.98, s.from - s.fold.dir * dx / s.reach)));
    const dir = dx < 0 ? 1 : -1;
    if (s.fold && s.fold.dir !== dir) { s.fold.remove(); s.fold = null; }
    if (!s.fold && s.none !== dir) {
      const to = selectedDay() + dir, leaf = dayLeaf(to);
      if (leaf) { rest(); s.none = 0; s.fold = createFold(document.body, leaf, dir, true); s.commit = leaf.commit; s.to = s.fold.to = to; } else s.none = dir;
    }
    if (s.fold) return s.fold.set(Math.min(.98, Math.abs(dx) / s.reach));
    // Before the first day and after the last there is no page, so this one only gives a little.
    view.classList.add("is-sliding"); draw(Motion.rubberband(dx, view.clientWidth, .3));
  }, { passive: true });
  const end = e => {
    const g = s; s = null;
    if (!g || !g.on) return;
    const cancelled = e.type === "touchcancel", v = cancelled ? 0 : g.speed.read(e.timeStamp).x;
    quietUntil = performance.now() + 400;
    if (g.fold) {
      const pace = -g.fold.dir * v / g.reach, lands = g.fold.progress + Motion.project(pace, .996);
      const turn = !cancelled && lands > .35;
      pointAt(turn ? g.to : selectedDay(), turn);
      return g.fold.release(turn ? 1 : 0, pace, g.commit);
    }
    if (calmMotion()) { const to = selectedDay() + (g.dx < 0 ? 1 : -1); if (!cancelled && Math.abs(g.dx) > 90 && to >= 0 && to < activeTrip().days.length) turnDay(to); return; }
    move = Motion.spring(Motion.rubberband(g.dx, view.clientWidth, .3), draw); move.to(0, { velocity: v * .3, response: .3, done: rest });
  };
  view.addEventListener("touchend", end); view.addEventListener("touchcancel", end);
  // The end of a swipe is not a tap on whatever lies under it.
  view.addEventListener("click", e => { if (e.isTrusted && performance.now() < quietUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
})();

// ------------------------------------------------------------------ search through every journey, with the field within reach of the thumb
const FOUND = { trip: "compass", day: "calendar-days", stop: "map-pin", note: "pencil", expense: "wallet", booking: "ticket", task: "list-checks" };
function openSearch() {
  const d = openDialog({ title: "Search", size: "md", cls: "finder", body: h`<div id="found" class="found" aria-live="polite"></div>
    <form class="find-row" data-submit="find-first"><label class="search">${icon("search")}<input type="search" id="findLine" data-input="find" autocomplete="off" enterkeyhint="search" placeholder="Places, notes, expenses…" aria-label="Search all journeys"></label></form>`, onClose: () => { if (window.visualViewport) { visualViewport.removeEventListener("resize", fit); visualViewport.removeEventListener("scroll", fit); } } });
  // The keyboard covers the bottom of the screen, so the sheet stands on top of it.
  function fit() { const v = visualViewport, key = Math.max(0, innerHeight - v.height - v.offsetTop); d.el.style.setProperty("--keys", (key > 80 ? key : 0) + "px"); d.el.style.setProperty("--seen", v.height + "px"); }
  if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); fit(); }
  showFound(""); $("#findLine").focus();
}
function showFound(q) {
  const box = $("#found"), list = FW.searchTrips(state.trips, q, state.activeTripId), many = state.trips.length > 1;
  box.innerHTML = !q.trim() ? h`<p class="muted">Finds places, notes, expenses, bookings and checklist items in all your journeys.</p>`.s
    : !list.length ? h`<p class="muted">Nothing found for “${q.trim()}”.</p>`.s
      : h`<ul>${list.map(x => h`<li><button type="button" data-act="found" data-kind="${x.kind}" data-trip="${x.tripId}" data-day="${x.day}" data-id="${x.id}"><i>${icon(FOUND[x.kind])}</i><span><b>${x.title}</b><small>${[x.text, x.day >= 0 && "Day " + (x.day + 1), many && x.kind !== "trip" && findTrip(x.tripId).title].filter(Boolean).join(" · ")}</small></span></button></li>`)}</ul>`.s;
  box.scrollTop = 0;
}
on({
  search: () => openSearch(),
  find: el => showFound(el.value),
  "find-first": () => { const b = $("#found button"); if (b) b.click(); },
  found: el => {
    const { kind, id } = el.dataset, trip = findTrip(el.dataset.trip), day = Number(el.dataset.day), to = (view, patch = {}) => go({ activeTripId: trip.id, activeView: view, ...startingDay(trip, view), ...patch });
    closeAllDialogs();
    if (kind === "trip") to("edit");
    else if (kind === "day") to("edit", { activeDayIndex: day });
    else if (kind === "stop") { to("edit", { activeDayIndex: day }); openStop(id); }
    else if (kind === "note") to("today", day >= 0 ? { activeDayIndex: day } : {});
    else if (kind === "expense") { to("budget"); openExpenseForm(trip.expenses.find(e => e.id === id)); }
    else if (kind === "task") to("checklist");
    else { to("today"); actions.wallet({ dataset: { item: id } }); }
  }
});
document.addEventListener("keydown", e => { if (e.key === "/" && !e.ctrlKey && !e.metaKey && !topDialog() && state.trips.length && !e.target.closest("input, textarea, select")) { e.preventDefault(); openSearch(); } });
