const test = require("node:test");
const assert = require("node:assert/strict");
const FW = require("../js/core.js");

const stop = (id, name, time, lat, lng, extra = {}) => ({ id, name, time, durationMin: 60, lat, lng, category: "Sightseeing", ...extra });
const trip = (over = {}) => FW.normalizeTrip({
  id: "t1", title: "Kyushu", startDate: "2026-12-20", currency: "JPY", currencySymbol: "¥", collaborators: ["A", "B", "C"],
  days: [{ id: "d1", title: "One", stops: [stop("a", "Airport", "09:00", 33.58, 130.45), stop("b", "Park", "02:00 PM", 33.58, 130.37)] }, { id: "d2", title: "Two", stops: [stop("c", "Castle", "10:00", 32.8, 130.7)] }],
  ...over
});
const clone = v => JSON.parse(JSON.stringify(v));

test("times: 24h, AM/PM, words, ranges, junk", () => {
  assert.equal(FW.parseTime("08:30 AM"), 510);
  assert.equal(FW.parseTime("12:15 am"), 15);
  assert.equal(FW.parseTime("12:00 PM"), 720);
  assert.equal(FW.parseTime("7pm"), 1140);
  assert.equal(FW.parseTime("23:59"), 1439);
  assert.equal(FW.parseTime("Evening"), 1080);
  assert.equal(FW.parseTime("25:00"), null);
  assert.equal(FW.parseTime("12"), null);
  assert.equal(FW.parseTime(undefined), null);
  const s = FW.normalizeStop({ name: "x", time: "09:00 - 10:30" });
  assert.deepEqual([s.time, s.durationMin], ["09:00", 90]);
});

test("a finished trip is complete and does not throw", () => {
  const m = FW.tripMoments(trip(), new Date(2026, 11, 27, 9, 0));
  assert.equal(m.status, "complete");
  assert.equal(m.next, null);
});

test("moments: before, during a stop, between stops, AM/PM stops count", () => {
  assert.equal(FW.tripMoments(trip(), new Date(2026, 11, 18, 9)).daysUntil, 2);
  const during = FW.tripMoments(trip(), new Date(2026, 11, 20, 14, 30));
  assert.equal(during.status, "active");
  assert.equal(during.current.stop.id, "b");
  assert.equal(during.next.stop.id, "c");
  const between = FW.tripMoments(trip(), new Date(2026, 11, 20, 12));
  assert.equal(between.current, null);
  assert.equal(between.next.stop.id, "b");
  // The last evening is still part of the trip, even after the final stop.
  assert.equal(FW.tripMoments(trip(), new Date(2026, 11, 21, 20)).status, "active");
});

test("a late-night stop after midnight stays on the same night", () => {
  const rows = FW.daySchedule([stop("a", "Bar", "23:00", 33, 130, { transitModeToNext: "walk" }), stop("b", "Ramen", "00:30", 33.001, 130)].map(FW.normalizeStop));
  assert.equal(rows[1].start, 1470);
  assert.equal(rows[0].issue, "");
});

test("old date labels still give a start date, across new year", () => {
  assert.equal(FW.tripStart({ dates: "Dec 30 – Jan 3 · 5 Days" }, new Date(2027, 0, 2)), "2026-12-30");
  assert.equal(FW.tripStart({ dates: "Dec 20 – Dec 23 · 4 Days" }, new Date(2026, 11, 1)), "2026-12-20");
  assert.equal(FW.tripStart({ dates: "someday" }), "");
});

test("normalising repairs unsafe and partial data", () => {
  const t = FW.normalizeTrip({
    id: 'x"><img src=x onerror=alert(1)>', currencySymbol: "<script>alert(1)</script>", coverImage: "javascript:alert(1)", collaborators: null,
    days: [null, { id: "d", stops: [{ id: "s", name: 5, lat: 0, lng: 0, category: "Food", transitModeToNext: "walking", wallpaperLookupLastAttemptAt: 3, image: "http://e.com/a.jpg" }, { id: "s", lat: "12", lng: 200 }] }]
  });
  assert.match(t.id, /^[\w:.-]+$/);
  assert.equal(t.currencySymbol.length, 6);
  assert.equal(t.coverImage, "");
  const [a, b] = t.days[0].stops;
  assert.deepEqual([a.name, a.lat, a.category, a.transitModeToNext, a.image], ["5", null, "Food & Drink", "walk", "https://e.com/a.jpg"]);
  assert.ok(!("wallpaperLookupLastAttemptAt" in a));
  assert.notEqual(a.id, b.id);
  assert.equal(FW.normalizeTrip(null), null);
  assert.ok(FW.same(FW.normalizeTrip(t), t), "normalising twice changes nothing");
});

