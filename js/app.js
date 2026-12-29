/* Start-up. */
"use strict";

try { loadInitialState(); } catch (e) { console.error(e); reportError(e); }
try { history.replaceState(position(), ""); } catch (e) {}
returnToToday();
render();
glowAtStart();
openSharedLink();
// The home screen shortcut goes straight to the writing line.
if (location.hash === "#log") { history.replaceState(position(), "", location.pathname + location.search); const t = state.trips.find(x => FW.logDayIndex(x) >= 0); if (t) { go({ activeTripId: t.id, activeView: "today", activeDayIndex: FW.logDayIndex(t) }); const line = $("#logLine"); if (line) line.focus(); } }
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (prefs.theme === "auto") render(); });
$("#skip").addEventListener("click", e => { e.preventDefault(); $("#view").focus(); });
// The cloud code is large and not needed to see the saved plan, so it starts after the first screen.
(window.requestIdleCallback || (fn => setTimeout(fn, 300)))(() => { startFirebase().catch(() => {}); registerWorker().catch(e => console.warn("Offline support is off:", e)); }, { timeout: 2000 });
