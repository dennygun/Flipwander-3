/* Templates, icons, dialogs, toasts, event routing and browser history. */
"use strict";

// ------------------------------------------------------------------ templates: every value is escaped unless it came from h`` or raw()
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Html(String(s));
const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const part = v => v === null || v === undefined || v === false || v === true ? "" : v instanceof Html ? v.s : Array.isArray(v) ? v.map(part).join("") : escapeHtml(v);
const h = (strings, ...values) => new Html(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));
const icon = (name, cls = "") => raw('<svg class="ic ' + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + (FW_ICONS[name] || "") + "</svg>");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
/** onclick/onchange/onsubmit by name: data-act="name", data-change="name", data-submit="name". */
const actions = {};
const on = map => Object.assign(actions, map);
function route(type, attr) {
  document.addEventListener(type, ev => {
    const el = ev.target.closest && ev.target.closest("[data-" + attr + "]");
    if (!el || el.disabled) return;
    const fn = actions[el.dataset[attr]];
    if (!fn) return;
    if (type === "submit") ev.preventDefault();
    // A day still turning lands first, so whatever is tapped next starts from the day that was chosen.
    if (type === "click" && liveFold && liveFold.to !== undefined) liveFold.finish();
    try {
      const r = fn(el, ev);
      if (r && r.catch) r.catch(reportError);
    } catch (e) { reportError(e); }
  });
}
function reportError(e) { console.error(e); toast("Something went wrong: " + (e && e.message || e)); }
route("click", "act"); route("change", "change"); route("submit", "submit"); route("input", "input");

// ------------------------------------------------------------------ toast
let toastTimer = 0;
function toast(message, { action = "", onAction = null, sticky = false } = {}) {
  const el = $("#toast");
  el.innerHTML = h`<span>${message}</span>${action ? h`<button type="button" class="toast-action">${action}</button>` : ""}`.s;
  // A modal dialog covers everything outside it, so the toast moves inside the top one.
  (openDialogs.length ? openDialogs[openDialogs.length - 1].el : document.body).appendChild(el);
  el.classList.add("is-on");
  const hide = () => { el.classList.remove("is-on"); document.body.appendChild(el); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, sticky ? 12000 : action ? 8000 : 3600);
  if (action) $("button", el).onclick = () => { clearTimeout(toastTimer); hide(); onAction(); };
}

// ------------------------------------------------------------------ dialogs (native <dialog>: focus stays inside, Escape closes)
const openDialogs = [];
/** size: sm | md | lg | page. guard: ask before throwing away edits. */
function openDialog({ title, eyebrow = "", body, size = "md", guard = false, cls = "", onClose = null }) {
  const el = document.createElement("dialog");
  el.className = "dlg dlg-" + size + " " + cls;
  el.setAttribute("aria-label", title);
  el.innerHTML = h`<div class="dlg-box"><header class="dlg-head"><div>${eyebrow && h`<p class="eyebrow">${eyebrow}</p>`}<h2>${title}</h2></div>
    <button type="button" class="icon-btn" data-act="dialog-close" aria-label="Close">${icon("x")}</button></header><div class="dlg-body">${body}</div></div>`.s;
  document.body.appendChild(el);
  let dirty = false, downOnBackdrop = false;
  const dlg = {
    el, guard, isDirty: () => guard && dirty,
    async tryClose() { if (guard && dirty && !(await confirmDialog("Discard your changes?", "What you typed here has not been saved.", "Discard"))) return; dlg.close(); },
    close() {
      const i = openDialogs.indexOf(dlg);
      if (i < 0) return;
      openDialogs.splice(i, 1);
      if (el.contains($("#toast"))) (openDialogs.length ? openDialogs[openDialogs.length - 1].el : document.body).appendChild($("#toast"));
      motion.leave();
      el.close(); el.remove();
      if (openDialogs.length) openDialogs[openDialogs.length - 1].el.classList.remove("is-behind");
      if (!openDialogs.length) document.documentElement.classList.remove("has-dialog");
      if (onClose) onClose();
    }
  };
  el.addEventListener("input", () => { dirty = true; });
  el.addEventListener("cancel", e => { e.preventDefault(); dlg.tryClose(); });
  el.addEventListener("mousedown", e => { downOnBackdrop = e.target === el; });
  el.addEventListener("click", e => { if (e.target === el && downOnBackdrop) dlg.tryClose(); });
  if (openDialogs.length) topDialog().el.classList.add("is-behind");
  openDialogs.push(dlg);
  document.documentElement.classList.add("has-dialog");
  el.showModal();
  const motion = presentDialog(el, { onPull: () => dlg.tryClose(), mayLeave: () => !(guard && dirty) });
  const focus = $("[data-autofocus]", el);
  if (focus && matchMedia("(hover: hover)").matches) focus.focus();
  // One history entry per open dialog. An entry left by a dialog closed with its own button is used again.
  try { if (!(history.state && history.state.dialog >= openDialogs.length)) history.pushState({ ...position(), dialog: openDialogs.length }, ""); } catch (e) {}
  return dlg;
}
const topDialog = () => openDialogs[openDialogs.length - 1];
const closeDialog = () => { const d = topDialog(); if (d) d.close(); };
const closeAllDialogs = () => { while (openDialogs.length) closeDialog(); };
on({ "dialog-close": el => { const d = openDialogs.find(x => x.el.contains(el)); if (d) d.tryClose(); } });
function confirmDialog(title, text, yes = "OK", { danger = true } = {}) {
  return new Promise(resolve => {
    let answer = false;
    const d = openDialog({
      title, size: "sm", onClose: () => resolve(answer),
      body: h`<p class="muted">${text}</p><div class="btn-row end"><button type="button" class="btn" data-act="dialog-close">Cancel</button><button type="button" class="btn ${danger ? "danger" : "primary"}" data-yes>${yes}</button></div>`
    });
    $("[data-yes]", d.el).onclick = () => { answer = true; d.close(); };
  });
}