test("sharing never leaks the wallet, and the budget only on request", () => {
  const t = trip({ travelWallet: [{ id: "w", reference: "SECRET" }], expenses: [{ id: "e", title: "Hotel", amount: 5 }], budgetTarget: 900 });
  assert.ok(!JSON.stringify(FW.shareableTrip(t, { budget: true })).includes("SECRET"));
  assert.equal(FW.shareableTrip(t).expenses.length, 0);
  assert.equal(FW.shareableTrip(t, { budget: true }).expenses.length, 1);
  assert.equal(t.travelWallet.length, 1);
});

test("legs: plausible times, unknown locations give null not NaN", () => {
  const [a, b] = trip().days[0].stops;
  assert.ok(FW.estimateLeg(a, b).minutes < 45);
  const intercity = FW.travelMinutes(150, "transit");
  assert.ok(intercity > 90 && intercity < 180, "150 km took " + intercity);
  assert.equal(FW.estimateLeg(a, { ...b, lat: null, lng: null }), null);
  assert.equal(FW.estimateLeg({ ...a, lat: null, lng: null, liveTransitMinutes: 12 }, b).minutes, 12);
  assert.deepEqual(FW.dayTotals([{ ...a, lat: null }, b]), { minutes: 0, km: 0 });
});

test("schedule flags clashes and retime fixes them", () => {
  const stops = [stop("a", "A", "09:00", 33.58, 130.45, { durationMin: 120 }), stop("b", "B", "10:00", 33.6, 130.4), stop("c", "C", "09:30", 33.5, 130.4)].map(FW.normalizeStop);
  assert.deepEqual(FW.daySchedule(stops).map(r => r.issue), ["late", "order", ""]);
  assert.deepEqual(FW.daySchedule(FW.retimeDay(stops)).map(r => r.issue), ["", "", ""]);
});

test("optimiser shortens a zigzag and keeps the first stop and hotel in place", () => {
  const z = [stop("1", "", "09:00", 0.01, 0), stop("2", "", "10:00", 0.01, 0.3), stop("3", "", "11:00", 0.01, 0.1), stop("4", "", "12:00", 0.01, 0.2), stop("5", "", "20:00", 0.01, 0.4, { category: "Stay" })].map(FW.normalizeStop);
  const r = FW.optimizeOrder(z);
  assert.deepEqual(r.order.map(s => s.id), ["1", "3", "4", "2", "5"]);
  assert.ok(r.savedKm > 10);
  assert.equal(FW.optimizeOrder(r.order).reason, "best");
  assert.equal(FW.optimizeOrder([...z.slice(0, 4), { ...z[4], lat: null }]).reason, "location");
});

test("settle up balances to zero with few transfers", () => {
  const t = trip({ expenses: [{ id: "1", title: "x", amount: 100, paidBy: "A" }, { id: "2", title: "y", amount: 50, paidBy: "B", splitWith: ["B", "C"] }] });
  const { balances, transfers } = FW.settleUp(t);
  assert.equal(balances.reduce((s, b) => s + b.amount, 0), 0);
  assert.ok(transfers.length <= 2);
  const after = Object.fromEntries(balances.map(b => [b.name, b.amount]));
  transfers.forEach(x => { after[x.from] += x.amount; after[x.to] -= x.amount; });
  assert.ok(Object.values(after).every(v => v === 0));
});

test("money and csv", () => {
  assert.equal(FW.formatMoney(1250000, "IDR"), "Rp 1,250,000");
  assert.equal(FW.formatMoney(12.5, "USD"), "$12.50");
  assert.equal(FW.formatMoney(-3, "JPY"), "−¥3");
  assert.match(FW.toCsv(trip({ expenses: [{ id: "1", title: '=HYPERLINK("x")', amount: 1 }] })), /"'=HYPERLINK\(""x""\)"/);
});

