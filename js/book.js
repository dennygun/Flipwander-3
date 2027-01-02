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
  const controls = h`<div class="page-control"><span>${String(index + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}</span>${!index && pages.length > 1 && h`<span>Swipe or tap to open</span>`}<button type="button" data-act="book-page" data-step="-1" ${index ? "" : raw("disabled")} aria-label="Previous page">${icon("arrow-left")}</button><button type="button" data-act="book-page" data-step="1" ${index < pages.length - 1 ? "" : raw("disabled")} aria-label="Next page">${icon("arrow-right")}</button></div>`;
  if (!days.length) {
    const pics = tripPhotos(trip).slice(0, 5), cover = tripCover(trip), list = pics.length > 2 ? pics : [{ url: cover, category: "Sightseeing" }];
    return h`<div class="book-cover"><span class="mosaic cover m${list.length}">${list.map(p => photo(p.url, p.category, { eager: true }))}</span><div class="masthead"><span>F</span><b>FLIPWANDER</b><i>The travel journal</i></div>
      <div class="cover-title">${paletteOf(trip) && swatch(paletteOf(trip))}<p class="kicker">${trip.dates}</p><h1>${trip.title}</h1><p>${trip.subtitle || "A collection of places, moments and stories."}</p><div class="cover-stats"><span><b>${trip.days.length}</b> days</span><span><b>${stops}</b> places</span><span><b>${trip.collaborators.length}</b> ${trip.collaborators.length === 1 ? "traveller" : "travellers"}</span></div></div>${controls}</div>`.s;
  }
  return h`<div class="book-chapter"><header><b>FLIPWANDER</b><span>${trip.title}</span></header><div class="chapter-title"><p class="kicker">${days.length > 1 ? "Days " + (days[0] + 1) + " to " + (days[days.length - 1] + 1) : "Day " + (days[0] + 1)}</p><h1>Days worth <em>remembering.</em></h1></div>
    <div class="chapter-grid n${days.length}">${days.map(d => { const day = trip.days[d], date = FW.formatDate(FW.dayIso(trip, d)); return h`<button type="button" class="day-tile" data-act="open-day" data-day="${d}">${dayMosaic(day)}<span class="tile-copy"><span class="kicker">Day ${d + 1}${date && " / " + date}</span><b>${day.title}</b><small>${plural(day.stops.length, "place")}</small></span></button>`; })}</div>${controls}</div>`.s;
}
function renderBook(view, trip) {
  if (state.activeDayIndex >= 0) return renderDaily(view, trip);
  state.bookPageIndex = Math.max(0, Math.min(state.bookPageIndex, getBookPages(trip).length - 1));
  view.innerHTML = '<div id="book" class="book">' + bookPageHtml(trip, state.bookPageIndex) + "</div>";
  getBookPages(trip)[state.bookPageIndex].forEach(d => expectWeather(trip, d));
  attachFluidSwipe($("#book"));
}
function dayPageHtml(trip, i, attrs = "") {
  const day = trip.days[i], rows = FW.daySchedule(day.stops), written = bookNotes(trip, i), total = FW.dayTotals(day.stops), date = FW.formatDate(FW.dayIso(trip, i), { weekday: "long", day: "numeric", month: "long" });
  return h`<div class="daily-bar"><button type="button" class="btn small" data-act="book-days">${icon("layout-grid")} Days</button><span class="muted small">Day ${i + 1} of ${trip.days.length}</span><span class="btn-row"><button type="button" class="btn small" data-act="go" data-view="edit">${icon("pencil")} Edit</button><button type="button" class="icon-btn" data-act="book-day" data-step="-1" aria-label="${i ? "Previous day" : "Back to the cover"}">${icon("chevron-left")}</button><button type="button" class="icon-btn" data-act="book-day" data-step="1" ${i < trip.days.length - 1 ? "" : raw("disabled")} aria-label="Next day">${icon("chevron-right")}</button></span></div>
    <div ${raw(attrs || 'class="daily"')}><aside><div class="day-tile hero">${dayMosaic(day)}<span class="tile-copy"><span class="kicker">Day ${i + 1}${date && " / " + date}</span><b>${day.title}</b><small>${plural(day.stops.length, "place")}${total.minutes > 0 && " · " + FW.formatDuration(total.minutes) + " travelling"}</small></span></div>
      ${day.editorialNote && h`<p class="standfirst">${day.editorialNote}</p>`}<p>${weatherChip(trip, i)}</p><button type="button" class="btn" data-act="day-on-map" data-day="${i}">${icon("map")} See this day on the map</button></aside>
    <section>${written.before}${rows.length ? rows.map((r, n) => { const s = r.stop, next = rows[n + 1]; return h`<article class="story" data-story="${s.id}"><button type="button" class="story-photo" data-act="open-stop" data-stop="${s.id}" tabindex="-1" aria-hidden="true">${photo(stopPhoto(s), s.category)}</button><div><p class="kicker">${s.arrived ? h`<span class="ink">${s.arrived.slice(11)}</span>` : FW.formatTime(r.start)}${s.cost > 0 && " · " + money(trip, s.cost)}</p><h2><button type="button" data-act="open-stop" data-stop="${s.id}">${s.name}</button></h2>${(s.notes || s.summary) && h`<p class="story-text">${s.notes || s.summary}</p>`}</div></article>${written.after.get(s.id)}
      ${next && h`<a class="story-leg" href="${FW.directionsUrl(s, next.stop, s.transitModeToNext)}" target="_blank" rel="noopener">${icon(MODES[s.transitModeToNext].icon)}<span>${r.leg ? FW.formatDuration(r.leg.minutes) + (r.leg.km ? " · " + r.leg.km + " km · " : " · ") + r.leg.label : "Directions"}</span>${icon("external-link")}</a>`}`; }) : h`<div class="empty">${icon("book-open")}<h2>A blank chapter</h2><p>Nothing is planned for this day yet.</p><button type="button" class="btn primary" data-act="go" data-view="edit">Plan this day</button></div>`}
      ${i < trip.days.length - 1 && h`<button type="button" class="next-day" data-act="book-day" data-step="1"><span class="kicker">Next chapter</span><b>${trip.days[i + 1].title}</b>${icon("arrow-right")}</button>`}</section></div>`.s;
}
function renderDaily(view, trip) {
  view.innerHTML = dayPageHtml(trip, state.activeDayIndex, `id="book" class="daily"`);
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
/** What lies one step away: the page now, the page after, and how to get there. Null at either end of the book. */
function leafAt(dir, el) {
  const trip = activeTrip();
  if (state.activeDayIndex < 0) {
    const page = state.bookPageIndex || 0, to = page + dir;
    if (to < 0 || to >= getBookPages(trip).length) return null;
    return { cur: bookPageHtml(trip, page), tgt: bookPageHtml(trip, to), commit: () => go({ bookPageIndex: to }, { scroll: false, replace: true }) };
  }
  const to = state.activeDayIndex + dir;
  if (to >= trip.days.length) return null;
  // A day is longer than the screen, so the part in view turns, bars left out, and the next day starts at its top.
  const view = $("#view"), r = view.getBoundingClientRect(), css = getComputedStyle(view), pad = k => parseFloat(css[k]), at = el.getBoundingClientRect(), roof = $("#top").getBoundingClientRect().bottom;
  const sheet = (html, top) => `<div class="leaf"><div style="position:absolute;top:${top}px;left:${r.left + pad("paddingLeft")}px;width:${r.width - pad("paddingLeft") - pad("paddingRight")}px">${html}</div></div>`;
  const now = view.innerHTML.replace(/ id="book"/, "");
  return {
    cur: sheet(now, r.top + pad("paddingTop") - roof),
    tgt: sheet(to < 0 ? '<div class="book">' + bookPageHtml(trip, 0) + "</div>" : dayPageHtml(trip, to), pad("paddingTop")),
    box: { left: -at.left + "px", top: roof - at.top + "px", width: document.documentElement.clientWidth + "px", height: innerHeight - roof + "px" },
    commit: () => go(to < 0 ? { activeDayIndex: -1, bookPageIndex: 0 } : { activeDayIndex: to }, { replace: to >= 0 })
  };
}
/** Turn one page. Sideways is the way of a book; a pull up or down at the end of a day flips over the top. */
function turnPage(dir, sideways = true) {
  // A second tap does not wait: the page still turning lands at once.
  if (liveFold) liveFold.finish(); else if (bookFlipping) return;
  const el = $("#book"), leaf = el && leafAt(dir, el);
  if (!leaf) return;
  if (calmMotion()) return leaf.commit();
  createFold(el, leaf, dir, sideways).release(1, 0, leaf.commit);
}
on({
  "book-page": el => turnPage(Number(el.dataset.step)),
  "book-day": el => turnPage(Number(el.dataset.step)),
  "book-days": () => closeDay(),
  "open-day": el => openDay(el, Number(el.dataset.day)),
  "day-on-map": el => go({ activeView: "map", mapScope: Number(el.dataset.day) })
});
document.addEventListener("keydown", e => {
  if (openDialogs.length || state.activeView !== "flip" || !["ArrowLeft", "ArrowRight"].includes(e.key) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  turnPage(e.key === "ArrowRight" ? 1 : -1);
});

/** Two frames on, whatever was just changed is on the screen. */
const afterPaint = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
/**
 * Half a page folds over a line through the middle: an upright line when turning sideways, a level one when flipping up or down.
 * Next lifts the right (or lower) half and lays it to the left (or up). Previous does the opposite.
 */
function createFold(el, { cur, tgt, box }, dir, sideways) {
  const next = dir > 0, overlay = document.createElement("div");
  overlay.className = "fold"; overlay.inert = true; overlay.setAttribute("aria-hidden", "true");
  if (box) Object.assign(overlay.style, box);
  // first: the left or upper half. Each half shows its own part of a whole page.
  const half = (first, html, flap) => {
    const place = sideways ? `top:0;height:100%;width:50%;left:${first ? 0 : "50%"}` : `left:0;width:100%;height:50%;top:${first ? 0 : "50%"}`;
    const page = sideways ? `top:0;height:100%;width:200%;left:${first ? 0 : "-100%"}` : `left:0;width:100%;height:200%;top:${first ? 0 : "-100%"}`;
    const hinge = sideways ? (first ? "right center" : "left center") : first ? "center bottom" : "center top";
    return `${flap ? `<div class="fold-cast" style="${place};transform-origin:${hinge}"></div>` : ""}<div class="fold-half${flap ? " fold-flap" : ""}" style="${place};transform-origin:${hinge}"><div class="fold-page" style="${page}">${html}</div><i></i></div>`;
  };
  // Both faces of the turning half are ready before it moves, so nothing flickers halfway.
  overlay.innerHTML = half(true, next ? cur : tgt) + half(false, next ? tgt : cur) + half(!next, cur, true) + half(next, tgt, true);
  const [first, second, frontCast, front, backCast, back] = overlay.children, shade = (node, a) => { node.lastElementChild.style.opacity = a; };
  const covered = next ? second : first, landing = next ? first : second;
  // The lifted edge always comes towards the reader.
  const sign = (sideways ? -1 : 1) * (next ? 1 : -1), turn = (node, deg) => { node.style.transform = `${sideways ? "rotateY" : "rotateX"}(${deg}deg)`; };
  el.appendChild(overlay);
  fillWeather(overlay); fillLogPhotos(overlay);

  const update = raw => {
    const p = Math.max(0, Math.min(1, raw)), rising = p <= .5, t = rising ? p * 2 : p * 2 - 1;
    front.style.visibility = rising ? "" : "hidden";
    // Until its turn the back lies ready, drawn but too faint to see, so it never appears blank halfway.
    back.style.opacity = rising ? .001 : 1;
    // The shadow comes and goes with the height of the page, so nothing vanishes when it lies flat.
    frontCast.style.opacity = rising ? Math.min(1, t * 2) : 0; backCast.style.opacity = rising ? 0 : Math.min(1, (1 - t) * 2);
    turn(front, sign * t * 89.5); turn(frontCast, sign * t * 89.5); shade(front, t * .26);
    turn(back, rising ? 0 : -sign * (1 - t) * 89.5); turn(backCast, -sign * (1 - t) * 89.5); shade(back, (1 - t) * .2);
    shade(covered, rising ? .3 * (1 - t) : 0); shade(landing, rising ? 0 : t * .18);
  };

  const move = Motion.spring(0, update);
  let turns = 0;
  const fold = {
    dir, sideways,
    get progress() { return move.x; },
    set: p => { bookFlipping = true; move.set(p); },
    /** Let go: 1 turns the page, 0 lays it back. velocity is in pages per second. */
    release(end, velocity, onDone) {
      bookFlipping = true; liveFold = fold; fold.onDone = onDone;
      const turn = ++turns;
      fold.finish = (flat = false) => {
        if (turn !== turns) return;
        turns++;
        // Someone who left the book meanwhile is not pulled back into it.
        const here = overlay.isConnected;
        move.stop(); bookFlipping = false; liveFold = null;
        // A flat page stays on top until the real one under it has been drawn.
        if (flat && end === 1) afterPaint(() => overlay.remove()); else overlay.remove();
        if (end === 1 && here && onDone) onDone();
      };
      // The page first lies completely flat on the screen. Only then is it exchanged, so nothing moves at the end.
      move.to(end, { velocity, response: .38, precision: .0005, done: () => afterPaint(() => fold.finish(true)) });
    },
    /** A finger on a turning page holds it where it is. */
    hold() { turns++; move.stop(); liveFold = null; },
    remove() { turns++; move.stop(); bookFlipping = false; if (liveFold === fold) liveFold = null; overlay.remove(); }
  };
  update(0);
  return fold;
}

// ------------------------------------------------------------------ a day comes out of its tile
/**
 * The genie: a page pours out of a tile, and back into it. The edge far from the tile goes first, the near one is still held by it.
 * The page is cut into bands, and each band is pulled into the shape between two rows, so the sides run on as one curve.
 */
function createGenie(tile, html, top) {
  const view = $("#view"), r = view.getBoundingClientRect(), css = getComputedStyle(view), pad = k => parseFloat(css[k]), roof = Math.round($("#top").getBoundingClientRect().bottom);
  const W = document.documentElement.clientWidth, H = innerHeight - roof, overlay = document.createElement("div");
  overlay.className = "genie"; overlay.inert = true; overlay.setAttribute("aria-hidden", "true"); overlay.style.top = roof + "px";
  overlay.innerHTML = `<i></i><div class="genie-page"><div class="genie-band"><div class="leaf" style="top:${-roof}px;height:${innerHeight}px"><div style="position:absolute;top:${roof + top + pad("paddingTop")}px;left:${r.left + pad("paddingLeft")}px;width:${r.width - pad("paddingLeft") - pad("paddingRight")}px">${html}</div></div></div></div>`;
  const [scrim, page] = overlay.children, first = page.firstElementChild;
  // Whole steps of 8 px are whole dots on every screen, so the resting page is as sharp as the real one.
  const tall = Math.max(48, Math.ceil(H / 8 / 8) * 8), count = Math.ceil(H / tall);
  Object.assign(first.style, { width: W + "px", height: H + "px" });
  document.body.append(overlay);
  // What lies below the screen is left out of the copies.
  const low = $$(".daily > section > *", first).filter(x => x.getBoundingClientRect().top > innerHeight); low.forEach(x => x.replaceWith());
  first.style.height = tall + 1 + "px";
  const bands = [first];
  for (let n = 1; n < count; n++) { const b = first.cloneNode(true), leaf = b.firstElementChild; leaf.style.top = -roof - n * tall + "px"; bands.push(b); }
  page.append(...bands.slice(1));
  fillWeather(overlay); fillLogPhotos(overlay);
  const from = tile, upward = from.top + from.height / 2 > H / 2;
  const ease = (p, late, d) => { const q = Math.max(0, Math.min(1, p * (1 + late) - late * d)); return q * q * (3 - 2 * q); };
  /** Where the row at this height of the page is now: left, right and how far down. */
  const row = (y, p) => {
    const u = y / H, d = upward ? Math.min(1, u) : Math.max(0, 1 - u), a = ease(p, .9, d), b = ease(p, .5, d);
    return { l: from.left * (1 - a), r: (from.left + from.width) * (1 - a) + W * a, y: (from.top + u * from.height) * (1 - b) + y * b };
  };
  const update = raw => {
    const p = Math.max(0, Math.min(1, raw));
    page.style.opacity = Math.min(1, p / .14); scrim.style.opacity = Math.min(1, p * 2) * .3;
    bands.forEach((band, n) => {
      const a = row(n * tall, p), b = row((n + 1) * tall, p), w = a.r - a.l, D = w / (b.r - b.l), y = Math.max(a.y + .5, b.y);
      band.style.transform = `matrix3d(${w / W},0,0,0,${(b.l * D - a.l) / tall},${(y * D - a.y) / tall},0,${(D - 1) / tall},0,0,1,0,${a.l},${a.y},0,1)`;
    });
  };
  return { overlay, update };
}
/** Run a genie from 0 (the tile) to 1 (the page), or back. A tap meanwhile finishes it at once. */
function playGenie({ overlay, update }, end, onDone) {
  let over = false;
  const leave = soft => { if (!soft) return overlay.remove(); overlay.classList.add("is-gone"); setTimeout(() => overlay.remove(), 320); };
  const stop = () => { over = true; move.stop(); bookFlipping = false; if (liveFold === run) liveFold = null; };
  const run = {
    genie: true, to: null, get progress() { return move.x; },
    finish(landed = false) { if (over) return; stop(); if (onDone) onDone(); if (end && landed) afterPaint(() => leave(true)); else leave(false); },
    hold() {}, remove() { if (over) return; stop(); overlay.remove(); }
  };
  const move = Motion.spring(1 - end, update);
  update(1 - end); bookFlipping = true; liveFold = run;
  move.to(end, { response: .5, precision: .005, done: () => end ? afterPaint(() => run.finish(true)) : run.finish() });
}
/** Where a tile is, measured from the bottom of the top bar. */
const tileBox = el => { const r = el.getBoundingClientRect(), roof = Math.round($("#top").getBoundingClientRect().bottom); return { left: r.left, top: r.top - roof, width: r.width, height: r.height }; };
function withPhotosNow(fn) { photosNow = true; try { return fn(); } finally { photosNow = false; } }
function openDay(el, day) {
  if (liveFold) liveFold.finish(); else if (bookFlipping) return;
  const trip = activeTrip(), show = () => { if (state.activeView === "flip" && activeTrip() === trip) withPhotosNow(() => go({ activeDayIndex: day })); };
  if (calmMotion() || state.activeView !== "flip" || !el.isConnected) return go({ activeView: "flip", activeDayIndex: day });
  playGenie(createGenie(tileBox(el), withPhotosNow(() => dayPageHtml(trip, day)), 0), 1, show);
}
/** Back to the page this day is on. The day goes into its own tile again. */
function closeDay() {
  if (liveFold) liveFold.finish();
  const trip = activeTrip(), day = state.activeDayIndex, home = { activeDayIndex: -1, bookPageIndex: Math.max(0, getBookPages(trip).findIndex(p => p.includes(day))) };
  if (calmMotion() || day < 0) return go(home);
  const now = $("#view").innerHTML.replace(/ id="book"/, ""), y = scrollY;
  withPhotosNow(() => go(home)); scrollTo({ top: 0, behavior: "instant" });
  const tile = $(`.day-tile[data-day="${day}"]`, $("#book"));
  if (tile) playGenie(createGenie(tileBox(tile), now, -y), 0);
}

/** The page follows the finger in the direction it moves, turns by where the flick was heading, and can be caught mid-turn. */
function attachFluidSwipe(el) {
  if (!el) return;
  const cover = state.activeDayIndex === -1;
  let startX = 0, startY = 0, delta = 0, tracking = false, sideways = null, fold = null, commit = null, grabbed = 0, reach = 240, atTop = false, atBottom = false, tilt = null, speed = null, quietUntil = 0;
  // Where there is no page to turn to, the leaf only leans with the finger.
  const lean = Motion.spring(0, d => { el.style.transform = !d || !tilt ? "" : tilt.x ? `perspective(1600px) rotateY(${d}deg)` : `perspective(1500px) rotateX(${d}deg) scale(${1 - Math.abs(d) * .0012})`; });
  const soft = d => Motion.rubberband(d * .4, 60);

  const begin = (x, y, t) => {
    // A day still growing out of its tile, or going back into it, is simply there at once.
    if (liveFold && liveFold.genie) { liveFold.finish(); return; }
    startX = x; startY = y; delta = 0; tilt = null; sideways = null; grabbed = 0;
    fold = liveFold;
    if (fold) { fold.hold(); grabbed = fold.progress; sideways = fold.sideways; commit = fold.onDone; }
    atTop = cover || scrollY <= 60;
    atBottom = cover || innerHeight + scrollY >= document.documentElement.scrollHeight - 110;
    speed = Motion.speedometer(); speed.add(x, y, t);
    lean.stop(); tracking = true;
  };
  const drag = (x, y, t) => {
    if (!tracking) return;
    const dx = x - startX, dy = y - startY;
    speed.add(x, y, t);
    if (sideways === null) {
      if (Math.hypot(dx, dy) < 8) return;
      sideways = Math.abs(dx) > Math.abs(dy);
    }
    delta = sideways ? dx : dy;
    reach = sideways ? Math.max(180, Math.min(420, el.clientWidth * .6)) : Math.max(180, Math.min(320, el.clientHeight * .45));
    if (calmMotion()) return;
    if (fold && grabbed) { fold.set(Math.max(0, Math.min(.98, grabbed - fold.dir * delta / reach))); return; }
    const dir = delta < 0 ? 1 : -1;
    if (!sideways && !cover) {
      if (innerWidth >= 768 || !(delta < -10 && atBottom || delta > 10 && atTop)) return;
      tilt = { x: false }; el.style.transformOrigin = delta < 0 ? "center bottom" : "center top";
      lean.set(-soft(delta));
      return;
    }
    if (fold && fold.dir !== dir) { fold.remove(); fold = null; }
    if (!fold) {
      if (lean.x) lean.set(0);
      const leaf = leafAt(dir, el);
      if (!leaf) { tilt = { x: sideways }; el.style.transformOrigin = sideways ? (delta < 0 ? "left center" : "right center") : ""; lean.set(sideways ? soft(delta) * .5 : -soft(delta) * .4); return; }
      fold = createFold(el, leaf, dir, sideways); commit = leaf.commit;
    }
    fold.set(Math.min(.98, Math.abs(delta) / reach));
  };
  const finish = (t, cancelled) => {
    if (!tracking) return;
    tracking = false;
    const speeds = cancelled ? { x: 0, y: 0 } : speed.read(t), v = sideways ? speeds.x : speeds.y;
    if (fold || Math.abs(delta) > 8) quietUntil = performance.now() + 400;
    if (fold) {
      const f = fold, pace = -f.dir * v / reach; fold = null;
      // Decide by where the page was heading, not only by where it was let go.
      const lands = f.progress + Motion.project(pace, .996), turn = !cancelled && lands > .35;
      f.release(turn ? 1 : 0, pace, commit);
      return;
    }
    if (lean.x) lean.to(0, { velocity: 0, response: .3, precision: .05 });
    if (cancelled || sideways === null) return;
    if (sideways) {
      const lands = delta + Motion.project(v, .996);
      if (calmMotion() && Math.abs(delta) > 16 && Math.abs(lands) > 90 && Math.sign(lands) === Math.sign(delta)) turnPage(delta < 0 ? 1 : -1);
    } else if (innerWidth < 768 && (!cover || calmMotion())) {
      // Scrolling fast to the end of a day must not turn it, so this one goes by distance only.
      if (delta < -90 && atBottom) turnPage(1, false); else if (delta > 90 && atTop) turnPage(-1, false);
    }
  };

  el.addEventListener("touchstart", e => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp); }, { passive: true });
  el.addEventListener("touchmove", e => { if (e.touches.length === 1) drag(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp); }, { passive: true });
  el.addEventListener("touchend", e => finish(e.timeStamp, false), { passive: true });
  el.addEventListener("touchcancel", e => finish(e.timeStamp, true), { passive: true });
  // The end of a swipe is not a tap on whatever lies under it.
  el.addEventListener("click", e => { if (performance.now() < quietUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
  if (!cover) return;
  // A mouse takes hold of the page the same way. Day pages keep the mouse for selecting text.
  el.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button) return;
    const move = m => drag(m.clientX, m.clientY, m.timeStamp), up = m => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); finish(m.timeStamp, m.type === "pointercancel"); };
    begin(e.clientX, e.clientY, e.timeStamp);
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });
  el.addEventListener("dragstart", e => e.preventDefault());
  el.addEventListener("click", e => { if (e.target.closest(".book-cover") && !e.target.closest("button")) turnPage(1); });
}
