/* Sharing: links, short cloud links, files, calendar and print. The travel wallet never leaves the account. */
"use strict";

const b64url = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const fromB64url = text => { const b = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const appUrl = () => location.href.split("#")[0];

async function longLink(trip, budget) {
  const c = FW.shareableTrip(trip, { budget });
  // Photos are found again on the other device, so their long addresses stay out of the link.
  c.days.forEach(d => d.stops.forEach(s => { ["image", "wallpaperImage", "wallpaperImagePage", "wallpaperImageSource", "wallpaperImageCreator", "wallpaperImageLicense"].forEach(k => delete s[k]); }));
  const bytes = new TextEncoder().encode(JSON.stringify(c));
  if (typeof CompressionStream === "undefined") return appUrl() + "#trip=" + b64url(bytes);
  return appUrl() + "#t3=" + b64url(await pipe(bytes, new CompressionStream("deflate-raw")));
}
/** The compact list format of links made by earlier versions (#t2=). */
const fromTuple = a => ({
  id: a[0], title: a[1], subtitle: a[2], dates: a[3], startDate: a[4], currency: a[5], currencySymbol: a[6], coverImage: a[7], collaborators: a[8],
  days: (a[9] || []).map((d, i) => ({ id: "d" + (i + 1), title: d[0], editorialNote: d[1], stops: (d[2] || []).map((s, n) => ({ id: "s" + (i + 1) + "_" + (n + 1), name: s[0], time: s[1], category: s[2], lat: s[3], lng: s[4], cost: s[5], notes: s[6], transitModeToNext: s[7], image: s[8] })) })),
  checklist: (a[10] || []).map((c, i) => ({ id: "ck_" + i, text: c[0], category: c[1], done: Boolean(c[2]) })),
  expenses: (a[11] || []).map((e, i) => ({ id: "ex_" + i, title: e[0], amount: e[1], category: e[2] }))
});
async function readLink(hash) {
  const [, kind, value] = hash.match(/^#(s|t2|t3|trip|tripz)=(.+)$/) || [];
  if (!kind) return null;
  if (kind === "s") {
    const dot = value.lastIndexOf("."), project = dot > 0 ? value.slice(0, dot) : firebaseConfig().projectId, id = value.slice(dot + 1).trim();
    let doc;
    try { doc = await getJson("https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(project) + "/databases/(default)/documents/shares/" + encodeURIComponent(id)); }
    catch (e) { throw new Error(!navigator.onLine ? "You are offline. Open the link again when you have a connection." : /40[34]/.test(e.message) ? "This link was removed by its owner, or it is not complete." : "The shared journey could not be loaded. Try again in a moment."); }
    return JSON.parse(doc.fields.data.stringValue);
  }
  try {
    let bytes = fromB64url(value);
    if (kind !== "trip") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return kind === "t2" ? fromTuple(data) : data;
  } catch (e) { throw new Error("This link is not complete. Ask for it again, and copy all of it."); }
}
async function openSharedLink() {
  const hash = location.hash;
  if (!/^#(s|t2|t3|trip|tripz)=/.test(hash)) return;
  history.replaceState(position(), "", location.pathname + location.search);
  try { offerTrip(await glowWhile("link", readLink(hash)), "Someone shared a journey"); } catch (e) { toast(e.message, { sticky: true }); }
}

let offered = null;
/** Show an incoming journey and ask before it touches anything saved here. */
function offerTrip(rawTrip, eyebrow) {
  const trip = hydrateTrips([rawTrip])[0];
  if (!trip) throw new Error("This is not a FlipWander journey.");
  trip.travelWallet = eyebrow === "From a file" ? trip.travelWallet : [];
  const mine = findTrip(trip.id);
  if (mine && FW.same(FW.shareableTrip(mine), FW.shareableTrip(trip))) { go({ activeTripId: trip.id, activeView: "flip", activeDayIndex: -1, bookPageIndex: 0 }); return toast("You already have this journey"); }
  offered = trip;
  openDialog({
    title: trip.title, eyebrow, body: h`<div class="offer">${mosaic(trip, 3)}<p class="muted">${trip.dates || plural(trip.days.length, "day")} · ${plural(trip.days.reduce((n, d) => n + d.stops.length, 0), "place")}</p>
      <ol class="small">${trip.days.slice(0, 8).map(d => h`<li>${d.title}</li>`)}</ol>${trip.days.length > 8 && h`<p class="small muted">and ${trip.days.length - 8} more days</p>`}</div>
      ${mine ? h`<div class="notice">${icon("triangle-alert")}<p>You already have a different version of this journey.</p></div><div class="btn-row end"><button type="button" class="btn" data-act="accept-trip" data-how="copy">Keep both</button><button type="button" class="btn primary" data-act="accept-trip" data-how="replace">Replace mine</button></div>`
        : h`<div class="btn-row end"><button type="button" class="btn" data-act="dialog-close">Not now</button><button type="button" class="btn primary" data-act="accept-trip" data-how="add">Add to my journeys</button></div>`}`
  });
}
on({
  "accept-trip": el => {
    const t = offered, how = el.dataset.how, mine = findTrip(t.id);
    closeAllDialogs();
    undoable(how === "replace" ? "Journey replaced. Your wallet was kept." : "Added to your journeys", () => {
      if (how === "copy") { t.id = "trip_" + Date.now(); t.title += " (shared)"; }
      // The other person's copy never holds your log, so yours is carried over.
      if (how === "replace" && mine) { const was = new Map(mine.days.flatMap(d => d.stops).map(s => [s.id, s])); t.log = mine.log; t.days.forEach(d => d.stops.forEach(s => { const o = was.get(s.id); if (o) for (const k of ["arrived", "left", "visited"]) if (o[k]) s[k] = o[k]; })); }
      if (how === "replace" && mine) state.trips[state.trips.indexOf(mine)] = { ...t, travelWallet: mine.travelWallet.length ? mine.travelWallet : t.travelWallet, expenses: t.expenses.length ? t.expenses : mine.expenses, budgetTarget: mine.budgetTarget || 0 };
      else state.trips.unshift(t);
      Object.assign(state, { activeTripId: t.id, activeView: "flip", activeDayIndex: -1, bookPageIndex: 0 });
    });
  }
});

// ------------------------------------------------------------------ share dialog
const shareRef = id => fbDb.collection("shares").doc(id);
const shortId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => "abcdefghijkmnpqrstuvwxyz23456789"[n % 32]).join("");
function openShare() {
  const trip = activeTrip(), link = prefs.shares[trip.id];
  openDialog({
    title: "Share this journey", eyebrow: trip.title, body: h`<p>Anyone with the link gets their own copy of the plan, map and checklist. Your wallet, booking codes and log are never included.</p>
      ${trip.expenses.length > 0 && h`<label class="check-line"><input type="checkbox" id="shareBudget" ${checked(link && link.budget)}> Include the expenses</label>`}
      ${signedIn() ? "" : h`<p class="small muted">${icon("user")} <button type="button" class="link" data-act="account">Sign in</button> to get a short link that you can update or switch off later.</p>`}
      <div class="btn-row"><button type="button" class="btn primary" data-act="share-link">${icon("share-2")} ${link && signedIn() ? "Update and share link" : "Share link"}</button><button type="button" class="btn" data-act="export-trip">${icon("download")} Save as file</button></div>
      <p id="shareResult" class="link-box" hidden></p>
      ${link && signedIn() && h`<p class="small muted">Shared on ${new Date(link.at).toLocaleDateString()}. People who already added it keep their copy. <button type="button" class="link" data-act="stop-share">Stop sharing</button></p>`}
      ${signedIn() && h`<p class="small"><button type="button" class="link" data-act="my-links">See all my shared links</button></p>`}`
  });
}
on({
  share: openShare,
  "share-link": async el => {
    const trip = activeTrip(), box = $("#shareBudget"), budget = Boolean(box && box.checked);
    el.disabled = true;
    let url = "";
    try {
      if (signedIn() && navigator.onLine) {
        const id = prefs.shares[trip.id] ? prefs.shares[trip.id].id : shortId();
        try {
          await shareRef(id).set({ data: JSON.stringify(FW.shareableTrip(trip, { budget })), sharedAt: new Date().toISOString(), ownerUid: state.user.uid });
          prefs.shares[trip.id] = { id, at: new Date().toISOString(), budget }; savePrefs();
          url = appUrl() + "#s=" + firebaseConfig().projectId + "." + id;
        } catch (e) { console.warn("Short link failed:", e); toast("The short link did not work, so here is a longer one"); }
      }
      if (!url) url = await longLink(trip, budget);
    } finally { el.disabled = false; }
    const out = $("#shareResult"); if (out) { out.hidden = false; out.textContent = url; }
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: trip.title, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
    toast(await copyText(url) ? "Link copied" : "Select the link below to copy it");
  },
  "stop-share": async () => {
    const trip = activeTrip(), link = prefs.shares[trip.id];
    await shareRef(link.id).delete(); delete prefs.shares[trip.id]; savePrefs(); closeDialog(); toast("The link no longer works");
  },
  "my-links": async () => {
    const d = openDialog({ title: "Shared links", body: h`<p class="muted">Loading…</p>` }), box = $(".dlg-body", d.el);
    let docs;
    try { docs = (await fbDb.collection("shares").where("ownerUid", "==", state.user.uid).get()).docs; }
    catch (e) { box.innerHTML = h`<p>Your links could not be loaded. ${e.message}</p>`.s; return; }
    const rows = docs.map(x => { let t = {}; try { t = JSON.parse(x.data().data); } catch (e) {} return { id: x.id, title: t.title || "Journey", at: x.data().sharedAt || "", wallet: (t.travelWallet || []).length }; }).sort((a, b) => b.at.localeCompare(a.at));
    box.innerHTML = (rows.length ? h`<p class="small muted">Anyone who has one of these links can open it. Links marked “booking codes” were made by an earlier version that included your wallet. Remove those.</p><ul class="rows">${rows.map(r => h`<li><span class="grow"><b>${r.title}</b><small>${r.at && new Date(r.at).toLocaleDateString()} · ${r.id}${r.wallet > 0 && h` · <strong class="bad">booking codes</strong>`}</small></span><button type="button" class="btn small" data-act="remove-link" data-id="${r.id}">Remove</button></li>`)}</ul>` : h`<p class="muted">You have no shared links.</p>`).s;
  },
  "remove-link": async el => {
    el.disabled = true;
    try { await shareRef(el.dataset.id).delete(); } catch (e) { el.disabled = false; throw e; }
    for (const [k, v] of Object.entries(prefs.shares)) if (v.id === el.dataset.id) delete prefs.shares[k];
    savePrefs(); el.closest("li").remove(); toast("Link removed");
  },
  "export-trip": () => { const t = activeTrip(), box = $("#shareBudget"); download(fileSlug(t) + ".json", JSON.stringify(FW.shareableTrip(t, { budget: Boolean(box && box.checked) }), null, 1), "application/json"); toast("Saved. Open it in FlipWander with Import."); },
  ics: () => { const t = activeTrip(); if (!FW.tripStart(t)) { openTripForm(t); return toast("Set the dates first"); } download(fileSlug(t) + ".ics", FW.toIcs(t), "text/calendar"); toast("Open the file to add every place to your calendar"); },
  print: () => {
    const t = activeTrip(), el = $("#print");
    el.innerHTML = h`<header><p>${t.dates}</p><h1>${t.title}</h1><p>${t.subtitle}</p></header>${t.days.map((d, i) => h`<section><h2>Day ${i + 1}${FW.dayIso(t, i) && " · " + FW.formatDate(FW.dayIso(t, i), { weekday: "long", day: "numeric", month: "long" })}</h2><h3>${d.title}</h3>${d.editorialNote && h`<p><i>${d.editorialNote}</i></p>`}<table>${FW.daySchedule(d.stops).map(r => h`<tr><td>${FW.formatTime(r.start)}</td><td><b>${r.stop.name}</b>${r.stop.notes && h`<br>${r.stop.notes}`}${r.leg && h`<br><small>Then ${FW.formatDuration(r.leg.minutes)}, ${r.leg.label}</small>`}</td><td>${r.stop.cost > 0 && money(t, r.stop.cost)}</td></tr>`)}</table></section>`)}
      ${t.checklist.length > 0 && h`<section><h2>Checklist</h2><ul>${t.checklist.map(c => h`<li>${c.done ? "☑" : "☐"} ${c.text}</li>`)}</ul></section>`}`.s;
    window.print();
  }
});
window.addEventListener("hashchange", openSharedLink);