// ------------------------------------------------------------------ browser history: the phone's Back button closes dialogs and returns to the last screen
const position = () => ({ fw: 1, view: state.activeView, day: state.activeDayIndex, page: state.bookPageIndex, trip: state.activeTripId, scope: state.mapScope });
const samePosition = (a, b) => ["view", "day", "page", "trip", "scope"].every(k => a[k] === b[k]);
/** The current entry follows changes made without moving to another screen, such as adding a day. */
const syncHistory = () => { try { history.replaceState({ ...position(), dialog: history.state ? history.state.dialog : 0 }, ""); } catch (e) {} };
/** Change screen. patch keys are state fields. */
function go(patch, { scroll = true, replace = false } = {}) {
  const before = position();
  Object.assign(state, patch);
  clampPosition();
  savePosition();
  const after = position();
  try { if (!samePosition(before, after)) history[replace || (history.state && history.state.dialog) ? "replaceState" : "pushState"](after, ""); } catch (e) {}
  render();
  if (scroll) window.scrollTo({ top: 0 });
}
window.addEventListener("popstate", e => {
  const d = topDialog();
  if (d) { if (d.isDirty()) history.pushState({ ...position(), dialog: openDialogs.length }, ""); d.tryClose(); return; }
  const s = e.state;
  if (!s || !s.fw) return;
  // A dialog closed by its own button leaves an entry behind: skip it.
  // Switching days inside Plan or Map is not a step of its own either.
  const here = position(), sameScreen = s.view === here.view && s.trip === here.trip && ["today", "edit", "map"].includes(s.view);
  if (s.dialog || sameScreen || samePosition(s, here)) { history.back(); return; }
  Object.assign(state, { activeView: s.view, activeDayIndex: s.day, bookPageIndex: s.page, activeTripId: s.trip, mapScope: s.scope, flipDirection: "none" });
  clampPosition(); savePosition(); render(); window.scrollTo({ top: 0 });
});

// ------------------------------------------------------------------ small shared pieces
const money = (trip, n) => FW.formatMoney(n, trip.currency, trip.currencySymbol);
const CATEGORY_ICONS = { "Sightseeing": { icon: "landmark" }, "Food & Drink": { icon: "utensils" }, "Activity": { icon: "ticket" }, "Stay": { icon: "bed-double" }, "Shopping": { icon: "shopping-bag" }, "Transit": { icon: "train-front" }, "Other": { icon: "circle-dollar-sign" } };
const MODES = { transit: { icon: "train-front", label: "Transit" }, drive: { icon: "car", label: "Drive" }, walk: { icon: "footprints", label: "Walk" } };
const categoryIcon = c => icon((CATEGORY_ICONS[c] || CATEGORY_ICONS.Sightseeing).icon);
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
const options = (list, selected) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h`<option value="${v}" ${v === selected ? raw("selected") : ""}>${l}</option>`; });
const checked = v => v ? raw("checked") : "";
/** Photo with the category icon behind it, which shows when there is no photo or it fails to load. */
// While a page lands, photos already on screen are drawn in the same frame instead of a moment later.
let photosNow = false;
function photo(url, category = "Sightseeing", { eager = false, alt = "" } = {}) {
  return h`<span class="photo">${categoryIcon(category)}${url ? h`<img src="${url}" alt="${alt}" ${raw(photosNow ? 'decoding="sync"' : eager ? 'decoding="async"' : 'loading="lazy" decoding="async"')}>` : ""}</span>`;
}
document.addEventListener("error", e => {
  const img = e.target;
  if (!img || img.tagName !== "IMG") return;
  const url = img.getAttribute("src");
  if (img.closest(".photo")) img.remove();
  if (url && navigator.onLine) photoFailed(url);
}, true);

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const fileSlug = trip => trip.title.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "trip";
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const t = document.createElement("textarea");
    t.value = text; (topDialog() ? topDialog().el : document.body).appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {}
    t.remove(); return ok;
  }
}
const field = (label, control, hint = "") => h`<label class="field"><span>${label}</span>${control}${hint && h`<small>${hint}</small>`}</label>`;
const formData = el => Object.fromEntries(new FormData(el));