test("calendar export: floating times, escaping, folded lines", () => {
  const t = trip(); t.days[0].stops[0].name = "東京、駅; a, b ".repeat(8);
  const ics = FW.toIcs(t);
  assert.match(ics, /DTSTART:20261220T090000\r\n/);
  assert.match(ics, /DTSTART:20261221T100000/);
  assert.ok(ics.split("\r\n").every(l => Buffer.byteLength(l) <= 75));
  assert.ok(ics.replace(/\r\n /g, "").includes("駅\\; a\\, b"));
});

test("merge: edits on two devices are both kept", () => {
  const base = [trip()], phone = clone(base), laptop = clone(base);
  phone[0].expenses.push({ id: "e1", title: "Ramen", amount: 900 });
  phone[0].days[0].stops[0].notes = "from phone";
  laptop[0].days[1].title = "Castle day";
  laptop[0].days[0].stops[0].cost = 700;
  laptop[0].days[0].stops.push(stop("n", "New", "17:00", 33, 130));
  const m = FW.mergeTrips(FW.slim(base), phone, laptop)[0];
  assert.equal(m.expenses.length, 1);
  assert.equal(m.days[1].title, "Castle day");
  assert.deepEqual([m.days[0].stops[0].notes, m.days[0].stops[0].cost], ["from phone", 700]);
  assert.deepEqual(m.days[0].stops.map(s => s.id), ["a", "b", "n"]);
});

test("merge: deletions travel, but never beat an edit", () => {
  const base = [trip(), trip({ id: "t2" })], a = clone(base), b = clone(base);
  a.splice(1, 1);
  assert.deepEqual(FW.mergeTrips(base, a, b).map(t => t.id), ["t1"]);
  assert.deepEqual(FW.mergeTrips(base, b, a).map(t => t.id), ["t1"]);
  b[1].title = "Edited";
  assert.deepEqual(FW.mergeTrips(base, a, b).map(t => t.id), ["t1", "t2"]);
  assert.deepEqual(FW.mergeTrips(base, [], clone(base)), []);
});

test("merge: a first sync joins both sides; same field on both sides keeps this device", () => {
  assert.deepEqual(FW.mergeTrips(undefined, [trip()], [trip({ id: "cloud" })]).map(t => t.id).sort(), ["cloud", "t1"]);
  const base = [trip()], a = clone(base), b = clone(base);
  a[0].title = "Mine"; b[0].title = "Theirs";
  assert.equal(FW.mergeTrips(base, a, b)[0].title, "Mine");
  a[0].collaborators = ["A", "B", "D"]; b[0].collaborators = ["A", "B", "C", "E"];
  assert.deepEqual(FW.mergeTrips(base, a, b)[0].collaborators.sort(), ["A", "B", "D", "E"]);
});

test("merge: reorder on one device plus addition on the other; moved stop is not duplicated", () => {
  const base = [trip()], a = clone(base), b = clone(base);
  a[0].days[0].stops.reverse();
  b[0].days[0].stops.push(stop("n", "New", "17:00", 33, 130));
  assert.deepEqual(FW.mergeTrips(base, a, b)[0].days[0].stops.map(s => s.id), ["b", "n", "a"]);
  const c = clone(base), d = clone(base);
  c[0].days[1].stops.push(c[0].days[0].stops.shift());
  d[0].days[0].stops[0].notes = "edited while moving";
  const ids = FW.mergeTrips(base, c, d)[0].days.map(x => x.stops.map(s => s.id));
  assert.deepEqual(ids, [["b"], ["c", "a"]]);
});

test("merge: embedded photos compare by fingerprint and survive", () => {
  const photo = "data:image/webp;base64," + "A".repeat(5000);
  const base = [trip({ coverImage: photo })], local = clone(base), remote = clone(base);
  remote[0].title = "Renamed";
  const m = FW.mergeTrips(FW.slim(base), local, remote)[0];
  assert.equal(m.coverImage, photo);
  assert.equal(m.title, "Renamed");
});

