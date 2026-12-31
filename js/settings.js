/* Account, settings and backups. */
"use strict";

function openAccount() {
  if (state.user && state.user.uid) {
    const out = fbDb && authKnown && !signedIn();
    openDialog({
      title: "Your account", body: h`<div class="who"><b class="avatar">${state.user.initials || "?"}</b><div><b>${state.user.name}</b><small>${state.user.email}</small></div></div>
        <p class="sync-line is-${sync.status}">${icon(SYNC_TEXT[sync.status][1])} ${SYNC_TEXT[sync.status][0]}${sync.error && h`<small>${sync.error}</small>`}</p>
        <div class="btn-row">${out ? h`<button type="button" class="btn primary" data-act="google">Sign in again</button>` : h`<button type="button" class="btn" data-act="sync-now">${icon("refresh-cw")} Sync now</button>`}<button type="button" class="btn" data-act="settings">${icon("settings")} Settings</button><button type="button" class="btn" data-act="sign-out">Sign out</button></div>`
    });
  } else openDialog({
    title: "Sign in", body: h`<p>Your journeys are saved on this device. Sign in to keep them safe in the cloud and see them on your phone and computer.</p><button type="button" class="btn wide" data-act="google">${raw('<svg class="ic g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" stroke="none" d="M23 12.3c0-.8-.1-1.600-.2-2.300H12v4.400h6.200a5.300 5.300 0 0 1-2.300 3.500v2.900h3.700c2.200-2 3.400-5 3.400-8.500z"/><path fill="#34A853" stroke="none" d="M12 23.500c3.100 0 5.700-1 7.600-2.800l-3.700-2.900c-1 .7-2.300 1.100-3.900 1.100-3 0-5.500-2-6.400-4.700H1.800v3A11.500 11.500 0 0 0 12 23.500z"/><path fill="#FBBC05" stroke="none" d="M5.600 14.200a6.900 6.900 0 0 1 0-4.400v-3H1.800a11.500 11.500 0 0 0 0 10.400z"/><path fill="#EA4335" stroke="none" d="M12 5.100c1.700 0 3.200.6 4.400 1.700l3.300-3.300A11.500 11.500 0 0 0 1.800 6.800l3.800 3C6.500 7.100 9 5.100 12 5.100z"/></svg>')} Continue with Google</button><p id="authError" class="bad small" role="alert"></p>
      <p class="small"><button type="button" class="link" data-act="settings">Settings and backups</button></p>`
  });
}
function openSettings() {
  openDialog({
    title: "Settings", body: h`<form class="form" data-submit="save-settings"><fieldset class="field"><legend>Appearance</legend><div class="chips">${[["auto", "Same as device"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => h`<label class="chip-btn"><input type="radio" name="theme" value="${v}" data-change="theme" ${checked(prefs.theme === v)}>${l}</label>`)}</div></fieldset>
      ${field("Home currency", h`<select name="home" data-change="home-currency">${currencyOptions(prefs.homeCurrency)}</select>`, "Used for new journeys and to show what a trip costs in your own money.")}</form>
      <section class="rows-block"><h3>Your data</h3><p class="small muted">${SYNC_TEXT[sync.status][0]}. A copy is also made on this device every day you use the app.</p><div class="btn-row"><button type="button" class="btn small" data-act="export-all">${icon("download")} Save a backup file</button><button type="button" class="btn small" data-act="import">${icon("file-up")} Open a backup file</button><button type="button" class="btn small" data-act="backups">${icon("clock")} Earlier copies</button></div></section>
      ${installPrompt && h`<section class="rows-block"><h3>Install</h3><button type="button" class="btn small" data-act="install">${icon("download")} Install FlipWander</button></section>`}
      <details><summary>Advanced</summary><form class="form" data-submit="save-advanced">${field("Google Maps API key", h`<input name="maps" type="password" autocomplete="off" value="${prefs.googleMapsApiKey}">`, "Optional. Adds live transit times and Google place search. Kept on this device.")}
        ${field("Firebase config", h`<textarea name="fb" rows="4" spellcheck="false" placeholder="Paste the config of your own Firebase project">${store.get("firebase_config") || ""}</textarea>`, "Optional. Leave empty to use the built-in FlipWander cloud.")}<div class="btn-row end"><button class="btn">Save</button></div></form></details>
      <p class="small muted">FlipWander ${typeof FW_VERSION === "string" ? FW_VERSION : "dev"}. Maps by Esri and OpenFreeMap, place search by Photon and Esri, weather by Open-Meteo, photos and descriptions by Wikimedia and Openverse, colour combinations by Sanzo Wada from data by Dain M. Blodorn Kim and Matt DesLauriers, exchange rates by <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Exchange Rate API</a>.</p>`
  });
}
/** Accepts JSON or the JavaScript snippet shown in the Firebase console. */
function parseFirebaseConfig(text) {
  try { return JSON.parse(text); } catch (e) {}
  const out = {};
  for (const m of text.matchAll(/([A-Za-z]+)["']?\s*:\s*["']([^"']+)["']/g)) out[m[1]] = m[2];
  return out;
}
on({
  account: openAccount, settings: openSettings,
  google: async el => {
    el.disabled = true;
    const fail = text => { const box = $("#authError"); if (box) box.textContent = text; else toast(text); };
    try {
      await startFirebase();
      const provider = new firebase.auth.GoogleAuthProvider(); provider.setCustomParameters({ prompt: "select_account" });
      try { await fbAuth.signInWithPopup(provider); closeAllDialogs(); toast("Signed in"); }
      catch (e) {
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].includes(e.code)) return await fbAuth.signInWithRedirect(provider);
        if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e.code)) return;
        throw e;
      }
    } catch (e) { fail(!navigator.onLine ? "You are offline. Connect to sign in." : e.code === "auth/unauthorized-domain" ? "This web address is not allowed yet. Add it in Firebase under Authentication, Settings, Authorized domains." : e.message || "Google sign-in did not work."); }
    finally { el.disabled = false; }
  },
  "sync-now": () => { if (!navigator.onLine) return toast("You are offline. It will sync when you are back."); closeDialog(); if (signedIn()) syncNow(); else startFirebase().catch(() => {}); },
  "sign-out": async () => {
    if (hasUnsynced() && !(await confirmDialog("Sign out now?", "Some changes on this device have not reached the cloud yet. They stay saved here and sync the next time you sign in.", "Sign out"))) return;
    closeAllDialogs(); await signOut(); toast("Signed out");
  },
  theme: el => { prefs.theme = el.value; savePrefs(); render(); },
  "home-currency": el => { prefs.homeCurrency = el.value; savePrefs(); render(); },
  "save-settings": () => {},
  "save-advanced": async form => {
    const v = formData(form), text = v.fb.trim(), before = store.get("firebase_config") || "";
    prefs.googleMapsApiKey = v.maps.trim(); savePrefs();
    if (text === before) return toast("Saved");
    if (!text) store.remove("firebase_config");
    else {
      const c = parseFirebaseConfig(text);
      if (!c.apiKey || !c.projectId) return toast("That is not a Firebase config. It needs an apiKey and a projectId.");
      store.set("firebase_config", c);
    }
    toast("Saved. Restarting…"); setTimeout(() => location.reload(), 900);
  },
  "export-all": () => { if (!state.trips.length) return toast("There are no journeys to back up yet"); download("flipwander-backup-" + FW.localIso(new Date()) + ".json", JSON.stringify({ flipwanderBackup: true, savedAt: new Date().toISOString(), activeTripId: state.activeTripId, trips: state.trips }), "application/json"); toast("Backup saved. It includes your booking codes, so keep it private."); },
  backups: async () => {
    const user = state.user ? state.user.email : "", all = (await backupDb.all().catch(() => [])).filter(b => (b.user || "") === user).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    const d = openDialog({ title: "Earlier copies", body: all.length ? h`<ul class="rows">${all.map(b => h`<li><span class="grow"><b>${new Date(b.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</b><small>${plural(b.trips.length, "journey")} · ${b.reason}</small></span><button type="button" class="btn small" data-act="restore" data-id="${b.id}">Restore</button></li>`)}</ul>` : h`<p class="muted">No copies yet. The first one is made the next time you open the app.</p>` });
    d.copies = all;
  },
  restore: el => { const b = topDialog().copies.find(x => x.id === el.dataset.id); closeAllDialogs(); return restoreTrips(b.trips); }
});