// ------------------------------------------------------------------ rendering
let renderWaiting = false;
const typing = () => { const a = document.activeElement; return Boolean(a && a.closest("#view") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
/** Redraw after a background change, but never under someone who is typing or turning a page. */
function renderWhenIdle() {
  if (!typing() && !bookFlipping && !document.querySelector(".is-dragging")) { renderWaiting = false; const y = scrollY; photosNow = true; try { render(); } finally { photosNow = false; } window.scrollTo(0, y); return; }
  if (renderWaiting) return;
  renderWaiting = true;
  const retry = setInterval(() => { if (typing() || bookFlipping) return; clearInterval(retry); if (renderWaiting) renderWhenIdle(); }, 800);
}

// ------------------------------------------------------------------ edge glow
const glowing = new Map();
let glowGone = 0;
/** Light around the screen while something loads. Short waits stay dark, and no wait keeps it on for more than 10 seconds. */
function glow(key, on, { delay = 250 } = {}) {
  const el = $("#glow");
  if (!on) { clearTimeout(glowing.get(key)); glowing.delete(key); return drawGlow(el); }
  if (glowing.has(key)) return;
  const lit = () => { glowing.set(key, setTimeout(() => glow(key, false), 10000)); el.dataset[key] = ""; drawGlow(el); };
  if (delay) glowing.set(key, setTimeout(lit, delay)); else lit();
}
function drawGlow(el) {
  Object.keys(el.dataset).forEach(k => { if (!glowing.has(k)) delete el.dataset[k]; });
  const on = Object.keys(el.dataset).length > 0;
  if (on === el.classList.contains("is-on") && !el.classList.contains("is-first")) return;
  clearTimeout(glowGone); el.classList.remove("is-first", "is-aside");
  if (on) {
    el.hidden = false;
    // An open sheet covers the page, so the light moves in front of it.
    if (openDialogs.length && el.showPopover && !el.matches(":popover-open")) el.showPopover();
    void el.offsetWidth;
  } else glowGone = setTimeout(() => { if (el.hidePopover && el.matches(":popover-open")) el.hidePopover(); el.hidden = true; }, 800);
  el.classList.toggle("is-on", on);
}
async function glowWhile(key, work) {
  glow(key, true);
  try { return await work; } finally { glow(key, false); }
}
/** Opening the app: one calm turn of light, and longer while the first photo is still on its way. */
function glowAtStart() {
  glow("start", true, { delay: 0 });
  const seen = [...document.querySelectorAll("#view img")].find(img => { const r = img.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; });
  const picture = !seen || seen.complete ? null : new Promise(ok => { seen.addEventListener("load", ok); seen.addEventListener("error", ok); });
  const done = () => { removeEventListener("pointerdown", aside, true); glow("start", false); };
  // A finger on the screen matters more than the light: it stops at once.
  const aside = () => { done(); $("#glow").classList.add("is-aside"); };
  addEventListener("pointerdown", aside, true);
  Promise.all([new Promise(ok => setTimeout(ok, 1100)), picture]).then(done);
}

// ------------------------------------------------------------------ small touches
/** A strip that scrolls sideways fades on the side where there is more. */
function fadeEdges(el) {
  const update = () => { const x = Math.abs(el.scrollLeft), rest = el.scrollWidth - el.clientWidth - x; el.classList.toggle("more-left", x > 4); el.classList.toggle("more-right", rest > 4); };
  update(); if (el.faded) return; el.faded = true;
  el.addEventListener("scroll", () => { el.classList.add("is-moving"); update(); }, { passive: true });
}
window.addEventListener("resize", () => $$(".tabs-scroll, .strip").forEach(el => el.dispatchEvent(new Event("scroll"))));
/** Leaves a copy of an icon behind that blurs away, so the original can be replaced at once. */
function iconOut(svg) {
  const r = svg && svg.getBoundingClientRect();
  if (!r || !r.width) return;
  const copy = svg.cloneNode(true), s = getComputedStyle(svg);
  copy.classList.add("icon-out"); copy.classList.remove("icon-in");
  Object.assign(copy.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", color: s.color, strokeWidth: s.strokeWidth, opacity: s.opacity });
  document.body.append(copy); setTimeout(() => copy.remove(), 260);
}
/** Runs draw(), which fills el with the named icon, and blends from the icon that was there. */
function swapIcon(el, name, draw) {
  const old = el.dataset.icon, changed = old && old !== name;
  if (changed) iconOut($("svg", el));
  draw(); el.dataset.icon = name;
  const svg = $("svg", el);
  if (changed && svg) svg.classList.add("icon-in");
}
