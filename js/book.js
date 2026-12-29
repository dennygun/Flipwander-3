/* Book Mode: the cover, the chapter pages with their fold animation, and the Daily Edition. */
"use strict";

let bookFlipping = false;
/** The page that is turning by itself right now. */
let liveFold = null;
const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const bookLayouts = new Map();
/** Cover, then chapters of one to four days. The layout is stable per trip, so a page number always means the same page. */
function getBookPages(trip) {
  const key = trip.id + ":" + trip.days.length;
  if (bookLayouts.has(key)) return bookLayouts.get(key);
  let seed = [...trip.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 2147483647, 7);
  const pages = [[]];
  let last = 0;
  for (let i = 0; i < trip.days.length;) {
    const left = trip.days.length - i;
    let sizes = [4, 3, 2].filter(n => n <= left && left - n !== 1 && n !== last);
    if (!sizes.length) sizes = [Math.min(left, left === 5 ? 3 : 4)];
    seed = (seed * 48271) % 2147483647;
    last = sizes[seed % sizes.length];
    pages.push(Array.from({ length: last }, (_, k) => i + k));
    i += last;
  }
  bookLayouts.set(key, pages);
  return pages;
}
const dayMosaic = day => { const list = day.stops.slice(0, 6); return h`<span class="mosaic m${Math.max(1, list.length)}">${(list.length ? list : [{ name: "", image: "", wallpaperImage: "", category: "Sightseeing" }]).map(s => photo(stopPhoto(s), s.category, { eager: true }))}</span>`; };
function bookPageHtml(trip, index) {
  const pages = getBookPages(trip), days = pages[index] || [], stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  const controls = h`<div class="page-control"><span>${String(index + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}</span><button type="button" data-act="book-page" data-step="-1" ${index ? "" : raw("disabled")} aria-label="Previous page">${icon("arrow-left")}</button><button type="button" data-act="book-page" data-step="1" ${index < pages.length - 1 ? "" : raw("disabled")} aria-label="Next page">${icon("arrow-right")}</button></div>`;
  if (!days.length) {
    const pics = tripPhotos(trip).slice(0, 5), cover = tripCover(trip), list = pics.length > 2 ? pics : [{ url: cover, category: "Sightseeing" }];
    return h`<div class="book-cover"><span class="mosaic cover m${list.length}">${list.map(p => photo(p.url, p.category, { eager: true }))}</span><div class="masthead"><span>F</span><b>FLIPWANDER</b><i>The travel journal</i></div>
      <div class="cover-title"><p class="kicker">${trip.dates}</p><h1>${trip.title}</h1><p>${trip.subtitle || "A collection of places, moments and stories."}</p><div class="cover-stats"><span><b>${trip.days.length}</b> days</span><span><b>${stops}</b> places</span><span><b>${trip.collaborators.length}</b> ${trip.collaborators.length === 1 ? "traveller" : "travellers"}</span></div></div>${controls}</div>`.s;
  }
  return h`<div class="book-chapter"><header><b>FLIPWANDER</b><span>${trip.title}</span></header><div class="chapter-title"><p class="kicker">${days.length > 1 ? "Days " + (days[0] + 1) + " to " + (days[days.length - 1] + 1) : "Day " + (days[0] + 1)}</p><h1>Days worth <em>remembering.</em></h1></div>
    <div class="chapter-grid n${days.length}">${days.map(d => { const day = trip.days[d], date = FW.formatDate(FW.dayIso(trip, d)); return h`<button type="button" class="day-tile" data-act="open-day" data-day="${d}">${dayMosaic(day)}<span class="tile-copy"><span class="kicker">Day ${d + 1}${date && " / " + date}</span><b>${day.title}</b><small>${plural(day.stops.length, "place")}</small></span></button>`; })}</div>${controls}</div>`.s;
}
function renderBook(view, trip) {
  if (state.activeDayIndex >= 0) return renderDaily(view, trip);
  state.bookPageIndex = Math.max(0, Math.min(state.bookPageIndex, getBookPages(trip).length - 1));
  view.innerHTML = '<div id="book" class="book">' + bookPageHtml(trip, state.bookPageIndex) + "</div>";
  attachFluidSwipe($("#book"));
}
function renderDaily(view, trip) {
  const i = state.activeDayIndex, day = trip.days[i], rows = FW.daySchedule(day.stops), written = bookNotes(trip, i), total = FW.dayTotals(day.stops), date = FW.formatDate(FW.dayIso(trip, i), { weekday: "long", day: "numeric", month: "long" });
  const anim = state.flipDirection === "none" ? "" : "flip-" + state.flipDirection;
  state.flipDirection = "none";
  view.innerHTML = h`<div class="daily-bar"><button type="button" class="btn small" data-act="book-cover">${icon("book-open")} Cover</button><span class="muted small">Day ${i + 1} of ${trip.days.length}</span><span class="btn-row"><button type="button" class="btn small" data-act="go" data-view="edit">${icon("pencil")} Edit</button><button type="button" class="icon-btn" data-act="book-day" data-step="-1" aria-label="${i ? "Previous day" : "Back to the cover"}">${icon("chevron-left")}</button><button type="button" class="icon-btn" data-act="book-day" data-step="1" ${i < trip.days.length - 1 ? "" : raw("disabled")} aria-label="Next day">${icon("chevron-right")}</button></span></div>
    <div id="book" class="daily ${anim}"><aside><div class="day-tile hero">${dayMosaic(day)}<span class="tile-copy"><span class="kicker">Day ${i + 1}${date && " / " + date}</span><b>${day.title}</b><small>${plural(day.stops.length, "place")}${total.minutes > 0 && " · " + FW.formatDuration(total.minutes) + " travelling"}</small></span></div>
      ${day.editorialNote && h`<p class="standfirst">${day.editorialNote}</p>`}<p>${weatherChip(trip, i)}</p><button type="button" class="btn" data-act="day-on-map" data-day="${i}">${icon("map")} See this day on the map</button></aside>
    <section>${written.before}${rows.length ? rows.map((r, n) => { const s = r.stop, next = rows[n + 1]; return h`<article class="story" data-story="${s.id}"><button type="button" class="story-photo" data-act="open-stop" data-stop="${s.id}" tabindex="-1" aria-hidden="true">${photo(stopPhoto(s), s.category)}</button><div><p class="kicker">${s.arrived ? h`<span class="ink">${s.arrived.slice(11)}</span>` : FW.formatTime(r.start)}${s.cost > 0 && " · " + money(trip, s.cost)}</p><h2><button type="button" data-act="open-stop" data-stop="${s.id}">${s.name}</button></h2>${(s.notes || s.summary) && h`<p class="story-text">${s.notes || s.summary}</p>`}</div></article>${written.after.get(s.id)}
      ${next && h`<a class="story-leg" href="${FW.directionsUrl(s, next.stop, s.transitModeToNext)}" target="_blank" rel="noopener">${icon(MODES[s.transitModeToNext].icon)}<span>${r.leg ? FW.formatDuration(r.leg.minutes) + (r.leg.km ? " · " + r.leg.km + " km · " : " · ") + r.leg.label : "Directions"}</span>${icon("external-link")}</a>`}`; }) : h`<div class="empty">${icon("book-open")}<h2>A blank chapter</h2><p>Nothing is planned for this day yet.</p><button type="button" class="btn primary" data-act="go" data-view="edit">Plan this day</button></div>`}
      ${i < trip.days.length - 1 && h`<button type="button" class="next-day" data-act="book-day" data-step="1"><span class="kicker">Next chapter</span><b>${trip.days[i + 1].title}</b>${icon("arrow-right")}</button>`}</section></div>`.s;
  attachFluidSwipe($("#book"));
}
/** Notes and photos from the log, placed after the stop where they were written. */
function bookNotes(trip, i) {
  const after = new Map(), before = [];
  let list = before;
  for (const x of FW.dayRecord(trip, i).timeline) {
    if (x.kind === "stop") { list = []; after.set(x.stop.id, list); }
    else if (x.kind === "note") list.push(h`<figure class="story-note">${x.entry.photoId && h`<span class="log-photo"><img data-log-photo="${x.entry.photoId}" alt="${x.entry.text || "Travel photo"}"></span>`}${x.entry.text && h`<figcaption class="ink">${x.entry.text}</figcaption>`}</figure>`);
  }
  return { before, after };
}
function flipBookPage(step) {
  // A second tap does not wait: the page still turning lands at once.
  if (liveFold) liveFold.finish(); else if (bookFlipping) return;
  const trip = activeTrip(), from = state.bookPageIndex, to = from + step;
  if (to < 0 || to >= getBookPages(trip).length) return;
  const turn = () => go({ bookPageIndex: to }, { scroll: false, replace: true });
  if (calmMotion() || !$("#book")) return turn();
  createFlipFoldOverlay($("#book"), bookPageHtml(trip, from), bookPageHtml(trip, to), step).release(1, 0, turn);
}
function flipDay(step) {
  const to = state.activeDayIndex + step;
  if (to >= activeTrip().days.length) return;
  go(to < 0 ? { activeDayIndex: -1, bookPageIndex: 0 } : { activeDayIndex: to, flipDirection: step > 0 ? "next" : "prev" }, { replace: to >= 0 });
}
on({
  "book-page": el => flipBookPage(Number(el.dataset.step)),
  "book-day": el => flipDay(Number(el.dataset.step)),
  "book-cover": () => go({ activeDayIndex: -1, bookPageIndex: 0 }),
  "open-day": el => go({ activeView: "flip", activeDayIndex: Number(el.dataset.day), flipDirection: "next" }),
  "day-on-map": el => go({ activeView: "map", mapScope: Number(el.dataset.day) })
});
document.addEventListener("keydown", e => {
  if (openDialogs.length || state.activeView !== "flip" || !["ArrowLeft", "ArrowRight"].includes(e.key) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  (state.activeDayIndex < 0 ? flipBookPage : flipDay)(e.key === "ArrowRight" ? 1 : -1);
});

function createFlipFoldOverlay(containerEl, curHtml, tgtHtml, dir) {
  const cSafe = curHtml, tSafe = tgtHtml;

  const overlay = document.createElement("div");
  overlay.className = "fold";
  overlay.style.perspective = "1500px";

  const isNext = dir > 0;
  const topUnderHtml = isNext ? cSafe : tSafe;
  const botUnderHtml = isNext ? tSafe : cSafe;

  // Dual pre-mounted flaps (flapA for 0..0.5, flapB for 0.5..1) prevent mid-flip layout/decode flicker
  const flapATop = isNext ? "50%" : "0";
  const flapAOrigin = isNext ? "center top" : "center bottom";
  const flapAInnerTop = isNext ? "-100%" : "0";

  const flapBTop = isNext ? "0" : "50%";
  const flapBOrigin = isNext ? "center bottom" : "center top";
  const flapBInnerTop = isNext ? "0" : "-100%";

  overlay.innerHTML = `
    <div style="position:absolute;left:0;right:0;top:0;height:50%;overflow:hidden;">
      <div style="position:absolute;left:0;right:0;top:0;height:200%;display:flex;flex-direction:column;">${topUnderHtml}</div>
      <div data-fold-shadow-top style="position:absolute;inset:0;background:rgba(0,0,0,0);pointer-events:none;"></div>
    </div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:50%;overflow:hidden;">
      <div style="position:absolute;left:0;right:0;top:-100%;height:200%;display:flex;flex-direction:column;">${botUnderHtml}</div>
      <div data-fold-shadow-bot style="position:absolute;inset:0;background:rgba(0,0,0,0);pointer-events:none;"></div>
    </div>
    <div data-fold-flap-a style="position:absolute;left:0;right:0;top:${flapATop};height:50%;overflow:hidden;transform-origin:${flapAOrigin};backface-visibility:hidden;will-change:transform,opacity;box-shadow:0 12px 28px rgba(0,0,0,0.26);">
      <div style="position:absolute;left:0;right:0;top:${flapAInnerTop};height:200%;display:flex;flex-direction:column;">${cSafe}</div>
      <div data-fold-shade-a style="position:absolute;inset:0;background:rgba(0,0,0,0);pointer-events:none;"></div>
    </div>
    <div data-fold-flap-b style="position:absolute;left:0;right:0;top:${flapBTop};height:50%;overflow:hidden;transform-origin:${flapBOrigin};backface-visibility:hidden;will-change:transform,opacity;opacity:0;box-shadow:0 12px 28px rgba(0,0,0,0.26);">
      <div style="position:absolute;left:0;right:0;top:${flapBInnerTop};height:200%;display:flex;flex-direction:column;">${tSafe}</div>
      <div data-fold-shade-b style="position:absolute;inset:0;background:rgba(0,0,0,0);pointer-events:none;"></div>
    </div>
  `;

  const flapA = overlay.querySelector("[data-fold-flap-a]");
  const flapB = overlay.querySelector("[data-fold-flap-b]");
  const shadeA = overlay.querySelector("[data-fold-shade-a]");
  const shadeB = overlay.querySelector("[data-fold-shade-b]");
  const shadowTop = overlay.querySelector("[data-fold-shadow-top]");
  const shadowBot = overlay.querySelector("[data-fold-shadow-bot]");

  containerEl.appendChild(overlay);

  const update = (rawProgress) => {
    const p = Math.max(0, Math.min(1, rawProgress));
    if (p <= 0.5) {
      const t = p / 0.5; // 0..1
      const degA = isNext ? t * 89.5 : -t * 89.5;
      flapA.style.opacity = "1";
      flapB.style.opacity = "0";
      flapA.style.transform = `rotateX(${degA}deg)`;
      shadeA.style.background = `rgba(0,0,0,${t * 0.26})`;
      if (isNext) {
        shadowBot.style.background = `rgba(0,0,0,${0.3 * (1 - t)})`;
        shadowTop.style.background = "rgba(0,0,0,0)";
      } else {
        shadowTop.style.background = `rgba(0,0,0,${0.3 * (1 - t)})`;
        shadowBot.style.background = "rgba(0,0,0,0)";
      }
    } else {
      const t = (p - 0.5) / 0.5; // 0..1
      const degB = isNext ? -(1 - t) * 89.5 : (1 - t) * 89.5;
      flapA.style.opacity = "0";
      flapB.style.opacity = "1";
      flapB.style.transform = `rotateX(${degB}deg)`;
      shadeB.style.background = `rgba(0,0,0,${(1 - t) * 0.2})`;
      if (isNext) {
        shadowTop.style.background = `rgba(0,0,0,${t * 0.18})`;
        shadowBot.style.background = "rgba(0,0,0,0)";
      } else {
        shadowBot.style.background = `rgba(0,0,0,${t * 0.18})`;
        shadowTop.style.background = "rgba(0,0,0,0)";
      }
    }
  };

  const move = Motion.spring(0, update);
  const fold = {
    dir,
    get progress() { return move.x; },
    set: p => { bookFlipping = true; move.set(p); },
    /** Let go: 1 turns the page, 0 lays it back. velocity is in pages per second. */
    release(end, velocity, onDone) {
      bookFlipping = true; liveFold = fold;
      fold.finish = () => { move.stop(); bookFlipping = false; liveFold = null; overlay.remove(); if (end === 1 && onDone) onDone(); };
      move.to(end, { velocity, response: .4, precision: .004, done: fold.finish });
    },
    /** A finger on a turning page holds it where it is. */
    hold() { move.stop(); liveFold = null; },
    remove() { move.stop(); bookFlipping = false; if (liveFold === fold) liveFold = null; overlay.remove(); }
  };
  update(0);
  return fold;
}

/** The page follows the finger, turns by where the flick was heading, and can be caught mid-turn. */
function attachFluidSwipe(el) {
  if (!el) return;
  let startX = 0, startY = 0, deltaX = 0, deltaY = 0, tracking = false, fold = null, grabbed = 0, dragDistance = 240, atTop = false, atBottom = false, tilt = null, speed = null;
  const cover = state.activeDayIndex === -1;
  // A leaf leans with the finger: sideways, or up and down at the ends of a long page.
  const lean = Motion.spring(0, d => { el.style.transform = !d || !tilt ? "" : tilt.x ? `perspective(1600px) rotateY(${d}deg)` : `perspective(1500px) rotateX(${d}deg) scale(${1 - Math.abs(d) * .0012})`; });
  const soft = d => Motion.rubberband(d * .4, 60);
  const turnTo = dir => go({ bookPageIndex: Math.max(0, Math.min(state.bookPageIndex + dir, getBookPages(activeTrip()).length - 1)) }, { scroll: false, replace: true });

  el.addEventListener("touchstart", e => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX; startY = e.touches[0].clientY; deltaX = deltaY = 0; tilt = null;
    fold = liveFold; grabbed = 0;
    if (fold) { fold.hold(); grabbed = fold.progress; }
    dragDistance = Math.max(180, Math.min(320, el.clientHeight * .45));
    atTop = cover || scrollY <= 60;
    atBottom = cover || innerHeight + scrollY >= document.documentElement.scrollHeight - 110;
    speed = Motion.speedometer(); speed.add(startX, startY, e.timeStamp);
    lean.stop(); tracking = true;
  }, { passive: true });

  el.addEventListener("touchmove", e => {
    if (!tracking || e.touches.length !== 1) return;
    deltaX = e.touches[0].clientX - startX; deltaY = e.touches[0].clientY - startY;
    speed.add(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    if (calmMotion()) return;
    const upright = Math.abs(deltaY) >= Math.abs(deltaX);
    if (fold && grabbed) { fold.set(Math.max(0, Math.min(.98, grabbed - fold.dir * deltaY / dragDistance))); return; }
    if (cover && (upright || fold)) {
      const dir = deltaY < -6 ? 1 : deltaY > 6 ? -1 : 0, trip = activeTrip(), page = state.bookPageIndex || 0, to = page + dir;
      if (!dir) return;
      if (fold && fold.dir !== dir) { fold.remove(); fold = null; }
      if (to < 0 || to >= getBookPages(trip).length) { tilt = { x: false }; lean.set(-soft(deltaY) * .4); return; }
      if (!fold) { lean.set(0); fold = createFlipFoldOverlay(el, bookPageHtml(trip, page), bookPageHtml(trip, to), dir); }
      fold.set(Math.min(.98, Math.abs(deltaY) / dragDistance));
      return;
    }
    if (upright) {
      if (innerWidth >= 768 || !(deltaY < -10 && atBottom || deltaY > 10 && atTop)) return;
      tilt = { x: false }; el.style.transformOrigin = deltaY < 0 ? "center bottom" : "center top";
      lean.set(-soft(deltaY));
    } else {
      tilt = { x: true }; el.style.transformOrigin = deltaX < 0 ? "left center" : "right center";
      lean.set(soft(deltaX));
    }
  }, { passive: true });

  const finish = e => {
    if (!tracking) return;
    tracking = false;
    const cancelled = e.type === "touchcancel", v = cancelled ? { x: 0, y: 0 } : speed.read(e.timeStamp);
    if (fold) {
      const f = fold, pace = -f.dir * v.y / dragDistance; fold = null;
      // Decide by where the page was heading, not only by where it was let go.
      const lands = f.progress + Motion.project(pace, .996), turn = !cancelled && lands > .35;
      f.release(turn ? 1 : 0, pace, () => { turnTo(f.dir); });
      return;
    }
    if (lean.x) lean.to(0, { velocity: 0, response: .3, precision: .05 });
    if (cancelled) return;
    const step = cover ? flipBookPage : flipDay;
    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      const lands = deltaX + Motion.project(v.x, .996);
      if (Math.abs(deltaX) > 16 && Math.abs(lands) > 90 && Math.sign(lands) === Math.sign(deltaX)) step(deltaX < 0 ? 1 : -1);
    } else if (innerWidth < 768 && !(cover && !calmMotion())) {
      // Scrolling fast to the end of a day must not turn it, so this one goes by distance only.
      if (deltaY < -90 && atBottom) step(1); else if (deltaY > 90 && atTop) step(-1);
    }
  };
  el.addEventListener("touchend", finish, { passive: true });
  el.addEventListener("touchcancel", finish, { passive: true });
}