test("import: days, times and the start date survive any time zone", () => {
  const p = FW.parseItinerary("Kyushu Winter\nDec 20, 2026\nDay 1: Fukuoka\n09:00 AM - Fukuoka Airport\n12:00 PM - Hakata Ramen - try tonkotsu\n• Ohori Park\nHari 2 - Beppu\nMorning Umi Jigoku", "x.pdf");
  assert.equal(p.title, "Kyushu Winter");
  assert.equal(p.startDate, "2026-12-20");
  assert.deepEqual(p.days.map(d => d.title), ["Fukuoka", "Beppu"]);
  assert.deepEqual(p.days[0].stops.map(s => s.name), ["Fukuoka Airport", "Hakata Ramen", "Ohori Park"]);
  assert.equal(p.days[0].stops[1].category, "Food & Drink");
  assert.equal(FW.findStartDate("arrive 5 Jan", new Date(2026, 11, 1)), "2027-01-05");
});

test("first sync: newer side wins, brand-new and guest trips stay, stale ones are set aside", () => {
  const t0 = "2026-12-20T10:00:00Z", later = "2026-12-21T10:00:00Z", ms = Date.parse(later) + 5000;
  const cloud = [trip({ title: "Cloud" })];
  const stale = FW.firstMerge([trip({ title: "Old" }), trip({ id: "trip_1700000000000" }), trip({ id: "trip_" + ms }), trip({ id: "guest" })], t0, cloud, later, ["guest"]);
  assert.deepEqual(stale.trips.map(t => t.id).sort(), ["guest", "t1", "trip_" + ms]);
  assert.equal(stale.trips.find(t => t.id === "t1").title, "Cloud");
  assert.deepEqual(stale.dropped.map(t => t.id), ["trip_1700000000000"]);
  assert.equal(FW.firstMerge([trip({ title: "Offline edit" })], later, cloud, t0).trips[0].title, "Offline edit");
  assert.equal(FW.firstMerge([trip()], "", [], "").trips.length, 1);
});

test("import: dates are taken out of day titles", () => {
  const r = FW.parseItinerary("My trip\nDay 1 - 20 Feb 2027: Fukuoka\n09:00 Ohori Park\nDay 2: Ubud (Fri, 21 February 2027)\n10:00 Market\nDay 3 (Feb 22)\n10:00 Castle\nDay 4: Old town (north)\n10:00 Gate", "x");
  assert.deepEqual(r.days.map(d => d.title), ["Fukuoka", "Ubud", "Day 3", "Old town (north)"]);
  assert.equal(r.startDate, "2027-02-20");
});

test("a journey keeps its colours, also when shared", () => {
  const t = FW.normalizeTrip({ id: "a", palette: 156 });
  assert.equal(t.palette, 156);
  assert.equal(FW.shareableTrip(t).palette, 156);
  assert.ok(!("palette" in FW.normalizeTrip({ id: "a", palette: "red;}" })));
});

test("search finds things of every kind, without accents, the journey in use first", () => {
  const trips = FW.normalizeTrips([
    { id: "a", title: "Tohoku", startDate: "2027-03-01", days: [{ id: "d", title: "Arrival", stops: [{ id: "s", name: "Kōfuku-ji", notes: "five-storey pagoda" }] }] },
    { id: "b", title: "Nara", startDate: "2027-02-10", days: [{ id: "d1", title: "One", stops: [] }, { id: "d2", title: "Two", stops: [{ id: "s2", name: "Old Kofuku lane" }] }],
      log: [{ id: "n", at: "2027-02-11T10:00", text: "Rain at the pagoda" }], expenses: [{ id: "e", title: "Ramen", amount: 1200, category: "Food & Drink", date: "2027-02-11" }], travelWallet: [{ id: "w", title: "Hotel", reference: "XK42" }], checklist: [{ id: "c", text: "Rain coat" }] }]);
  const ids = (q, active) => FW.searchTrips(trips, q, active).map(x => x.id);
  assert.deepEqual(ids("KOFUKU", "b"), ["s2", "s"]);
  assert.deepEqual(ids("kofuku", "a"), ["s", "s2"]);
  assert.deepEqual(ids("pagoda rain"), ["n"]);
  assert.equal(FW.searchTrips(trips, "ramen")[0].day, 1);
  assert.deepEqual(ids("xk42"), ["w"]);
  assert.deepEqual(ids("coat"), ["c"]);
  assert.deepEqual(ids("  "), []);
});
